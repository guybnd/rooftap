'use client';

// One rule for every repeating timer and endless loop, on phone and web
// (HOUP-980, HOUP-1029): nothing runs while nobody can see its part.
//
// A part can be seen when both hold:
// - the app is in front: the platform says so through setAppAwakeSource (the
//   phone reads AppState in @homeup/ui's use-loop.ts, the web reads the tab's
//   visibility in apps/web/src/lib/app-awake.ts). With no source, always.
// - its screen is the one on screen: ScreenActiveProvider, set per tab page by
//   the phone's tab layout. The default is "on screen".
//
// useAwakeInterval is the repeating timer built on it. @homeup/ui's useLoop
// holds endless animations by the same rule. The guard
// apps/web/src/lib/animation-loops.test.ts fails a bare setInterval in core,
// ui, the phone app and the web app, outside this file.
import * as React from 'react';

export interface AppAwakeSource {
  /** Calls `listener` when the app goes to the back or comes to the front. Returns the unsubscribe. */
  subscribe: (listener: () => void) => () => void;
  /** True while the app is in front. Read live. */
  read: () => boolean;
}

const ALWAYS: AppAwakeSource = { subscribe: () => () => {}, read: () => true };
let source: AppAwakeSource = ALWAYS;
const swapListeners = new Set<() => void>();

/** The platform tells core when the app is in front. Set once at start-up. */
export function setAppAwakeSource(next: AppAwakeSource | null): void {
  source = next ?? ALWAYS;
  swapListeners.forEach((l) => l());
}

function subscribeApp(listener: () => void): () => void {
  let off = source.subscribe(listener);
  const onSwap = () => {
    off();
    off = source.subscribe(listener);
    listener();
  };
  swapListeners.add(onSwap);
  return () => {
    swapListeners.delete(onSwap);
    off();
  };
}

const readApp = () => source.read();

/** Whether the app is in front (see setAppAwakeSource). */
export function useAppAwake(): boolean {
  return React.useSyncExternalStore(subscribeApp, readApp, readApp);
}

const ScreenActiveContext = React.createContext(true);

/** Marks whether the screen below is the one on screen. Timers and loops below it hold while it is not. */
export function ScreenActiveProvider({ active, children }: { active: boolean; children: React.ReactNode }) {
  return React.createElement(ScreenActiveContext.Provider, { value: active }, children);
}

/** Whether this part's screen is the one on screen (true outside any ScreenActiveProvider). */
export function useScreenActive(): boolean {
  return React.useContext(ScreenActiveContext);
}

/** Whether a timer or loop here can be seen: the app is in front and its screen is on screen. */
export function useLoopsAwake(): boolean {
  const app = useAppAwake();
  return useScreenActive() && app;
}

/**
 * A repeating timer that holds while nobody can see its part: the app is in
 * the background or its screen is off screen (useLoopsAwake). Use it for any
 * polling, tick or drift check instead of a bare setInterval, which kept
 * waking the JS thread on hidden tabs (Pop batch 4). `callback` may change on
 * every render; the timer keeps running and calls the latest one. After a
 * pause it runs once as soon as its part can be seen again.
 *
 * `whileHidden` keeps it running with the app in the back, for the rare timer
 * whose output shows outside the app (the web cook countdown in the tab's
 * title). Every use of it is a choice made on purpose; prefer the default.
 */
export function useAwakeInterval(callback: () => void, ms: number, enabled = true, options: { whileHidden?: boolean } = {}): void {
  const seen = useLoopsAwake();
  const awake = seen || options.whileHidden === true;
  const latest = React.useRef(callback);
  React.useEffect(() => {
    latest.current = callback;
  });
  const paused = React.useRef(false);
  React.useEffect(() => {
    if (!enabled) {
      // A pause only counts while the timer was on: switched on later, it waits a whole beat.
      paused.current = false;
      return;
    }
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
