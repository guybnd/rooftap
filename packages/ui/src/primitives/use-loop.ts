// The one place an endless animation starts (HOUP-980).
//
// A loop (`withRepeat(..., -1)`, a frame callback, `Animated.loop`) wakes the
// UI thread every frame for as long as it runs. Tab pages stay mounted when
// you leave them (freezeOnBlur is off), and the app keeps its views while it
// sits in the background, so a breathing card edge, a pulsing meter segment
// or a skeleton kept spending frames nobody could see. useLoop starts the same
// animation, and holds it while nobody can see it:
// - the app is in the background (AppState), or
// - its screen is not the one on screen (ScreenActiveProvider, set per tab
//   page by the phone's tab layout; the default is "on screen").
// While held, the value rests at the loop's start (`from`), so it picks up
// from there when the page shows again. The rest happens while the page is
// hidden, so the move is the same as before.
//
// Frame callbacks and other loop kinds read useLoopsAwake() and stop with it.
// The guard apps/web/src/lib/animation-loops.test.ts fails a withRepeat
// outside this file, and a frame callback or Animated.loop in a file that
// does not read useLoopsAwake.
import * as React from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { cancelAnimation, withRepeat, type AnimatableValue, type SharedValue } from 'react-native-reanimated';

// ---- The app's state, read once for every loop ---------------------------

// Read live, not cached: the listener below exists only while a loop is
// mounted, so a copy could miss a return to the foreground and hold every
// later loop. AppState.currentState is kept current by React Native itself.
const isAwake = () => AppState.currentState !== 'background';
let lastAwake = isAwake();
const appListeners = new Set<() => void>();
let appSub: { remove: () => void } | null = null;

function subscribeApp(listener: () => void): () => void {
  appListeners.add(listener);
  if (!appSub) {
    lastAwake = isAwake();
    appSub = AppState.addEventListener('change', (state: AppStateStatus) => {
      const next = state !== 'background';
      if (next === lastAwake) return;
      lastAwake = next;
      appListeners.forEach((l) => l());
    });
  }
  return () => {
    appListeners.delete(listener);
    if (appListeners.size === 0 && appSub) {
      appSub.remove();
      appSub = null;
    }
  };
}

const readApp = isAwake;

// ---- The screen's state ---------------------------------------------------

const ScreenActiveContext = React.createContext(true);

/** Marks whether the screen below is the one on screen. Loops below it hold while it is not. */
export function ScreenActiveProvider({ active, children }: { active: boolean; children: React.ReactNode }) {
  return React.createElement(ScreenActiveContext.Provider, { value: active }, children);
}

/** Whether this part's screen is the one on screen (true outside any ScreenActiveProvider). */
export function useScreenActive(): boolean {
  return React.useContext(ScreenActiveContext);
}

/** Whether a loop here can be seen: the app is in front and its screen is on screen. */
export function useLoopsAwake(): boolean {
  const app = React.useSyncExternalStore(subscribeApp, readApp, readApp);
  return useScreenActive() && app;
}

/**
 * A repeating timer that holds while nobody can see its part: the app is in
 * the background or its screen is off screen (useLoopsAwake). Use it for any
 * polling or drift check instead of a bare setInterval, which kept waking the
 * JS thread on hidden tabs (Pop batch 4). `callback` may change on every
 * render; the timer keeps running and calls the latest one. After a pause it
 * runs once as soon as its part can be seen again.
 */
export function useAwakeInterval(callback: () => void, ms: number, enabled = true): void {
  const awake = useLoopsAwake();
  const latest = React.useRef(callback);
  React.useEffect(() => {
    latest.current = callback;
  });
  const paused = React.useRef(false);
  React.useEffect(() => {
    if (!enabled) return;
    if (!awake) {
      paused.current = true;
      return;
    }
    // Back from a pause (the app came to the front, the page came back): run
    // once at once, so a poll does not wait a whole beat (a Telegram link sent
    // while the app was away shows as soon as you return).
    if (paused.current) {
      paused.current = false;
      latest.current();
    }
    const timer = setInterval(() => latest.current(), ms);
    return () => clearInterval(timer);
  }, [enabled, awake, ms]);
}

// ---- The loop ------------------------------------------------------------

type Animation = AnimatableValue;

export interface LoopOptions<T extends Animation> {
  /** The loop runs only while true (the part's own rule: still motion, a prop). */
  enabled: boolean;
  /** One cycle of the loop, as a fresh animation each call. */
  cycle: () => T;
  /** Run the cycle back and forth (withRepeat's reverse). */
  reverse?: boolean;
  /** How many cycles. Endless by default. */
  count?: number;
  /** The value the loop starts from. It is set before the loop starts again, and while the loop is held. */
  from?: T;
  /**
   * What comes before the loop the first time it starts (an ignition, a
   * delay): gets the loop and returns the whole animation. Not replayed when
   * the loop starts again after a hold, and skipped when the loop was held
   * from the start (it would have played out of sight).
   */
  lead?: (loop: T) => T;
  /** Runs when `enabled` turns false (settle the value, as the part did before). */
  rest?: () => void;
}

/**
 * Runs `withRepeat(cycle(), count, reverse)` on `value` while `enabled`, and
 * holds it while nobody can see it (useLoopsAwake). `deps` restarts the loop
 * when the cycle's inputs change.
 */
export function useLoop<T extends Animation>(value: SharedValue<T>, options: LoopOptions<T>, deps: React.DependencyList = []): void {
  const awake = useLoopsAwake();
  const latest = React.useRef(options);
  latest.current = options;
  // Whether the loop has started since it was last enabled: the lead plays only before the first start.
  const started = React.useRef(false);
  const { enabled } = options;
  React.useEffect(() => {
    const { cycle, reverse = false, count = -1, from, lead, rest } = latest.current;
    if (!enabled) {
      started.current = false;
      rest?.();
      return;
    }
    if (!awake) {
      cancelAnimation(value);
      if (from !== undefined) value.value = from;
      // The lead's moment passed while nobody could see it (a page warmed off screen):
      // like before, the part is already lit and looping when it shows.
      started.current = true;
      return;
    }
    const loop = withRepeat(cycle(), count, reverse) as T;
    if (!started.current && lead) {
      value.value = lead(loop);
    } else {
      if (from !== undefined) value.value = from;
      value.value = loop;
    }
    started.current = true;
    return () => cancelAnimation(value);
    // `deps` are the caller's cycle inputs; the options are read from the ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, awake, value, ...deps]);
}
