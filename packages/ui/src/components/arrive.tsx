// Hearth §8.1 "Arrive" (native): a section root that mounts after its tab
// slide fills in as a cascade. Its blocks (cards, list groups, Hero ledes)
// fade and rise into place one after another, in mount order, which is top
// to bottom. A block inside another block arrives with it. Only blocks that
// mount while the page is arriving take part: a revisit, a later scroll or
// a row that loads in afterwards just appears. Opacity and translateY on
// the UI thread only. Web twin: apps/web/src/lib/view-transitions.ts.
import * as React from 'react';
import { View, type ViewProps } from 'react-native';
import Animated, { Easing, interpolate, makeMutable, runOnJS, runOnUI, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { ARRIVE, GRAPHITE_PAGE, SKELETON_SWAP, POP_ARRIVE, POP_HOP, POP_HOP_MS, POP_TABS, arriveDelayMs, springAt, springPhysics } from '@homeup/core';
import { useStillMotion, useThemeMaterial } from '../theme/theme-provider';

interface ArriveState {
  until: number;
  count: { n: number };
  /** The turn each group of blocks took (the slices of one card share one), and when its first block mounted. */
  groups?: Map<string, { turn: number; at: number }>;
  /** Content is replacing a loading shape: its first block lands at once, so no blank ground shows between them. */
  swap?: boolean;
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
 * scope's: a page on its first visit may have nothing to show until its
 * data is in, which can be after the page itself.
 */
export function ArriveScope({ counter, fromFirst, closed, children }: { counter?: ArriveCounter; fromFirst?: boolean; closed?: boolean; children: React.ReactNode }) {
  const [state] = React.useState<ArriveState>(() => ({
    // `closed`: nothing arrives, until a loading shape opens it again (useArriveOnContent).
    until: closed ? 1 : fromFirst ? 0 : Date.now() + ARRIVE.windowMs,
    count: counter ?? { n: 0 },
  }));
  return <ArriveContext.Provider value={state}>{children}</ArriveContext.Provider>;
}

/**
 * For a loading shape (ui Skeleton, HOUP-719 pick "swap" A): when the page's
 * real content replaces it, its blocks land the way a page arrives, even on a
 * page that was already on screen or opened in the background. Pass `shown`:
 * the cascade opens only once the shape is on screen (a quick load that never
 * showed it just draws). When the shape goes, the next block that mounts opens
 * the page's cascade, and under Pop the stickers land from above again. If no
 * block comes (an empty page), the scope closes again, so a row added minutes
 * later does not cascade. Nothing moves under still motion.
 */
export function useArriveOnContent(shown: boolean): void {
  const state = React.useContext(ArriveContext);
  const sweep = React.useContext(PopSweepContext);
  const still = useStillMotion();
  /** What the scope and the sweep held before the shape opened them, once it has. */
  const armed = React.useRef<{ state: ArriveState | null; page: { at: number } | undefined; at: number } | null>(null);
  React.useEffect(() => {
    if (!shown || still || armed.current) return;
    armed.current = { state, page: sweep?.shownAt, at: sweep?.shownAt?.at ?? 0 };
    if (state) {
      state.until = 0;
      state.groups?.clear();
      state.swap = true;
    }
    if (sweep?.shownAt) sweep.shownAt.at = 0;
  }, [shown, still, state, sweep]);
  React.useEffect(
    () => () => {
      // The shape went. Blocks of the content that replaced it took their turns in this same commit. If none did,
      // the window opens now, so content a frame later (a list that mounts after it measures) still lands, and an
      // empty page closes it soon after.
      const was = armed.current;
      if (!was) return;
      if (was.state) was.state.swap = false;
      if (was.state && was.state.until === 0) was.state.until = Date.now() + ARRIVE.windowMs;
      const page = was.page;
      if (page) {
        setTimeout(() => {
          if (!page.at) page.at = was.at || 1;
        }, ARRIVE_LATE_MS);
      }
    },
    []
  );
}

/**
 * How long after a group's first block another block of it still joins its turn. It draws from the group's
 * one rise (GroupRise), so it is in step however late it mounts; past this the card is long at rest.
 */
const GROUP_JOIN_MS = 2500;

/**
 * This block's place in its page's cascade, or -1 when it doesn't arrive. Fixed for the block's life.
 * Blocks of one `group` share the first one's place; a block that is `off` takes none.
 */
function useArriveSlot(group: string | undefined, off: boolean): number {
  const state = React.useContext(ArriveContext);
  const [slot] = React.useState(() => {
    if (!state || off) return -1;
    // The first block of a scope that waits for it opens the window.
    if (state.until === 0) state.until = Date.now() + ARRIVE.windowMs;
    // A slice of a card that already took its turn joins it, also after the window: a list mounts a card's lower rows
    // after its head (on a slow first visit, seconds after). It draws from the card's one rise, so it stays in step.
    const had = group == null ? undefined : state.groups?.get(group);
    if (had != null) return Date.now() - had.at < GROUP_JOIN_MS ? had.turn : -1;
    if (Date.now() >= state.until) return -1;
    if (group == null) return state.count.n++;
    const groups = (state.groups ??= new Map());
    const turn = state.count.n++;
    groups.set(group, { turn, at: Date.now() });
    return turn;
  });
  return slot;
}

function ArrivingView({ slot, style, ...props }: ViewProps & { slot: number }) {
  const pop = useThemeMaterial().pop;
  const scope = React.useContext(ArriveContext);
  // Read as the block renders: the shape it replaces is gone by the time effects run.
  const [swap] = React.useState(() => scope?.swap === true);
  const progress = useSharedValue(0);
  // Pop: the sticker lands from above on a spring, and fades in on its own, shorter clock.
  const fade = useSharedValue(0);
  // At rest after its arrival, the block's look is also given to React, as SweepingView does. Reanimated hands React
  // the style's first answer (clear) on every render; when the UI thread's update is lost (a phone that asks for
  // reduced motion ends the move at once, before the native view is on the screen), the block stayed clear for
  // good: the count, the today bar and the Now card missing from Home.
  const [rested, setRested] = React.useState(false);
  React.useEffect(() => {
    // Every branch ends by its own clock plus the net: a lost end still brings the block to rest.
    let endMs: number;
    if (swap) {
      // Replacing a loading shape: the mock's own move (core SKELETON_SWAP), at once, opacity on the spring too.
      endMs = slot * SKELETON_SWAP.stepMs;
      progress.value = withDelay(endMs, withSpring(1, SWAP_SPRING));
    } else if (pop) {
      const wait = POP_ARRIVE.firstMs + slot * POP_ARRIVE.stepMs;
      endMs = wait + POP_ARRIVE.fadeMs;
      fade.value = withDelay(wait, withTiming(1, { duration: POP_ARRIVE.fadeMs, easing: Easing.linear }));
      progress.value = withDelay(wait, withSpring(1, POP_ARRIVE_SPRING));
    } else {
      endMs = arriveDelayMs(slot) + ARRIVE.durationMs;
      progress.value = withDelay(arriveDelayMs(slot), withTiming(1, { duration: ARRIVE.durationMs, easing: SWIFT_OUT }));
    }
    const net = setTimeout(() => setRested(true), endMs + REST_NET_MS);
    return () => clearTimeout(net);
  }, [progress, fade, slot, pop, swap]);
  const arrive = useAnimatedStyle(() =>
    swap
      ? {
          opacity: Math.min(1, progress.value),
          transform: [{ translateY: (1 - progress.value) * SKELETON_SWAP.fromPx }, { scale: 1 }],
        }
      : pop
      ? {
          opacity: fade.value,
          transform: [{ translateY: (1 - progress.value) * POP_ARRIVE.fromPx }, { scale: POP_ARRIVE.fromScale + (1 - POP_ARRIVE.fromScale) * progress.value }],
        }
      : {
          opacity: progress.value,
          transform: [{ translateY: (1 - progress.value) * ARRIVE.risePx }, { scale: 1 }],
        }
  );
  return <Animated.View style={[style, arrive, rested ? RESTED : null]} {...props} />;
}
const POP_ARRIVE_SPRING = springPhysics(POP_ARRIVE.spring);
const SWAP_SPRING = springPhysics(SKELETON_SWAP.spring);

// ── Pop's page sweep (Guy's pick "tabs" A): a page's blocks are stickers that are swept off and land one by one ──

/** One block of a page, as the page's sweep drives it. */
export interface SweepBlock {
  /** The block's own number: the page's clock names it by this. */
  id: number;
  /** Blocks of one group (the slices of one card) take one turn together. */
  group?: string;
  /** Where the block is in the window, or null when it has no box. */
  measure: (then: (box: { x: number; y: number; width: number; height: number } | null) => void) => void;
  /** Hops once on its foot, `waitMs` from now (All clear: every sticker hops). */
  hop: (waitMs: number) => void;
  /** Back at rest, with no move. */
  rest: () => void;
}

/**
 * One page's sweep, told once for all its stickers: which way (`mode` 0 at
 * rest, 1 leaving, 2 landing, 3 rising into place under the kit's 'rise'), the finger's side (`dir`), the time since it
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
  /**
   * How the page's blocks come on. 'sweep' (Pop, the default): they land from the tap's side. 'rise' (Graphite, GRAPHITE_PAGE): they rise into place one by one.
   */
  kind?: 'sweep' | 'rise';
  add: (block: SweepBlock) => () => void;
  /** For a block that mounts while its page is landing: which way, and how long until the landing starts. Null otherwise. */
  landing: () => { dir: 1 | -1; waitMs: number } | null;
  /** When this page's first sticker from above was really on the screen (0 before that): the others time their turn from it. */
  shownAt?: { at: number };
  clock: PopSweepClock;
}

/** How long a sticker's landing spring is followed, in ms: past it the sticker is at rest. */
export const POP_SWEEP_SETTLE_MS = 900;
/** A sticker laid out this long after its page's first one does not land from above any more. */
const ARRIVE_LATE_MS = 1500;
/**
 * How long after its landing should have ended a block is given its rest
 * look by React anyway. A landing's end is heard only from the UI thread (a
 * spring's done callback); when that never comes (a lost frame, a dropped
 * worklet on a slow start), the block stayed clear: parts of Home missing for
 * 25 s and more after a cold start.
 */
const REST_NET_MS = 2500;
let nextBlockId = 1;

export const PopSweepContext = React.createContext<PopSweep | null>(null);

const SWEEP_OUT = Easing.bezierFn(0.4, 0, 1, 1);
const HOP_AT = [...POP_HOP.at];
const HOP_Y = [...POP_HOP.y];
const HOP_SX = [...POP_HOP.scaleX];
const HOP_SY = [...POP_HOP.scaleY];
const SWEEP_IN = springPhysics(POP_TABS.in);
// Graphite's rise (theme kit page 'rise', mock moves.js page B): every block comes on this way, on a
// tab change and on the app's opening alike, as the mock's arrive() and HK.tab both run M.arrive.
const RISE = GRAPHITE_PAGE.arrive;
const RISE_SPRING = springPhysics(RISE.spring);
/** How a block comes on from above (the opening) or from below (a rise): where from, and its turn's step. */
const POP_FROM = { fromPx: POP_ARRIVE.fromPx, fromScale: POP_ARRIVE.fromScale, firstMs: POP_ARRIVE.firstMs, stepMs: POP_ARRIVE.stepMs };
const RISE_FROM = { fromPx: RISE.y, fromScale: RISE.scale, firstMs: 0, stepMs: RISE.staggerMs };
/**
 * One rise for every block of a group (the slices of a group card): the first slice to set its rise going
 * drives `drop`, and every slice draws from it, so a card whose lower slices mount later never tears.
 */
interface GroupRise {
  /** Its own number, so a spring that ends late reaches this rise and no later one. */
  id: number;
  drop: SharedValue<number>;
  started: boolean;
  done: boolean;
  /** The slices waiting to hear the rise is over (their `rested`). */
  rest: Set<() => void>;
  users: number;
}
// Per page (a page drawn again gets its own), and by number for the spring's end.
const groupRises = new WeakMap<PopSweep, Map<string, GroupRise>>();
const risesById = new Map<number, GroupRise>();
let nextRiseId = 1;

function groupRiseDone(id: number) {
  const g = risesById.get(id);
  if (!g) return;
  g.done = true;
  g.rest.forEach((tell) => tell());
  g.rest.clear();
}

/** The group's shared rise, kept while any of its blocks is mounted. Null for a block with no group. */
function useGroupRise(sweep: PopSweep, key: string | undefined): GroupRise | null {
  // Fixed for the block's life, with the rise: a recycled list cell that shows another card keeps its first card's rise.
  const [mine] = React.useState(() => {
    if (key == null) return null;
    let page = groupRises.get(sweep);
    if (!page) groupRises.set(sweep, (page = new Map()));
    let found = page.get(key);
    if (!found) {
      found = { id: nextRiseId++, drop: makeMutable(1), started: false, done: false, rest: new Set(), users: 0 };
      page.set(key, found);
      risesById.set(found.id, found);
    }
    return { g: found, key, page };
  });
  React.useEffect(() => {
    if (!mine) return;
    const { g, key: k, page } = mine;
    g.users++;
    if (!page.has(k)) page.set(k, g);
    risesById.set(g.id, g);
    return () => {
      if (--g.users > 0) return;
      if (page.get(k) === g) page.delete(k);
      risesById.delete(g.id);
    };
  }, [mine]);
  return mine?.g ?? null;
}

/** A block at rest, as React draws it (see `rested` in SweepingView). */
const RESTED = { opacity: 1, transform: [{ translateX: 0 }, { translateY: 0 }, { rotate: '0deg' }, { scaleX: 1 }, { scaleY: 1 }] };

function SweepingView({ sweep, slot, group, style, onLayout, ...props }: ViewProps & { sweep: PopSweep; slot: number; group?: string }) {
  const ref = React.useRef<View>(null);
  // Read when the page asks for turns: a recycled list cell can change cards without remounting.
  const groupNow = React.useRef(group);
  groupNow.current = group;
  const id = React.useRef(0);
  if (!id.current) id.current = nextBlockId++;
  const mine = id.current;
  const own = React.useRef(0);
  // The UI thread keeps each block's last transform (below); a block that
  // unmounts drops its entry, or a long session kept one per block it ever drew.
  React.useEffect(
    () => () => {
      runOnUI((id: number) => {
        'worklet';
        const cache = (globalThis as any).__popSweepTransforms;
        if (cache) delete cache[id];
      })(mine);
    },
    [mine]
  );
  const { mode, dir, t, orders } = sweep.clock;
  // Fixed for the block's life: a theme change remounts the page.
  const rise = sweep.kind === 'rise';
  const from = rise ? RISE_FROM : POP_FROM;
  // How it comes on, decided as it is first drawn, so its very first frame is already off its
  // place and clear: a block that waited for an effect showed at rest for one frame.
  const [born] = React.useState(() => {
    // Not on a page that cascades in: drawn at rest. The page the app opens on draws whole (HOUP-956).
    return slot >= 0 ? { land: sweep.landing(), order: slot } : null;
  });
  const x = useSharedValue(born?.land && !rise ? born.land.dir * POP_TABS.inPx : 0);
  const tilt = useSharedValue(born?.land && !rise ? born.land.dir * POP_TABS.inTiltDeg : 0);
  const fade = useSharedValue(born ? 0 : 1);
  const hop = useSharedValue(0);
  const tall = useSharedValue(0);
  // 1 while the sticker is still off its place on a first arrival (above it; below it under a rise), 0 at rest.
  const drop = useSharedValue(born && (!born.land || rise) ? 1 : 0);
  // The block's height as React last heard it, read on the JS thread. Not `tall.value`: a shared
  // value written from JS is set on the UI thread later, so read back at once it can still say 0.
  // When the layout came before the effect below, the landing then never started and the block
  // stayed clear (blank areas on Home on a phone).
  const laidOut = React.useRef(0);
  // At rest after its landing, the block's look is also given to React. On a slow phone a landing can run
  // out before the native view is put on the screen: the UI thread's last frame is then lost, and the view
  // kept the clear first frame React drew it with (blank areas on Home, every value saying "shown").
  const [rested, setRested] = React.useState(!born);
  // The safety net for a landing whose end never reaches React (REST_NET_MS).
  const net = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const restBy = (ms: number) => {
    if (net.current) clearTimeout(net.current);
    net.current = setTimeout(() => setRested(true), ms + REST_NET_MS);
  };
  React.useEffect(() => () => {
    if (net.current) clearTimeout(net.current);
  }, []);
  // Under a rise, a group card's slices share one rise (GroupRise); a block on its own has its own `drop`.
  const groupKey = rise && born && group != null ? group : undefined;
  const shared = useGroupRise(sweep, groupKey);
  const sharedDrop = shared?.drop ?? null;
  /** Joins the group's rise: the first slice sets it going (true), the rest only wait for it to end. */
  const joinGroup = (): boolean => {
    if (!shared || groupKey == null) return false;
    if (shared.done) setRested(true);
    else shared.rest.add(() => setRested(true));
    const lead = !shared.started;
    shared.started = true;
    return lead;
  };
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
      if (shared && sharedDrop) {
        // The card's rise is over before it began: every slice of it is just there.
        shared.started = true;
        sharedDrop.value = 0;
        groupRiseDone(shared.id);
      }
      setRested(true);
      return;
    }
    const wait = Math.max(0, from.firstMs + order * from.stepMs - late);
    restBy(wait);
    const grouped = !!shared;
    const lead = joinGroup();
    const riseId = shared?.id ?? 0;
    const gDrop = sharedDrop;
    // Set going two frames into the UI thread's own run: while the phone is still putting a big page
    // on the screen it draws no frames, and a landing started on the clock had run by the first one.
    runOnUI(() => {
      'worklet';
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          // A rise fades with its own spring (the style below), so only the drop moves.
          fade.value = rise ? 1 : withDelay(wait, withTiming(1, { duration: POP_ARRIVE.fadeMs, easing: Easing.linear }));
          if (grouped) {
            if (lead && gDrop) {
              gDrop.value = withDelay(
                wait,
                withSpring(0, RISE_SPRING, (done) => {
                  if (done) runOnJS(groupRiseDone)(riseId);
                })
              );
            }
            return;
          }
          drop.value = withDelay(
            wait,
            withSpring(0, rise ? RISE_SPRING : POP_ARRIVE_SPRING, (done) => {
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
      const wait = waitMs + order * (rise ? RISE.staggerMs : POP_TABS.inStepMs);
      restBy(wait);
      if (rise) {
        fade.value = 1;
        if (shared) {
          // A card's slices rise as one: the first sets the card's rise going, the later ones draw from it.
          if (joinGroup() && sharedDrop) {
            const riseId = shared.id;
            sharedDrop.value = withDelay(
              wait,
              withSpring(0, RISE_SPRING, (done) => {
                if (done) runOnJS(groupRiseDone)(riseId);
              })
            );
          }
          return;
        }
        drop.value = 1;
        drop.value = withDelay(
          wait,
          withSpring(0, RISE_SPRING, (done) => {
            if (done) runOnJS(setRested)(true);
          })
        );
        return;
      }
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
      own.current = Date.now() + now.waitMs + order * (rise ? RISE.staggerMs : POP_TABS.inStepMs) + (rise ? GRAPHITE_PAGE.settleMs : POP_SWEEP_SETTLE_MS);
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
      get group() {
        return groupNow.current;
      },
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
        if (sharedDrop) sharedDrop.value = 0;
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
    // A rise from the clock: below its place and smaller, 0 at rest.
    let sy = 0;
    let sk = 1;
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
      } else if (how === 3) {
        const at = t.value - order * RISE.staggerMs;
        if (at < 0) {
          sy = RISE.y;
          sk = RISE.scale;
          sf = 0;
        } else if (at < GRAPHITE_PAGE.settleMs) {
          const v = springAt(RISE.spring, at / 1000);
          sy = (1 - v) * RISE.y;
          sk = RISE.scale + (1 - RISE.scale) * v;
          sf = Math.min(1, v * GRAPHITE_PAGE.fadeGain);
        }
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
    const dv = sharedDrop ? sharedDrop.value : drop.value;
    const ty = interpolate(hop.value, HOP_AT, HOP_Y) + ((1 - interpolate(hop.value, HOP_AT, HOP_SY)) * tall.value) / 2 + dv * from.fromPx + sy;
    const r = tilt.value + st;
    const kx = interpolate(hop.value, HOP_AT, HOP_SX) * (1 + (from.fromScale - 1) * dv) * sk;
    const ky = interpolate(hop.value, HOP_AT, HOP_SY) * (1 + (from.fromScale - 1) * dv) * sk;
    // A rise's opacity follows its own spring (the mock's clamp(v * 1.2)); a sweep's has its own fade.
    const rf = rise ? Math.min(1, Math.max(0, (1 - dv) * GRAPHITE_PAGE.fadeGain)) : 1;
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
    return { opacity: fade.value * sf * rf, transform: kept.a as any };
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

export interface ArriveViewProps extends ViewProps {
  /** 'rise': a block only where the theme kit's page move is 'rise' (Graphite); a plain View elsewhere. */
  only?: 'rise';
  /**
   * Blocks that are one piece on screen (the slices of a group card) share
   * a group: they take one turn together, so the piece moves as one.
   */
  group?: string;
}

/**
 * A drop-in `View` for a block's root (Card, ListGroup, HeroLede): it
 * cascades in when its page is arriving and is a plain View otherwise. On a
 * page that sweeps (Pop) it is one of the page's stickers instead.
 */
export function ArriveView({ children, only, group, ...props }: ArriveViewProps) {
  // A part that takes part only in Graphite's rise is a plain View under every other kit, so Pop's sweep and the Hearth cascade stay as they were.
  const page = useThemeMaterial().kit.page;
  const sweep = React.useContext(PopSweepContext);
  // Off also under Graphite when the rise is not running (Plain animation speed, still motion): no cascade instead.
  const off = only === 'rise' && (page !== 'rise' || !sweep);
  // Still motion (the phone asks for reduced motion, or a still theme): nothing moves, so no block waits clear for
  // a cascade. Under Pop the sweep is already off then (pop-page-sweep), and the cascade must be too. Plain animation
  // speed keeps the cascade, with the rest net in ArrivingView.
  const still = useStillMotion();
  const slot = useArriveSlot(group, off || still);
  if (off) return <View {...props}>{children}</View>;
  // Blocks inside this one arrive with it.
  const inner = (
    <ArriveContext.Provider value={null}>
      <PopSweepContext.Provider value={null}>{children}</PopSweepContext.Provider>
    </ArriveContext.Provider>
  );
  if (sweep) {
    return (
      <SweepingView sweep={sweep} slot={slot} group={group} {...props}>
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
