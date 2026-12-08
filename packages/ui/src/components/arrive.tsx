// Hearth §8.1 "Arrive" (native): a section root that mounts after its tab
// slide fills in as a cascade. Its blocks (cards, list groups, Hero ledes)
// fade and rise into place one after another, in mount order, which is top
// to bottom. A block inside another block arrives with it. Only blocks that
// mount while the page is arriving take part: a revisit, a later scroll or
// a row that loads in afterwards just appears. Opacity and translateY on
// the UI thread only. Web twin: apps/web/src/lib/view-transitions.ts.
import * as React from 'react';
import { View, type ViewProps } from 'react-native';
import Animated, { Easing, interpolate, runOnJS, runOnUI, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { ARRIVE, POP_ARRIVE, POP_HOP, POP_HOP_MS, POP_TABS, arriveDelayMs, springAt, springPhysics } from '@homeup/core';
import { useThemeMaterial } from '../theme/theme-provider';

interface ArriveState {
  until: number;
  count: { n: number };
}

const ArriveContext = React.createContext<ArriveState | null>(null);

const SWIFT_OUT = Easing.bezier(0.16, 1, 0.3, 1);

/** Counts the blocks that arrived under an `ArriveScope`. */
export interface ArriveCounter {
  n: number;
}

/**
 * Marks a subtree as arriving: blocks that mount inside it in the next
 * `ARRIVE.windowMs` cascade in. Pass `counter` to learn how many did.
 * `fromFirst` starts that window at the first block's mount, not the
 * scope's: the page the app opens on has nothing to show until its data is
 * in, which can be seconds after the page itself.
 */
export function ArriveScope({ counter, fromFirst, children }: { counter?: ArriveCounter; fromFirst?: boolean; children: React.ReactNode }) {
  const [state] = React.useState<ArriveState>(() => ({
    until: fromFirst ? 0 : Date.now() + ARRIVE.windowMs,
    count: counter ?? { n: 0 },
  }));
  return <ArriveContext.Provider value={state}>{children}</ArriveContext.Provider>;
}

/** This block's place in its page's cascade, or -1 when it doesn't arrive. Fixed for the block's life. */
function useArriveSlot(): number {
  const state = React.useContext(ArriveContext);
  const [slot] = React.useState(() => {
    if (!state) return -1;
    // The first block of a scope that waits for it opens the window.
    if (state.until === 0) state.until = Date.now() + ARRIVE.windowMs;
    return Date.now() < state.until ? state.count.n++ : -1;
  });
  return slot;
}

function ArrivingView({ slot, style, ...props }: ViewProps & { slot: number }) {
  const pop = useThemeMaterial().pop;
  const progress = useSharedValue(0);
  // Pop: the sticker lands from above on a spring, and fades in on its own, shorter clock.
  const fade = useSharedValue(0);
  React.useEffect(() => {
    if (pop) {
      const wait = POP_ARRIVE.firstMs + slot * POP_ARRIVE.stepMs;
      fade.value = withDelay(wait, withTiming(1, { duration: POP_ARRIVE.fadeMs, easing: Easing.linear }));
      progress.value = withDelay(wait, withSpring(1, POP_ARRIVE_SPRING));
      return;
    }
    progress.value = withDelay(arriveDelayMs(slot), withTiming(1, { duration: ARRIVE.durationMs, easing: SWIFT_OUT }));
  }, [progress, fade, slot, pop]);
  const arrive = useAnimatedStyle(() =>
    pop
      ? {
          opacity: fade.value,
          transform: [{ translateY: (1 - progress.value) * POP_ARRIVE.fromPx }, { scale: POP_ARRIVE.fromScale + (1 - POP_ARRIVE.fromScale) * progress.value }],
        }
      : {
          opacity: progress.value,
          transform: [{ translateY: (1 - progress.value) * ARRIVE.risePx }, { scale: 1 }],
        }
  );
  return <Animated.View style={[style, arrive]} {...props} />;
}
const POP_ARRIVE_SPRING = springPhysics(POP_ARRIVE.spring);

// ── Pop's page sweep (Guy's pick "tabs" A): a page's blocks are stickers that are swept off and land one by one ──

/** One block of a page, as the page's sweep drives it. */
export interface SweepBlock {
  /** The block's own number: the page's clock names it by this. */
  id: number;
  /** Where the block is in the window, or null when it has no box. */
  measure: (then: (box: { x: number; y: number; width: number; height: number } | null) => void) => void;
  /** Hops once on its foot, `waitMs` from now (All clear: every sticker hops). */
  hop: (waitMs: number) => void;
  /** Back at rest, with no move. */
  rest: () => void;
}

/**
 * One page's sweep, told once for all its stickers: which way (`mode` 0 at
 * rest, 1 leaving, 2 landing), the finger's side (`dir`), the time since it
 * began in ms (`t`, under 0 while a landing waits) and each sticker's turn
 * by its id (`orders`). Every sticker works out its own place from these on
 * the UI thread, so a tab change sends a handful of values across, not a
 * set of animations per sticker.
 */
export interface PopSweepClock {
  mode: SharedValue<number>;
  dir: SharedValue<number>;
  t: SharedValue<number>;
  orders: SharedValue<Record<number, number>>;
}

export interface PopSweep {
  add: (block: SweepBlock) => () => void;
  /** For a block that mounts while its page is landing: which way, and how long until the landing starts. Null otherwise. */
  landing: () => { dir: 1 | -1; waitMs: number } | null;
  /**
   * For a block that mounts on the page the app opens on, as that page's content first shows:
   * its turn in the landing from above. -1 for every other block.
   */
  opening?: () => number;
  /** When this page's first sticker from above was really on the screen (0 before that): the others time their turn from it. */
  shownAt?: { at: number };
  clock: PopSweepClock;
}

/** How long a sticker's landing spring is followed, in ms: past it the sticker is at rest. */
export const POP_SWEEP_SETTLE_MS = 900;
/** A sticker laid out this long after its page's first one does not land from above any more. */
const ARRIVE_LATE_MS = 1500;
let nextBlockId = 1;

export const PopSweepContext = React.createContext<PopSweep | null>(null);

const SWEEP_OUT = Easing.bezierFn(0.4, 0, 1, 1);
const HOP_AT = [...POP_HOP.at];
const HOP_Y = [...POP_HOP.y];
const HOP_SX = [...POP_HOP.scaleX];
const HOP_SY = [...POP_HOP.scaleY];
const SWEEP_IN = springPhysics(POP_TABS.in);
/** A block at rest, as React draws it (see `rested` in SweepingView). */
const RESTED = { opacity: 1, transform: [{ translateX: 0 }, { translateY: 0 }, { rotate: '0deg' }, { scaleX: 1 }, { scaleY: 1 }] };

function SweepingView({ sweep, slot, style, onLayout, ...props }: ViewProps & { sweep: PopSweep; slot: number }) {
  const ref = React.useRef<View>(null);
  const id = React.useRef(0);
  if (!id.current) id.current = nextBlockId++;
  const mine = id.current;
  const own = React.useRef(0);
  const { mode, dir, t, orders } = sweep.clock;
  // How it comes on, decided as it is first drawn, so its very first frame is already off its
  // place and clear: a block that waited for an effect showed at rest for one frame.
  const [born] = React.useState(() => {
    if (slot >= 0) return { land: sweep.landing(), order: slot };
    // Not on a page that cascades in: the page the app opens on still lands its first stickers.
    const order = sweep.opening?.() ?? -1;
    return order >= 0 ? { land: null, order } : null;
  });
  const x = useSharedValue(born?.land ? born.land.dir * POP_TABS.inPx : 0);
  const tilt = useSharedValue(born?.land ? born.land.dir * POP_TABS.inTiltDeg : 0);
  const fade = useSharedValue(born ? 0 : 1);
  const hop = useSharedValue(0);
  const tall = useSharedValue(0);
  // 1 while the sticker is still above its place on a first arrival, 0 at rest.
  const drop = useSharedValue(born && !born.land ? 1 : 0);
  // The block's height as React last heard it, read on the JS thread. Not `tall.value`: a shared
  // value written from JS is set on the UI thread later, so read back at once it can still say 0.
  // When the layout came before the effect below, the landing then never started and the block
  // stayed clear (blank areas on Home on a phone).
  const laidOut = React.useRef(0);
  // At rest after its landing, the block's look is also given to React. On a slow phone a landing can run
  // out before the native view is put on the screen: the UI thread's last frame is then lost, and the view
  // kept the clear first frame React drew it with (blank areas on Home, every value saying "shown").
  const [rested, setRested] = React.useState(!born);
  const started = React.useRef(false);
  // A landing from above that waits for the sticker to be on the screen: its turn, or -1.
  const waits = React.useRef(-1);
  const arrive = () => {
    const order = waits.current;
    if (order < 0) return;
    waits.current = -1;
    const now = Date.now();
    const page = sweep.shownAt ?? { at: 0 };
    if (!page.at) page.at = now;
    const late = now - page.at;
    // Shown long after its page (it was hidden, or a list grew): it is just there.
    if (late > ARRIVE_LATE_MS) {
      fade.value = 1;
      drop.value = 0;
      setRested(true);
      return;
    }
    const wait = Math.max(0, POP_ARRIVE.firstMs + order * POP_ARRIVE.stepMs - late);
    // Set going two frames into the UI thread's own run: while the phone is still putting a big page
    // on the screen it draws no frames, and a landing started on the clock had run by the first one.
    runOnUI(() => {
      'worklet';
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          fade.value = withDelay(wait, withTiming(1, { duration: POP_ARRIVE.fadeMs, easing: Easing.linear }));
          drop.value = withDelay(
            wait,
            withSpring(0, POP_ARRIVE_SPRING, (done) => {
              if (done) runOnJS(setRested)(true);
            })
          );
        });
      });
    })();
  };
  React.useEffect(() => {
    // A block that mounts while its page lands missed the page's clock: it lands on its own.
    const land = (order: number, dir: 1 | -1, waitMs: number) => {
      const wait = waitMs + order * POP_TABS.inStepMs;
      fade.value = 0;
      x.value = dir * POP_TABS.inPx;
      tilt.value = dir * POP_TABS.inTiltDeg;
      fade.value = withDelay(wait, withTiming(1, { duration: POP_TABS.inFadeMs, easing: Easing.linear }));
      x.value = withDelay(wait, withSpring(0, SWEEP_IN));
      tilt.value = withDelay(
        wait,
        withSpring(0, SWEEP_IN, (done) => {
          if (done) runOnJS(setRested)(true);
        })
      );
    };
    // A block that mounts as its page lands (a first visit) lands in mount order.
    const first = !started.current;
    started.current = true;
    const now = first ? (born?.land ?? null) : slot >= 0 ? sweep.landing() : null;
    const order = born?.order ?? slot;
    if (now) {
      land(order, now.dir, now.waitMs);
      // It lands on its own: the page's clock leaves it out until it has.
      own.current = Date.now() + now.waitMs + order * POP_TABS.inStepMs + POP_SWEEP_SETTLE_MS;
    }
    else if (first ? !!born : slot >= 0) {
      // The page arrives with no tab tap behind it (the app opens on it): its stickers land from above.
      // It is set going when the sticker is laid out on the screen (onLayout below), not here: on a
      // slow start the page is drawn seconds after it is mounted, and the landing had run unseen by then.
      fade.value = 0;
      drop.value = 1;
      waits.current = order;
      if (laidOut.current > 0) arrive();
    }
    return sweep.add({
      id: mine,
      measure: (then) => {
        const view = ref.current;
        if (!view || Date.now() < own.current) return then(null);
        view.measureInWindow((bx, y, width, height) => then(width > 0 && height > 0 ? { x: bx, y, width, height } : null));
      },
      hop: (waitMs) => {
        hop.value = 0;
        hop.value = withDelay(waitMs, withTiming(1, { duration: POP_HOP_MS, easing: Easing.linear }));
      },
      rest: () => {
        waits.current = -1;
        setRested(true);
        x.value = 0;
        tilt.value = 0;
        fade.value = 1;
        drop.value = 0;
      },
    });
    // The shared values are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sweep, slot]);
  const moved = useAnimatedStyle(() => {
    // The page's sweep, worked out from its clock.
    let sx = 0;
    let st = 0;
    let sf = 1;
    const how = mode.value;
    const order = how ? orders.value[mine] : undefined;
    if (order !== undefined) {
      const side = dir.value;
      if (how === 1) {
        const p = Math.min(1, Math.max(0, (t.value - Math.min(order, POP_TABS.outCap) * POP_TABS.outStepMs) / POP_TABS.outMs));
        const e = SWEEP_OUT(p);
        sx = -side * POP_TABS.outPx * e;
        st = -side * POP_TABS.outTiltDeg * e;
        sf = 1 - e;
      } else {
        const at = t.value - order * POP_TABS.inStepMs;
        if (at < 0) {
          sx = side * POP_TABS.inPx;
          st = side * POP_TABS.inTiltDeg;
          sf = 0;
        } else if (at < POP_SWEEP_SETTLE_MS) {
          const left = 1 - springAt(POP_TABS.in, at / 1000);
          sx = side * POP_TABS.inPx * left;
          st = side * POP_TABS.inTiltDeg * left;
          sf = Math.min(1, at / POP_TABS.inFadeMs);
        }
      }
    }
    const tx = x.value + sx;
    // A hop turns on the sticker's foot: scaling about the middle, that is half the lost height further down.
    const ty = interpolate(hop.value, HOP_AT, HOP_Y) + ((1 - interpolate(hop.value, HOP_AT, HOP_SY)) * tall.value) / 2 + drop.value * POP_ARRIVE.fromPx;
    const r = tilt.value + st;
    const kx = interpolate(hop.value, HOP_AT, HOP_SX) * (1 + (POP_ARRIVE.fromScale - 1) * drop.value);
    const ky = interpolate(hop.value, HOP_AT, HOP_SY) * (1 + (POP_ARRIVE.fromScale - 1) * drop.value);
    // Every sticker of the page reads the page's clock, so this runs for all of them on every frame of a
    // sweep, the ones at rest too. Reanimated compares the style it gets with the last one key by key,
    // and a new transform array is never the same, so every sticker's props were sent each frame (34 a
    // frame on a phone). A sticker that has not moved gets back the same array, and nothing is sent.
    const cache: Record<number, { k: string; a: unknown[] }> = ((globalThis as any).__popSweepTransforms ??= {});
    const k = `${tx}|${ty}|${r}|${kx}|${ky}`;
    let kept = cache[mine];
    if (!kept || kept.k !== k) {
      kept = { k, a: [{ translateX: tx }, { translateY: ty }, { rotate: `${r}deg` }, { scaleX: kx }, { scaleY: ky }] };
      cache[mine] = kept;
    }
    return { opacity: fade.value * sf, transform: kept.a as any };
  });
  return (
    <Animated.View
      ref={ref}
      collapsable={false}
      style={[style, moved, rested ? RESTED : null]}
      {...props}
      onLayout={(e) => {
        tall.value = e.nativeEvent.layout.height;
        laidOut.current = e.nativeEvent.layout.height;
        if (e.nativeEvent.layout.height > 0) arrive();
        onLayout?.(e);
      }}
    />
  );
}

/**
 * A drop-in `View` for a block's root (Card, ListGroup, HeroLede): it
 * cascades in when its page is arriving and is a plain View otherwise. On a
 * page that sweeps (Pop) it is one of the page's stickers instead.
 */
export function ArriveView({ children, ...props }: ViewProps) {
  const slot = useArriveSlot();
  const sweep = React.useContext(PopSweepContext);
  // Blocks inside this one arrive with it.
  const inner = (
    <ArriveContext.Provider value={null}>
      <PopSweepContext.Provider value={null}>{children}</PopSweepContext.Provider>
    </ArriveContext.Provider>
  );
  if (sweep) {
    return (
      <SweepingView sweep={sweep} slot={slot} {...props}>
        {inner}
      </SweepingView>
    );
  }
  if (slot < 0) return <View {...props}>{inner}</View>;
  return (
    <ArrivingView slot={slot} {...props}>
      {inner}
    </ArrivingView>
  );
}
