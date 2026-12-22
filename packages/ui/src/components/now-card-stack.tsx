// Pop (Hearth 8.2; Guy's picks "stack" and "stamp", 2026-12-07): Home's big
// card is the top of a stack of stickers.
//
// - The cards under the top one show an edge each, where a lone card has its
//   hard shadow. Flick the top card away and it goes to the back. Pull the
//   other way and the card before comes back on top. The strip in each
//   card's top edge still says where it is in the queue.
// - Finishing: the slide lands, Done is stamped on the card, ink flies off
//   the hit and the card is knocked onto the stack. The item is finished at
//   the hit, so the count rolls with it. Then a corner lifts, the card flies
//   off, and the next one pops up from under it.
//
// How it is drawn (Guy, Dec 21 2026: "my next swipe is blocked until it
// settles", "i expect the cards to fly through as i swipe", "if i slide back
// into a smaller card ... its super janky until it settles"): every card of
// the queue is mounted, keyed by its item, and never changes what it is in
// React. One shared value, `pos`, says where the stack is, and each card works
// out its own place from it on the UI thread (core nowStackPlace). So a flick,
// a pull back, a tap on Next and a drag along Home's today bar only move
// `pos`: a second flick is taken while the first card is still in the air,
// the spring is aimed again and keeps its speed, and a drag along the bar
// moves the cards under the finger. React hears where the stack landed after
// it has landed and never holds a touch back. The stack's height is set on the
// UI thread too, between the two cards' measured heights (core
// nowStackHeight), so it never hands over to layout at the end of a move.
//
// The numbers are core POP_STACK and POP_CARD_STAMP. Web twin:
// apps/web/src/components/ui/now-card.tsx.
import * as React from 'react';
import { Platform, View, type LayoutChangeEvent } from 'react-native';
import { Gesture } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  cancelAnimation,
  makeMutable,
  runOnJS,
  runOnUI,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import {
  POP_CARD_STAMP,
  POP_INK,
  NOW_QUEUE_MAX,
  POP_STACK,
  VAPOR,
  nowQueueIndex,
  nowStackHeight,
  nowStackPlace,
  nowStackQueueAt,
  nowStackRankWindow,
  nowStackSameCard,
  NOW_STACK_NO_RANK,
  nowStackSteps,
  popTile,
  sectionHue,
  springPhysics,
} from '@homeup/core';
import { popPressThud, usePopPress, type PopPress } from '../primitives/pop-press';
import { useStillMotion, useThemeMaterial } from '../theme/theme-provider';
import { POP_CORNERS, SKETCH_LINE, usePopPage } from '../theme/sketch';
import { ArriveView } from './arrive';
import { DoneStamp } from './done-stamp';
import { InkDust } from './ink-dust';
import { NowCardDeck } from './now-card-deck';
import { FrozenSlots, Slot } from '../primitives/frozen-slots';
import { NowCardFrame, NowCardStrip, type NowCardPagerItem, type NowCardPagerProps } from './now-card';

/** Home's big card: a stack of stickers under Pop, a deck under Graphite, a strip of pages elsewhere. */
export function NowCardPager(props: NowCardPagerProps) {
  const material = useThemeMaterial();
  if (material.pop) return <NowCardStack {...props} />;
  // Graphite: the next cards peek under the top one (now-card-deck.tsx).
  if (material.kit.now === 'deck') return <NowCardDeck {...props} />;
  return <NowCardStrip {...props} />;
}

const FLY = springPhysics(POP_STACK.fly);
const STEP = springPhysics(POP_STACK.step);
const LAND = springPhysics(POP_STACK.land);
/** A card's step down the stack: where its hard shadow would be (5 by 6 by day, 6 by 7 at night). */
const DAY_STEP = { dx: 5, dy: 6 } as const;
const NIGHT_STEP = { dx: 6, dy: 7 } as const;
const FILL = { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 } as const;
// Android only: send each card's zIndex with a key off Reanimated's fast path, so it reaches the
// shadow tree, where Fabric reorders siblings (see layerStyle). iOS reorders from a native zIndex.
const REORDER_VIA_COMMIT = Platform.OS === 'android';
/** Every card's zIndex in React's own props (see layerStyle): equal, so React's sibling order decides. */
const REST_LAYER = 2;
/** True on Reanimated's UI runtime, false on the JS thread (a style's first answer, at mount). */
function onUiThread(): boolean {
  'worklet';
  return (globalThis as { __RUNTIME_KIND?: number }).__RUNTIME_KIND === 2;
}
/** A card's box: pinned to the stack's top and sides, its height set on the UI thread. */
const BOX = { position: 'absolute', left: 0, top: 0, right: 0 } as const;
/**
 * A box's height before its card is measured. Never 0: Fabric culls a view with no area under a scroll
 * view (it is never mounted, so neither are the cards in it: round 3 on the phone, a 16 px stack with
 * no card). The stack is unseen until its top card is measured, so this guess never shows.
 */
const UNMEASURED_H = 160;
/** No card is held, leaving or coming back. */
const NO_RANK = NOW_STACK_NO_RANK;
/** A drag along the bar that starts away from the card: the stack catches up with the finger over this long. */
const STEER_CATCH_MS = 160;
/** The card that comes back has landed: its press is knocked now. */
const BACK_THUD_MS = 300;
/** Cards can be flown by place in the queue: one set of values for each, made once (twice the queue's cap). */
const FLY_SLOTS = 2 * NOW_QUEUE_MAX;
const LIFT_EASE = Easing.bezier(0.16, 1, 0.3, 1);
const FLY_EASE = Easing.bezier(0.4, 0, 1, 1);
const CLOSE_EASE = Easing.bezier(0.45, 0, 0.55, 1);

/** A flicked card's own flight, so two or three can be in the air at once. */
interface Flight {
  x: SharedValue<number>;
  /** 1 from the flick until the flight is over. */
  on: SharedValue<number>;
  /** The rank that was flicked, so a slot shared by two places in a long queue flies only its own card. */
  rank: SharedValue<number>;
}

/** What moves the stack: one set of shared values for all its cards. */
interface Deck {
  /** While a finger drags along the today bar: the rank whose height the stack keeps (else NO_RANK). */
  sizeAt: SharedValue<number>;
  /** Where the stack is: the rank on top, whole at rest, between two while it moves. */
  pos: SharedValue<number>;
  /** The rank `pos` is heading for (where it rests when nothing moves it). */
  aim: SharedValue<number>;
  /** 1 while a finger is on the stack (or on the bar steering it). */
  grab: SharedValue<number>;
  /** The card under the finger, and how far it is pulled and leans. */
  held: SharedValue<number>;
  dragX: SharedValue<number>;
  tilt: SharedValue<number>;
  /** The card before, as it is pulled back in from the left, and where it is. */
  inRank: SharedValue<number>;
  inX: SharedValue<number>;
  /** What still has to land before the card that came back is the plain top card again. */
  inWait: SharedValue<number>;
  /** The finished card that is stamped and peels off, and where it is. */
  outRank: SharedValue<number>;
  outX: SharedValue<number>;
  outY: SharedValue<number>;
  outTilt: SharedValue<number>;
  outScale: SharedValue<number>;
  /** How far the leaving card's shadow reaches: 0 under the card, 1 at rest, more as it lifts. */
  shadow: SharedValue<number>;
  /** The card's width and the leaving card's height, for the peel's turn. */
  width: SharedValue<number>;
  topHeight: SharedValue<number>;
  /** Each queue place's card height (0 until measured), and the leaving card's. */
  heights: SharedValue<number[]>;
  leaveH: SharedValue<number>;
  /** 1 once the big card's place has closed: the last card has left. */
  close: SharedValue<number>;
  flights: Flight[];
  /** The queue's length (a leaving card not counted), how many edges show, and the rank of queue place 0. */
  ringN: SharedValue<number>;
  ringDepth: SharedValue<number>;
  ringOrigin: SharedValue<number>;
  /** 1 once the top card is measured: until then the stack is unseen at a guessed height (its first frame). */
  ready: SharedValue<number>;
  /** The room under the stack that a finished last card closes up. */
  gapBelow: SharedValue<number>;
}

function useDeck(): Deck {
  const pos = useSharedValue(0);
  const aim = useSharedValue(0);
  const grab = useSharedValue(0);
  const held = useSharedValue(NO_RANK);
  const dragX = useSharedValue(0);
  const tilt = useSharedValue(0);
  const inRank = useSharedValue(NO_RANK);
  const sizeAt = useSharedValue(NO_RANK);
  const inX = useSharedValue(0);
  const inWait = useSharedValue(0);
  const outRank = useSharedValue(NO_RANK);
  const outX = useSharedValue(0);
  const outY = useSharedValue(0);
  const outTilt = useSharedValue(0);
  const outScale = useSharedValue(1);
  const shadow = useSharedValue(0);
  const width = useSharedValue(0);
  const topHeight = useSharedValue(0);
  const heights = useSharedValue<number[]>([]);
  const leaveH = useSharedValue(0);
  const close = useSharedValue(0);
  const ringN = useSharedValue(0);
  const ringDepth = useSharedValue(0);
  const ringOrigin = useSharedValue(0);
  const ready = useSharedValue(0);
  const gapBelow = useSharedValue(0);
  const [flights] = React.useState<Flight[]>(() => Array.from({ length: FLY_SLOTS }, () => ({ x: makeMutable(0), on: makeMutable(0), rank: makeMutable(NO_RANK) })));
  return React.useMemo(
    () => ({ sizeAt, pos, aim, grab, held, dragX, tilt, inRank, inX, inWait, outRank, outX, outY, outTilt, outScale, shadow, width, topHeight, heights, leaveH, close, flights, ringN, ringDepth, ringOrigin, ready, gapBelow }),
    [sizeAt, pos, aim, grab, held, dragX, tilt, inRank, inX, inWait, outRank, outX, outY, outTilt, outScale, shadow, width, topHeight, heights, leaveH, close, flights, ringN, ringDepth, ringOrigin, ready, gapBelow]
  );
}

/** The fill and the deep shade of a card of this section (the colours `useSketchBox({ main: true })` gives the real card). */
function cardColours(sectionId: string, night: boolean): { fill: string; shade: string } {
  const tile = popTile(sectionHue(sectionId), night);
  return { fill: tile.cardFill, shade: tile.cardShadow };
}

export function NowCardStack({ items, className, style, gap = 16, fill: cardFill, onTop, handle, link }: NowCardPagerProps) {
  const still = useStillMotion();
  const night = !!usePopPage().night;
  const off = night ? NIGHT_STEP : DAY_STEP;
  const ink = night ? VAPOR.ink : POP_INK;
  const deck = useDeck();

  // Which item is on top once the stack has landed (null follows the head) and
  // where it was, so the stack holds its place when that item leaves the queue.
  const [anchor, setAnchor] = React.useState<{ id: string | null; index: number }>({ id: null, index: 0 });
  // The rank the stack last landed on. Only React's bookkeeping: `pos` moves the cards.
  const [step, setStep] = React.useState(0);
  // The finished card, kept while it is stamped and peels off (the item itself has left the queue by then).
  const [leaving, setLeaving] = React.useState<{ item: NowCardPagerItem; at: number; count: number; stamped: boolean } | null>(null);
  const [expandedId, setExpandedId] = React.useState<string | null>(null);
  const [width, setWidth] = React.useState(0);
  // Each card's content height, and what a card's box adds to it (padding and outline, read off the content's place in it).
  const [content, setContent] = React.useState<Record<string, number>>({});
  const [chrome, setChrome] = React.useState(0);
  const [dust, setDust] = React.useState(0);

  const base = leaving ? items.filter((item) => item.id !== leaving.item.id) : items;
  const n = base.length;
  const ids = base.map((item) => item.id);
  const index = leaving ? (n ? leaving.at % n : 0) : nowQueueIndex(ids, anchor.id, anchor.index);
  // The rank of queue place 0: the top card keeps the rank it landed on, and while a finished card
  // leaves on `step`, the queue starts on the rank after it.
  const origin = (leaving ? step + 1 : step) - index;
  const total = n + (leaving ? 1 : 0);
  const depth = Math.max(0, Math.min(POP_STACK.depth, total - 1));
  const topItem = leaving ? leaving.item : n ? base[index] : null;
  const heightOf = (item: NowCardPagerItem | null): number => (item && content[item.id] && chrome > 0 ? content[item.id] + chrome : 0);
  const topH = heightOf(topItem);
  // Until the top card is measured the stack is unseen at a guessed height (one frame on first mount).
  const measured = topH > 0;
  React.useLayoutEffect(() => {
    deck.ready.value = measured ? 1 : 0;
    deck.gapBelow.value = gap;
  }, [deck, measured, gap]);

  // The edges stand a step further down and right for each one, so the stack
  // takes those steps as room of its own. Without it the last edge hangs into
  // the gap under the card and nearly touches the row below.
  const roomFor = depth * off.dy;
  const room = useSharedValue(roomFor);
  React.useEffect(() => {
    room.value = still ? roomFor : withSpring(roomFor, STEP);
  }, [room, roomFor, still]);

  // Latest values for the callbacks that timers and worklets call later.
  const now = React.useRef({ step, index, n, ids, base, leaving, total, width, topH, origin });
  now.current = { step, index, n, ids, base, leaving, total, width, topH, origin };
  const run = React.useRef<{ timers: ReturnType<typeof setTimeout>[]; owed: NowCardPagerItem | null }>({ timers: [], owed: null });
  const later = (fn: () => void, ms: number) => {
    run.current.timers.push(setTimeout(fn, still ? 0 : ms));
  };
  // Each card's press, by item, so the stack can knock the one that lands.
  const presses = React.useRef(new Map<string, PopPress>());
  const knock = React.useCallback((id: string | undefined, depthOf: number) => {
    const press = id ? presses.current.get(id) : undefined;
    if (press) runOnUI(popPressThud)(press.sink, depthOf);
  }, []);

  // Heights to the UI thread, for the stack's own height as it moves.
  const heightKey = base.map((item) => heightOf(item)).join(',');
  React.useLayoutEffect(() => {
    deck.heights.value = heightKey ? heightKey.split(',').map(Number) : [];
    // `heightKey` holds every height.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deck, heightKey]);
  const leaveHeight = leaving ? heightOf(leaving.item) : 0;
  React.useLayoutEffect(() => {
    deck.leaveH.value = leaveHeight;
    deck.topHeight.value = leaveHeight;
  }, [deck, leaveHeight]);
  React.useEffect(() => {
    deck.width.value = width;
  }, [deck, width]);

  // Leaving mid-celebration still finishes the item.
  React.useEffect(() => {
    const box = run.current;
    return () => {
      box.timers.forEach(clearTimeout);
      const owed = box.owed;
      box.owed = null;
      owed?.onComplete?.();
    };
  }, []);

  // ── Where the stack landed: React's bookkeeping, after the move ─────────
  const landed = React.useCallback((rank: number) => {
    const { origin: o, n: count, base: list, step: was, leaving: gone } = now.current;
    if (count < 1 || gone) return;
    const q = nowStackQueueAt(rank, o, count);
    setStep(rank);
    setAnchor({ id: q === 0 ? null : list[q].id, index: q });
    if (rank !== was) setExpandedId(null);
  }, []);
  const thudLater = (rank: number) => {
    later(() => {
      const { origin: o, n: count, base: list } = now.current;
      if (count > 0) knock(list[nowStackQueueAt(rank, o, count)].id, POP_STACK.landThud);
    }, BACK_THUD_MS);
  };

  // ── Moving the stack (UI thread) ───────────────────────────────────────
  React.useLayoutEffect(() => {
    deck.ringN.value = n;
    deck.ringDepth.value = depth;
    deck.ringOrigin.value = origin;
  }, [deck, n, depth, origin]);
  const flightOf = (rank: number, o: number, count: number): Flight => {
    'worklet';
    return deck.flights[nowStackQueueAt(rank, o, count) % FLY_SLOTS];
  };
  /** One of the two moves of a card coming back (it, and the stack) has landed: once both have, it is the plain top card. */
  const inLanded = () => {
    'worklet';
    deck.inWait.value -= 1;
    if (deck.inWait.value <= 0) {
      deck.inWait.value = 0;
      deck.inRank.value = NO_RANK;
    }
  };
  /** Every card in the air lands where `pos` puts it (the stack moves past them on its own value). */
  const groundFlights = () => {
    'worklet';
    for (let i = 0; i < deck.flights.length; i++) {
      if (!deck.flights[i].on.value) continue;
      cancelAnimation(deck.flights[i].x);
      deck.flights[i].on.value = 0;
    }
  };
  /** A card still landing from a pull back stops where it is: returns its x when it is the card on `rank`, else 0. */
  const catchIncoming = (rank: number, count: number): number => {
    'worklet';
    if (deck.inRank.value === NO_RANK) return 0;
    cancelAnimation(deck.inX);
    const x = nowStackSameCard(deck.inRank.value, rank, Math.max(1, count)) ? deck.inX.value : 0;
    deck.inRank.value = NO_RANK;
    deck.inWait.value = 0;
    return x;
  };
  /** `pos` springs to `to` and tells React where it landed (unless a finger took it first). */
  const springTo = (to: number, velocity = 0) => {
    'worklet';
    deck.aim.value = to;
    const done = (finished?: boolean) => {
      'worklet';
      if (!finished || deck.grab.value) return;
      deck.held.value = NO_RANK;
      deck.dragX.value = 0;
      deck.tilt.value = 0;
      inLanded();
      runOnJS(landed)(to);
    };
    if (still) {
      deck.pos.value = to;
      done(true);
    } else deck.pos.value = withSpring(to, { ...STEP, velocity }, done);
  };
  /** The card on `rank` flies off to the left from `x` at speed `v`, and the stack steps on. */
  const flick = (rank: number, x: number, v: number, o: number, count: number, wide: number) => {
    'worklet';
    const flight = flightOf(rank, o, count);
    flight.on.value = 1;
    flight.rank.value = rank;
    flight.x.value = x;
    const gone = (finished?: boolean) => {
      'worklet';
      if (finished) flight.on.value = 0;
    };
    if (still) {
      flight.x.value = -(wide + POP_STACK.flyPast);
      gone(true);
    } else flight.x.value = withSpring(-(wide + POP_STACK.flyPast), { ...FLY, velocity: v }, gone);
    springTo(rank + 1);
  };
  /** The card before `rank` comes back on top from `from` at speed `v`. */
  const bringBack = (rank: number, from: number, v: number, o: number, count: number) => {
    'worklet';
    const back = rank - 1;
    const flight = flightOf(back, o, count);
    // A card still in the air is caught where it is.
    if (flight.on.value && nowStackSameCard(flight.rank.value, back, count)) {
      cancelAnimation(flight.x);
      flight.on.value = 0;
    }
    deck.inRank.value = back;
    deck.inX.value = from;
    deck.inWait.value = 2;
    const inDone = (finished?: boolean) => {
      'worklet';
      if (finished) inLanded();
    };
    if (still) {
      deck.inX.value = 0;
      inDone(true);
    } else deck.inX.value = withSpring(0, { ...LAND, velocity: v }, inDone);
    springTo(back);
  };

  // ── Next, Back, the strip and the today bar's taps ─────────────────────
  // `line`: along Home's today bar, so the mark never runs back through the wrap (HOUP-913).
  // The stack is aimed again from where it is heading, also mid-move: taps chain.
  const goTo = (to: number, way: 'round' | 'line' = 'round'): boolean => {
    // A finger on the today bar owns the stack; its own release lands it (a pick fired as it lifts would fly a stray card).
    if (deck.grab.value) return false;
    const { n: count, origin: o, width: wide, leaving: gone } = now.current;
    if (gone || count < 2 || to < 0 || to >= count) return false;
    const aimAt = Math.round(deck.aim.value);
    const steps = nowStackSteps(nowStackQueueAt(aimAt, o, count), to, count, way);
    // Already there, or on its way (a drag along the bar has put it there).
    if (steps === 0) return true;
    setExpandedId(null);
    runOnUI((a: number, k: number) => {
      'worklet';
      // A card still landing from a pull back is taken from where it is.
      const caught = catchIncoming(a, count);
      if (k === 1) {
        // One card on: it is flicked, as a finger would.
        const x = caught || (deck.held.value === a ? deck.dragX.value : 0);
        deck.held.value = NO_RANK;
        flick(a, x, -POP_STACK.tapFlick, o, count, wide);
      } else if (k === -1) {
        const flight = flightOf(a - 1, o, count);
        const flying = flight.on.value && nowStackSameCard(flight.rank.value, a - 1, count);
        bringBack(a, flying ? flight.x.value : -(wide + POP_STACK.backWait), 0, o, count);
      } else {
        // Further: the cards fly through on the stack's own value.
        groundFlights();
        springTo(a + k);
      }
    })(aimAt, steps);
    if (steps === -1) thudLater(aimAt - 1);
    return true;
  };
  const goToRef = React.useRef(goTo);
  goToRef.current = goTo;
  React.useImperativeHandle(
    handle,
    () => ({
      goTo: (id: string) => {
        const to = now.current.ids.indexOf(id);
        return to >= 0 && goToRef.current(to, 'line') ? id : null;
      },
      next: () => {
        const { n: count, origin: o, ids: list } = now.current;
        const to = (nowStackQueueAt(Math.round(deck.aim.value), o, Math.max(1, count)) + 1) % Math.max(1, count);
        return count > 1 && goToRef.current(to) ? list[to] : null;
      },
      back: () => {
        const { n: count, origin: o, ids: list } = now.current;
        const to = (nowStackQueueAt(Math.round(deck.aim.value), o, Math.max(1, count)) - 1 + count) % Math.max(1, count);
        return count > 1 && goToRef.current(to) ? list[to] : null;
      },
    }),
    [deck]
  );

  // ── Home's today bar (HOUP-932): it reads where the stack is, and a drag along it steers the stack ──
  const steerTo = useSharedValue(-1);
  const steerEnd = useSharedValue(-1);
  /** The rank of queue place 0 in the turn the stack was in when the drag began. */
  const steerBase = useSharedValue(0);
  /** 1 while a finger is on the today bar (the steer reaction's own state). */
  const steerOn = useSharedValue(0);
  /** How far the stack still is from the finger when a drag along the bar begins: it eases away, so the cards fly to the finger. */
  const steerOff = useSharedValue(0);
  const isLeaving = !!leaving;
  const window = nowStackRankWindow(ids, origin, leaving ? { id: leaving.item.id, rank: step } : null);
  const windowKey = `${window.rank0}|${window.ids.map((id) => id ?? '').join('\n')}`;
  const queueKey = ids.join('\n');
  const steer = React.useMemo(() => ({ to: steerTo, end: steerEnd }), [steerTo, steerEnd]);
  React.useLayoutEffect(() => {
    if (!link) return;
    const [rank0, list] = windowKey.split('|');
    link.set({
      pos: deck.pos,
      rank0: Number(rank0),
      ids: list ? list.split('\n').map((id) => id || null) : [],
      queue: queueKey ? queueKey.split('\n') : [],
      steer,
    });
  }, [link, deck.pos, windowKey, queueKey, steer]);
  React.useEffect(() => (link ? () => link.set(null) : undefined), [link]);
  // The finger on the bar: the stack is where the finger is, so the cards fly through under it.
  useAnimatedReaction(
    () => [steerTo.value, steerOff.value] as const,
    ([to, offBy]) => {
      // Whether a finger is on the bar is kept in a shared value, not read from `was`: a mapper rebuilt
      // by a React commit (the queue changed) starts with no `was`, and would miss the finger lifting.
      // The finger lifts: always let go, even if the queue shrank or a card was finished meanwhile
      // (a `grab` left at 1 stops every later landing from reaching React).
      if (to < 0 && steerOn.value) {
        steerOn.value = 0;
        deck.grab.value = 0;
        deck.sizeAt.value = NO_RANK;
        cancelAnimation(steerOff);
        steerOff.value = 0;
        if (n < 2 || isLeaving) return;
        const end = steerEnd.value;
        springTo(end >= 0 ? steerBase.value + end : Math.round(deck.pos.value));
        return;
      }
      if (n < 2 || isLeaving) return;
      if (to >= 0) {
        if (!steerOn.value) {
          steerOn.value = 1;
          cancelAnimation(deck.pos);
          deck.sizeAt.value = Math.round(deck.pos.value);
          deck.grab.value = 1;
          deck.held.value = NO_RANK;
          catchIncoming(NO_RANK, n);
          groundFlights();
          const a = Math.round(deck.aim.value);
          steerBase.value = a - nowStackQueueAt(a, origin, n);
          const gapBy = deck.pos.value - (steerBase.value + to);
          steerOff.value = gapBy;
          steerOff.value = still ? 0 : withTiming(0, { duration: STEER_CATCH_MS, easing: LIFT_EASE });
          deck.pos.value = steerBase.value + to + (still ? 0 : gapBy);
        } else deck.pos.value = steerBase.value + to + offBy;
        deck.aim.value = steerBase.value + Math.round(to);
      }
    },
    [n, isLeaving, origin, still]
  );

  const topId = leaving ? null : n ? base[index].id : null;
  React.useEffect(() => {
    onTop?.(topId, index, n);
  }, [onTop, topId, index, n]);

  // The peel's values start clean when the finished card is drawn as leaving (the same commit that
  // makes it the peel's card, mode 0), not at the hit: a second finish must not read the last peel's end
  // (off the right edge, lifted). `outRank` also hides the card before (by wrap) and gives the stack the
  // stamped card's height. Not in `celebrate`: until React draws the leaving card, `outRank` would hide it.
  const leavingId = leaving?.item.id ?? null;
  React.useLayoutEffect(() => {
    if (!leavingId) return;
    const rank = now.current.step;
    const stacked = now.current.total > 1;
    runOnUI(() => {
      'worklet';
      catchIncoming(NO_RANK, 1);
      groundFlights();
      deck.held.value = NO_RANK;
      cancelAnimation(deck.outX);
      cancelAnimation(deck.outY);
      cancelAnimation(deck.outTilt);
      cancelAnimation(deck.outScale);
      cancelAnimation(deck.shadow);
      deck.outX.value = 0;
      deck.outY.value = 0;
      deck.outTilt.value = 0;
      deck.outScale.value = 1;
      deck.shadow.value = stacked ? 0 : 1;
      deck.outRank.value = rank;
    })();
    // Runs once per finished card; the worklets read shared values only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leavingId]);
  // ── Finishing ──────────────────────────────────────────────────────────
  const celebrate = (item: NowCardPagerItem) => {
    if (leaving) return;
    run.current.owed = item;
    setExpandedId(null);
    setLeaving({ item, at: index, count: total, stamped: true });
  };
  /** The stamp hits: the card is knocked, ink flies, and the item is finished (so the count rolls now). */
  const hit = () => {
    const owed = run.current.owed;
    run.current.owed = null;
    knock(now.current.leaving?.item.id, 1);
    setDust((d) => d + 1);
    // The lift and the fly are set going here, on hold until the card has
    // been knocked, so they cannot be held up by the work of finishing the
    // item: on a phone that write can hold the JS thread for a second or
    // more, and a timer waiting on it took the whole move with it.
    // Under still motion every step is its own turn of 0 ms, so the stamp is
    // read before the card goes.
    if (still) later(() => peel(0), POP_CARD_STAMP.holdMs);
    else peel(POP_CARD_STAMP.holdMs);
    owed?.onComplete?.();
  };
  /** A corner lifts, the card flies off, and the next one pops up from under it. */
  const peel = (waitMs = 0) => {
    const { step: rank, n: left, width: wide, total: cards } = now.current;
    const { liftMs, flyMs, liftTiltDeg, liftScale, liftRise, liftShadow, flyPast, flyRise, flyTiltDeg, stepAfterMs, closeMs } = POP_CARD_STAMP;
    const far = wide + flyPast;
    const stacked = cards > 1;
    runOnUI(() => {
      'worklet';
      // Nothing else is moving while a card is finished: the queue's places shift by one under it.
      catchIncoming(NO_RANK, 1);
      groundFlights();
      deck.held.value = NO_RANK;
      deck.outX.value = 0;
      deck.outY.value = 0;
      deck.outTilt.value = 0;
      deck.outScale.value = 1;
      deck.shadow.value = stacked ? 0 : 1;
      deck.outRank.value = rank;
      deck.shadow.value = withDelay(waitMs, withTiming(liftShadow, { duration: liftMs, easing: LIFT_EASE }));
      deck.outScale.value = withDelay(waitMs, withTiming(liftScale, { duration: liftMs, easing: LIFT_EASE }));
      deck.outTilt.value = withDelay(waitMs, withSequence(withTiming(liftTiltDeg, { duration: liftMs, easing: LIFT_EASE }), withTiming(flyTiltDeg, { duration: flyMs, easing: FLY_EASE })));
      deck.outY.value = withDelay(waitMs, withSequence(withTiming(-liftRise, { duration: liftMs, easing: LIFT_EASE }), withTiming(-liftRise - flyRise, { duration: flyMs, easing: FLY_EASE })));
      deck.outX.value = withDelay(waitMs + liftMs, withTiming(far, { duration: flyMs, easing: FLY_EASE }));
      deck.aim.value = rank + 1;
      if (left > 0) deck.pos.value = withDelay(waitMs + stepAfterMs, withSpring(rank + 1, STEP));
      else deck.close.value = withDelay(waitMs + liftMs + flyMs, withTiming(1, { duration: closeMs, easing: CLOSE_EASE }));
    })();
    later(
      () => {
        const { n: count, leaving: gone, ids: list } = now.current;
        if (!gone) return;
        const to = count ? gone.at % count : 0;
        setLeaving(null);
        if (count > 0) {
          setStep(rank + 1);
          setAnchor({ id: to === 0 ? null : (list[to] ?? null), index: to });
        }
        // With no card left, the place stays closed and the card stays where it flew: it is reset when
        // the next card comes (below). Reset here, the UI thread put the gone card back at rest one
        // frame before React took it away, and on a busy phone it showed again for a moment.
      },
      waitMs + liftMs + flyMs + (left > 0 ? 0 : closeMs)
    );
  };

  // The big card's place closed when the last card left: open it again when the next card comes.
  const hadCards = React.useRef(n > 0);
  React.useLayoutEffect(() => {
    if (n > 0 && !hadCards.current && !leaving) {
      deck.close.value = 0;
      deck.outRank.value = NO_RANK;
    }
    if (!leaving) deck.outRank.value = NO_RANK;
    hadCards.current = n > 0 || !!leaving;
    // The shared values are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n, leaving]);

  // ── The flick (UI thread, any card's head) ─────────────────────────────
  // Every card's head takes the same pan, and it moves whichever card the
  // stack is heading for, so a second flick is taken while the first card is
  // still in the air (it lands on the card coming up, or on the one leaving).
  // A clearly sideways drag; a vertical one fails it and stays the screen's scroll.
  // One finger moves the stack at a time, so the pans share what a drag began from.
  const [rest] = React.useState(() => ({ dir: makeMutable(0), from: makeMutable(0), at: makeMutable(0), inFrom: makeMutable(0), xBase: makeMutable(0) }));
  const makePan = () => {
    const count = n;
    const o = origin;
    const wide = width;
    return Gesture.Pan()
      .enabled(!leaving && wide > 0 && total > 0)
      .activeOffsetX([-12, 12])
      .failOffsetY([-12, 12])
      .onStart(() => {
        'worklet';
        deck.grab.value = 1;
        // The finger takes the stack where it is; the card it moves is the one the stack is heading for.
        cancelAnimation(deck.pos);
        rest.from.value = deck.pos.value;
        rest.at.value = Math.round(deck.aim.value);
        rest.dir.value = 0;
        rest.xBase.value = 0;
        // A card still landing from a pull back is the one the finger takes: caught where it is.
        if (deck.inRank.value !== NO_RANK) {
          cancelAnimation(deck.inX);
          if (nowStackSameCard(deck.inRank.value, rest.at.value, Math.max(1, count))) rest.xBase.value = deck.inX.value;
          deck.inRank.value = NO_RANK;
          deck.inWait.value = 0;
        }
        cancelAnimation(deck.dragX);
        deck.held.value = rest.at.value;
        deck.dragX.value = rest.xBase.value;
      })
      .onUpdate((event) => {
        'worklet';
        const dx = event.translationX;
        const a = rest.at.value;
        if (count < 2) {
          deck.held.value = a;
          deck.dragX.value = dx * POP_STACK.loneGive;
          deck.tilt.value = dx / POP_STACK.loneTiltPer;
          return;
        }
        if (dx <= 0) {
          // Toward the next card: the top one follows the finger and leans, the stack starts to step up.
          if (rest.dir.value === 1) deck.inRank.value = NO_RANK;
          rest.dir.value = -1;
          deck.held.value = a;
          deck.dragX.value = rest.xBase.value + dx;
          deck.tilt.value = Math.max(-POP_STACK.tiltMax, Math.min(0, (rest.xBase.value + dx) / POP_STACK.tiltPer));
          deck.pos.value = Math.min(a + 1, rest.from.value + Math.min(1, -dx / POP_STACK.dragSpan) * POP_STACK.dragShare);
        } else {
          // The other way: the card before comes in from the left, over the stack (caught in the air if it is still flying).
          if (rest.dir.value !== 1) {
            rest.dir.value = 1;
            const flight = flightOf(a - 1, o, count);
            if (flight.on.value) {
              cancelAnimation(flight.x);
              flight.on.value = 0;
              rest.inFrom.value = flight.x.value - dx * POP_STACK.backGain;
            } else rest.inFrom.value = -(wide + POP_STACK.backLead);
            deck.inRank.value = a - 1;
            deck.inWait.value = 0;
          }
          deck.held.value = a;
          deck.inX.value = Math.min(0, rest.inFrom.value + dx * POP_STACK.backGain);
          deck.dragX.value = rest.xBase.value + dx * POP_STACK.backGive;
          deck.tilt.value = 0;
          deck.pos.value = Math.max(a - 1, rest.from.value - Math.min(1, dx / POP_STACK.backSpan) * POP_STACK.backShare);
        }
      })
      .onEnd((event) => {
        'worklet';
        deck.grab.value = 0;
        const dx = event.translationX;
        const v = event.velocityX;
        const a = rest.at.value;
        if (count < 2) {
          deck.held.value = NO_RANK;
          deck.dragX.value = still ? 0 : withSpring(0, STEP);
          deck.tilt.value = still ? 0 : withSpring(0, STEP);
          return;
        }
        const next = rest.dir.value === -1 && (dx < -POP_STACK.nextAt || (v < -POP_STACK.nextFlick && dx < 0));
        const prev = rest.dir.value === 1 && (dx > POP_STACK.backAt || (v > POP_STACK.backFlick && dx > 0));
        if (next) {
          // Flicked away: it flies off on its own spring, and the stack steps up under it.
          const slot = Math.min(Math.max(a - deck.pos.value, 0), depth);
          const x = deck.dragX.value + off.dx * slot;
          deck.held.value = NO_RANK;
          deck.dragX.value = 0;
          deck.tilt.value = 0;
          flick(a, x, v, o, count, wide);
          return;
        }
        if (prev) {
          // Pulled back: the card before lands on top, the stack steps down.
          deck.dragX.value = still ? 0 : withSpring(0, STEP);
          bringBack(a, deck.inX.value, v, o, count);
          runOnJS(thudLater)(a - 1);
          return;
        }
        // Let go short of either: everything goes back.
        deck.dragX.value = still ? 0 : withSpring(0, STEP);
        deck.tilt.value = still ? 0 : withSpring(0, STEP);
        if (rest.dir.value === 1) {
          deck.inWait.value = 2;
          const gone = (finished?: boolean) => {
            'worklet';
            if (finished) inLanded();
          };
          if (still) {
            deck.inX.value = -(wide + POP_STACK.backWait);
            gone(true);
          } else deck.inX.value = withTiming(-(wide + POP_STACK.backWait), { duration: 200, easing: FLY_EASE }, gone);
        }
        springTo(a);
      })
      .onFinalize(() => {
        'worklet';
        // A cancelled pan (the screen scrolled after all) puts the stack back where it was heading.
        if (deck.grab.value) {
          deck.grab.value = 0;
          deck.dragX.value = still ? 0 : withSpring(0, STEP);
          deck.tilt.value = still ? 0 : withSpring(0, STEP);
          if (deck.inRank.value !== NO_RANK) {
            deck.inWait.value = 2;
            const gone = (finished?: boolean) => {
              'worklet';
              if (finished) inLanded();
            };
            if (still) {
              deck.inX.value = -(wide + POP_STACK.backWait);
              gone(true);
            } else deck.inX.value = withTiming(-(wide + POP_STACK.backWait), { duration: 200, easing: FLY_EASE }, gone);
          }
          springTo(rest.at.value);
        }
      });
  };
  // A pan for every card's head, made again only when what they read changes.
  const pans = React.useMemo(
    () => base.map(() => makePan()),
    // The pans read these, and the shared values, which are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [n, origin, width, !!leaving, total, depth, still, off.dx]
  );

  // Reads shared values only (no deps), so the deck's view is made once and React never draws it again
  // (a redraw would put it back to this style's first answer: the round-2 phone run's 80 px stack).
  const deckStyle = useAnimatedStyle(() => {
    const ready = deck.ready.value === 1;
    // The height steps to the card the stack is nearest, once per card, never every frame: a height
    // is layout, so each change commits the shadow tree and lays out the whole page (round 14 on the
    // Pixel: following the finger frame by frame made a card swipe's median frame 35 ms, main 19 ms).
    const h = ready ? nowStackHeight(sizeRank(deck), deck.ringOrigin.value, deck.heights.value, deck.outRank.value, deck.leaveH.value) : UNMEASURED_H;
    const shut = ready ? deck.close.value : 0;
    return { height: h * (1 - shut), marginBottom: room.value * (1 - shut) - deck.gapBelow.value * shut, opacity: ready ? 1 : 0 };
  });

  const onLayout = React.useCallback((e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width), []);
  // The stack's own box, made once (frozen-slots.tsx): its cards come in through a slot.
  const deckTree = React.useMemo(
    () => (
      <Animated.View onLayout={onLayout} style={deckStyle}>
        <Slot name="cards" />
      </Animated.View>
    ),
    [onLayout, deckStyle]
  );
  const onContent = React.useCallback((id: string, height: number, top: number) => {
    setContent((prev) => (prev[id] === height ? prev : { ...prev, [id]: height }));
    if (top > 0) setChrome((was) => (was === 2 * top ? was : 2 * top));
  }, []);

  if (!topItem) return null;

  const stacked = total > 1;
  const openId = !leaving && expandedId !== null && expandedId === topItem.id ? expandedId : null;
  // Each card says where it is in the queue. Under the today bar (a fixed fill) the bar says where the card is,
  // so the card has no strip of its own.
  const stripFor = (place: number, count: number) => (count > 1 && !cardFill ? { index: place, count, onPick: (to: number) => void goTo(to) } : undefined);
  const live = !leaving;
  const shared = { deck, off, night, onContent, fill: cardFill, presses: presses.current };
  // Draw order lives on the UI thread: each card's zIndex (cardLayer) puts the top card and any card
  // in the air over the rest as the stack moves. React's sibling order never changes as the stack moves
  // (queue order, back to front, so before the first UI frame the top card is still drawn last).
  // Round 16 on the Pixel: re-sorting the cards by where the stack landed made React move every card,
  // and Android took down and put back 300 to 400 views at the start of each swipe (main: 20).
  const order = base.map((item, q) => ({ item, q })).reverse();

  return (
    // The stack is one of its page's stickers: it is swept off and lands with them (arrive.tsx).
    <ArriveView className={className} style={style}>
      <FrozenSlots value={{ cards: <>
        {/* An edge for each card of the queue, a plain sticker in its colour, that stands as far down
            the stack as the card is. The edges are drawn before every card, so a real card is
            always over the edges. */}
        {stacked &&
          order.map(({ item, q }) => (
            <StackEdge key={`edge:${item.id}`} deck={deck} rank={origin + q} off={off} ink={ink} fill={cardFill ?? cardColours(item.sectionId, night).fill} />
          ))}
        {(() => {
          const leavingCard = leaving && (
            // The finished card keeps its key and its place among its siblings, so it is the same view as it peels off.
            <StackCard
              key={leaving.item.id}
              {...shared}
              item={leaving.item}
              rank={step}
              leaving
              stacked={stacked}
              top={false}
              strip={stripFor(leaving.at, leaving.count)}
              stamp={leaving.stamped ? hit : undefined}
              dust={dust}
            />
          );
          const cards = order.map(({ item, q }) => {
            const isTop = item.id === topId;
            return (
              <StackCard
                key={item.id}
                {...shared}
                item={item}
                rank={origin + q}
                stacked={stacked}
                top={isTop && live}
                strip={stripFor(q, n)}
                pan={pans[q]}
                expanded={isTop && openId === item.id}
                onToggleExpanded={isTop && live ? () => setExpandedId((open) => (open === item.id ? null : item.id)) : undefined}
                onComplete={isTop && live && item.onComplete ? () => celebrate(item) : undefined}
              />
            );
          });
          if (!leavingCard) return cards;
          // Until the item is finished it is still in `items`: draw it where it stood.
          const at = items.findIndex((item) => item.id === leaving.item.id);
          // `cards` runs back to front (queue order reversed), so a card's place counts from the end.
          const before = at < 0 ? 0 : cards.length - items.slice(0, at).filter((item) => item.id !== leaving.item.id).length;
          return [...cards.slice(0, before), leavingCard, ...cards.slice(before)];
        })()}
      </> }}>
        {deckTree}
      </FrozenSlots>
    </ArriveView>
  );
}

// How the card stands, from the stack's values alone (UI thread). In order:
// leaving (the finished card's peel), hidden (the card before, by wrap, while a finished card leaves),
// coming back (pulled in from the left), held (under the finger), flying (flicked off, on its own
// spring), and otherwise where `pos` puts it: in the stack, off the left edge as the card before, or
// out of sight further back (its edge shows it).
function cardMode(deck: Deck, at: SharedValue<number>, gone: SharedValue<number>): number {
  'worklet';
  if (gone.value) return 0;
  const n = deck.ringN.value;
  const r = at.value;
  // While a finished card leaves, the queue starts on the rank after it: the card before (by wrap)
  // shares the leaving card's rank and waits out of sight, never under the stamped card.
  if (n >= 2 && deck.outRank.value !== NO_RANK && nowStackSameCard(r, deck.outRank.value, n) && deck.pos.value < deck.outRank.value + 1) return 5;
  if (n >= 1 && nowStackSameCard(deck.inRank.value, r, n)) return 2;
  if (n >= 1 && nowStackSameCard(deck.held.value, r, n)) return 1;
  const d = nowStackPlace(r, deck.pos.value, n);
  const flight = deck.flights[nowStackQueueAt(r, deck.ringOrigin.value, Math.max(1, n)) % FLY_SLOTS];
  if (n >= 2 && flight.on.value && nowStackSameCard(flight.rank.value, r, n) && d > 1) return 3;
  return 4;
}

/**
 * The card's draw order, as the zIndex of the card's OUTER view, set on the UI thread. On Android it
 * reaches the shadow tree with layerStyle's transformOrigin, where Fabric reorders the siblings. An
 * elevation does not reorder there: React's order won every time (Pixel 8, round 5). Top of the stack
 * highest; then by how far down; cards in the air, coming back and leaving over all of them.
 */
/**
 * The rank whose height the stack has: the card it is nearest, in whole steps (a height is layout, so
 * never every frame), and while a finger drags along the today bar the card it stood on when the drag
 * began. Round 15 on the Pixel: across cards of one and two lines the page below hopped at each card.
 */
function sizeRank(deck: Deck): number {
  'worklet';
  return deck.sizeAt.value !== NO_RANK ? deck.sizeAt.value : Math.round(deck.pos.value);
}

function cardLayer(deck: Deck, at: SharedValue<number>, gone: SharedValue<number>): number {
  'worklet';
  const m = cardMode(deck, at, gone);
  if (m === 0) return 40;
  if (m === 2) return 36;
  if (m === 3) return 34;
  if (m === 1) return 32;
  if (m === 5) return 1;
  const n = deck.ringN.value;
  // Whole steps only, by the nearest rest: a card the stack is passing over counts as where it will
  // land. Round 13: on a spring's overshoot the new top card read as "the card before, off the left"
  // (34), then the top (30), then 34 again, so the card under it showed through for 2 to 3 frames.
  const raw = nowStackPlace(at.value, deck.pos.value, n);
  // The card before, more than half way off the left edge but still over the stack, stays over it
  // (a long move along the bar: it would drop behind every card half way through).
  if (n >= 2 && raw > n - 1 && raw < n - 0.5) return 33;
  const d = Math.round(raw) % Math.max(1, n);
  // Whole steps only: a zIndex that changed every frame would commit the shadow tree every frame (round 10: 76% of frames over 17 ms).
  return Math.max(3, 30 - 2 * d);
}

/**
 * A card's rank, kept on the UI thread so the card's animated views never need React to draw them again
 * (frozen-slots.tsx). Set before paint; a rank only ever moves by whole turns of the queue while a card
 * is on screen, which puts the card in the same place.
 */
function useRankValue(rank: number): SharedValue<number> {
  const value = useSharedValue(rank);
  React.useLayoutEffect(() => {
    value.value = rank;
  }, [value, rank]);
  return value;
}

/** One card's edge under the stack: a plain sticker in the card's colour, as far down as the card is. */
function StackEdge({ deck, rank, off, ink, fill }: { deck: Deck; rank: number; off: { dx: number; dy: number }; ink: string; fill: string }) {
  const { dx, dy } = off;
  const at = useRankValue(rank);
  const style = useAnimatedStyle(() => {
    const d = nowStackPlace(at.value, deck.pos.value, deck.ringN.value);
    const slot = Math.min(Math.max(d, 0), deck.ringDepth.value);
    return { transform: [{ translateX: dx * slot }, { translateY: dy * slot }] };
  });
  // One view: the sticker is the moving view itself (Home's view budget). Made again only if the colours change.
  return React.useMemo(
    () => <Animated.View pointerEvents="none" style={[FILL, POP_CORNERS, { borderWidth: SKETCH_LINE, borderColor: ink, backgroundColor: fill }, style]} />,
    [style, ink, fill]
  );
}

interface StackCardProps {
  deck: Deck;
  item: NowCardPagerItem;
  /** The card's rank: queue place plus the stack's origin (or, while it leaves, the rank it leaves from). */
  rank: number;
  /** The finished card, stamped and peeling off. */
  leaving?: boolean;
  /** The card React last saw land on top: it opens, unfolds and can be finished. */
  top: boolean;
  off: { dx: number; dy: number };
  night: boolean;
  /** Cards stand under the top one, so it has no drop of its own. */
  stacked: boolean;
  strip?: { index: number; count: number; onPick: (at: number) => void };
  pan?: React.ComponentProps<typeof NowCardFrame>['headGesture'];
  expanded?: boolean;
  onToggleExpanded?: () => void;
  onComplete?: () => void;
  /** Done is stamped on the card: called at the hit. */
  stamp?: () => void;
  /** Counts the hits, so the ink flies once per hit. */
  dust?: number;
  onContent: (id: string, height: number, top: number) => void;
  presses: Map<string, PopPress>;
  /** Every card in this colour (Home's card under the today bar). */
  fill?: string | null;
}

function StackCard({ deck, item, rank, leaving = false, top, off, night, stacked, strip, pan, expanded, onToggleExpanded, onComplete, stamp, dust = 0, onContent, presses, fill: cardFill }: StackCardProps) {
  const press = usePopPress();
  React.useLayoutEffect(() => {
    presses.set(item.id, press);
    return () => {
      if (presses.get(item.id) === press) presses.delete(item.id);
    };
  }, [presses, item.id, press]);
  const colours = cardColours(item.sectionId, night);
  const fill = cardFill ?? colours.fill;
  const shade = cardFill ? (night ? VAPOR.ink : POP_INK) : colours.shade;
  const { dx, dy } = off;
  const sink = press.sink;
  // Everything the animated views read is a shared value, so they are made once and never drawn again by React.
  const at = useRankValue(rank);
  const gone = useSharedValue(leaving ? 1 : 0);
  const lone = useSharedValue(stacked ? 0 : 1);
  React.useLayoutEffect(() => {
    gone.value = leaving ? 1 : 0;
    lone.value = stacked ? 0 : 1;
  }, [gone, lone, leaving, stacked]);

  const cardStyle = useAnimatedStyle(() => {
    const m = cardMode(deck, at, gone);
    const n = deck.ringN.value;
    const depth = deck.ringDepth.value;
    const r = at.value;
    if (m === 0) {
      const x = deck.outX.value;
      const scale = deck.outScale.value;
      const turn = deck.outTilt.value;
      // A peel turns about the bottom left corner: move the middle to where that turn puts it.
      const rad = (turn * Math.PI) / 180;
      const vx = deck.width.value / 2;
      const vy = -deck.topHeight.value / 2;
      const px = scale * (vx * Math.cos(rad) - vy * Math.sin(rad)) - vx;
      const py = scale * (vx * Math.sin(rad) + vy * Math.cos(rad)) - vy;
      return { transform: [{ translateX: x + px }, { translateY: deck.outY.value + py }, { rotate: `${turn}deg` }, { scale }] };
    }
    if (m === 2) {
      const x = deck.inX.value;
      return { transform: [{ translateX: x }, { translateY: 0 }, { rotate: `${Math.max(-POP_STACK.backTiltMax, Math.min(0, x / POP_STACK.backTiltPer))}deg` }, { scale: 1 }] };
    }
    if (m === 1) {
      const slot = Math.min(Math.max(deck.held.value - deck.pos.value, 0), depth);
      return { transform: [{ translateX: dx * slot + deck.dragX.value }, { translateY: dy * slot }, { rotate: `${deck.tilt.value}deg` }, { scale: 1 }] };
    }
    if (m === 3) {
      const x = deck.flights[nowStackQueueAt(r, deck.ringOrigin.value, Math.max(1, n)) % FLY_SLOTS].x.value;
      return { transform: [{ translateX: x }, { translateY: 0 }, { rotate: `${Math.max(-POP_STACK.tiltOut, Math.min(0, x / POP_STACK.tiltPer))}deg` }, { scale: 1 }] };
    }
    const d = nowStackPlace(r, deck.pos.value, n);
    if (n >= 2 && d > n - 1) {
      // The card before, off the left edge: it flies through as the stack moves past it (a drag along the bar, a long tap).
      const x = (d - n) * (deck.width.value + POP_STACK.flyPast);
      return { transform: [{ translateX: x }, { translateY: 0 }, { rotate: `${Math.max(-POP_STACK.tiltOut, Math.min(0, x / POP_STACK.tiltPer))}deg` }, { scale: 1 }] };
    }
    const slot = Math.min(Math.max(d, 0), depth);
    return { transform: [{ translateX: dx * slot }, { translateY: dy * slot }, { rotate: '0deg' }, { scale: 1 }] };
  });

  // The card's height: its own on top, in the air or coming back; cut to the stack's own height while
  // it comes up from under the top card (its edge shows), which is its own once it is on top.
  const boxStyle = useAnimatedStyle(() => {
    const n = deck.ringN.value;
    const own = gone.value ? deck.leaveH.value : n >= 1 ? deck.heights.value[nowStackQueueAt(at.value, deck.ringOrigin.value, n)] ?? 0 : 0;
    let h = own;
    if (cardMode(deck, at, gone) === 4) {
      const d = nowStackPlace(at.value, deck.pos.value, n);
      // In whole steps too, like the deck (round 14).
      if (d > 0 && d <= 1) h = nowStackHeight(sizeRank(deck), deck.ringOrigin.value, deck.heights.value, deck.outRank.value, deck.leaveH.value);
    }
    return { height: h > 0 ? h : own > 0 ? own : UNMEASURED_H };
  });
  // The card's draw order, on the card's outermost view. On Android (RN 0.86 Fabric) a native
  // view's zIndex does nothing: ReactViewGroup.updateDrawingOrder is a no-op and Fabric sorts
  // children by zIndex only when the shadow tree commits. Reanimated sends an update whose props are
  // all on its fast list (zIndex, opacity, transform, colours) straight to the native view, so a
  // zIndex alone never reorders (Pixel rounds 6 to 8). transformOrigin is not on that list and
  // changes with every zIndex, so the update goes through a shadow-tree commit on the UI thread and
  // Fabric reorders the cards, with no JS. This view has no transform, so its origin draws nothing.
  // (Round 9: shadowOpacity did not work. Reanimated drops it on Android before it leaves JS.)
  // Whether the card shows sits on the same view (one view less a card).
  const layerStyle = useAnimatedStyle(() => {
    const m = cardMode(deck, at, gone);
    const n = deck.ringN.value;
    const d = nowStackPlace(at.value, deck.pos.value, n);
    let seen = 1;
    if (m === 5) seen = 0;
    else if (m === 4 && d > 1 && !(n >= 2 && d > n - 1)) seen = 0;
    // React's own props hold the style's first answer, worked out on the JS thread at mount. It is the
    // same for every card, so until the UI thread's zIndex arrives React's sibling order decides: queue
    // order, back to front, which puts the queue's first card on top.
    const layer = onUiThread() ? cardLayer(deck, at, gone) : REST_LAYER;
    return REORDER_VIA_COMMIT ? { zIndex: layer, opacity: seen, transformOrigin: ['50%', '50%', layer] } : { zIndex: layer, opacity: seen };
  });

  // The card's own shadow. At rest it is the see-through drop every sticker
  // has (a lone card), or it hides under the card (a stack stands where it
  // would be). A filled one takes over once the card lifts off the page.
  const dropStyle = useAnimatedStyle(() => {
    const m = cardMode(deck, at, gone);
    const n = deck.ringN.value;
    let reach = lone.value;
    if (m === 0) reach = deck.shadow.value;
    else if (m === 2) reach = Math.min(1, Math.max(0, -deck.inX.value / 60));
    else if (m === 3) reach = 0;
    else if (m === 4) {
      const d = nowStackPlace(at.value, deck.pos.value, n);
      if (n >= 2 && d > n - 1) reach = Math.min(1, Math.max(0, ((n - d) * (deck.width.value + POP_STACK.flyPast)) / 60));
    }
    const under = Math.min(reach, 1);
    return { opacity: reach > 0.02 && reach <= 1 ? 1 : 0, transform: [{ translateX: (under - 1) * dx }, { translateY: (under - 1) * dy }] };
  });
  const liftStyle = useAnimatedStyle(() => {
    const reach = gone.value ? deck.shadow.value : 0;
    return { opacity: reach > 1 ? 1 : 0, transform: [{ translateX: reach * dx }, { translateY: reach * dy }] };
  });

  // A card under the top one shows only its edge, and it is cut to the top
  // card's height, which can run through its slide. So a plain sticker in
  // the card's colour lies over it until the card above comes away: under
  // the finger, flicked, leaving or flying through.
  const veilStyle = useAnimatedStyle(() => {
    const n = deck.ringN.value;
    if (gone.value || n < 2) return { opacity: 0 };
    const r = at.value;
    const m = cardMode(deck, at, gone);
    const d = nowStackPlace(r, deck.pos.value, n);
    const above = deck.flights[nowStackQueueAt(r - 1, deck.ringOrigin.value, n) % FLY_SLOTS];
    const aboveGoes =
      (nowStackSameCard(deck.held.value, r - 1, n) && deck.dragX.value < 0) ||
      (above.on.value === 1 && nowStackSameCard(above.rank.value, r - 1, n)) ||
      deck.outRank.value === r - 1;
    return { opacity: m === 4 && d >= 0.999 && d <= 1.001 && !aboveGoes ? 1 : 0 };
  });

  // What is stamped on the card moves with it when the hit knocks it down.
  const stampStyle = useAnimatedStyle(() => ({ transform: [{ translateX: dx * sink.value }, { translateY: dy * sink.value }] }), [dx, dy, sink]);
  const [stampBox, setStampBox] = React.useState<{ w: number; h: number } | null>(null);
  const onStampLayout = React.useCallback((e: LayoutChangeEvent) => setStampBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height }), []);
  // The stamp's moving view is made once too: the hit's own redraws (dust, the stamp's size) would put it back.
  const stampView = React.useMemo(
    () => (
      <Animated.View pointerEvents="none" style={[STAMP_AT, stampStyle]} onLayout={onStampLayout}>
        <Slot name="stampInk" />
      </Animated.View>
    ),
    [stampStyle, onStampLayout]
  );
  const onContentHeight = React.useCallback((height: number, y = 0) => onContent(item.id, height, y), [onContent, item.id]);

  // The shadow and the veil draw on their moving views themselves (Home's view budget). Their look changes
  // only with the theme or the card's colour, the only times those views are made again.
  const veilInk = night ? VAPOR.ink : POP_INK;
  const dropLook = React.useMemo(() => ({ boxShadow: `${dx}px ${dy}px 0px 0px ${shade}` }), [dx, dy, shade]);
  const veilLook = React.useMemo(() => ({ borderWidth: SKETCH_LINE, borderColor: veilInk, backgroundColor: fill }), [veilInk, fill]);
  // The animated views, made once (frozen-slots.tsx): React never draws them again, so a redraw of the
  // stack (it landed, the queue changed) cannot put a card back where it first stood.
  const tree = React.useMemo(
    () => (
      <Animated.View style={[FILL, layerStyle]} pointerEvents="box-none">
        <Animated.View style={[BOX, boxStyle]} pointerEvents="box-none">
          <Animated.View style={[FILL, cardStyle]} pointerEvents="box-none">
            {/* Both shadow views are always there (the lift draws only on the card that peels off), so a card keeps its views. */}
            <Animated.View pointerEvents="none" style={[FILL, POP_CORNERS, dropLook, dropStyle]} />
            <Animated.View pointerEvents="none" style={[FILL, liftStyle]}>
              <Slot name="lift" />
            </Animated.View>
            <Slot name="face" />
            <Animated.View pointerEvents="none" style={[FILL, POP_CORNERS, veilLook, veilStyle]} />
            <Slot name="stamp" />
          </Animated.View>
        </Animated.View>
      </Animated.View>
    ),
    [layerStyle, boxStyle, cardStyle, dropStyle, liftStyle, veilStyle, dropLook, veilLook]
  );

  const slots = {
    // Only the card that peels off ever lifts (Home's view budget).
    lift: leaving ? <View pointerEvents="none" style={[FILL, POP_CORNERS, { backgroundColor: shade }]} /> : null,
    face: (
      <View
        style={FILL}
        pointerEvents="box-none"
        accessibilityElementsHidden={!top && !leaving}
        importantForAccessibility={top || leaving ? 'auto' : 'no-hide-descendants'}
        testID={top ? 'now-card-top' : leaving ? 'now-card-leaving' : undefined}
      >
        <NowCardFrame
          sectionId={item.sectionId}
          Icon={item.Icon}
          eyebrow={item.eyebrow}
          eyebrowTone={item.eyebrowTone}
          title={item.title}
          meta={item.meta}
          progress={item.progress}
          body={item.body}
          footer={item.footer}
          expanded={expanded}
          onToggleExpanded={onToggleExpanded}
          onOpen={top ? item.onOpen : undefined}
          // Only the top card's slide finishes anything; the others keep their track.
          onComplete={onComplete ?? (item.onComplete ? NOTHING : undefined)}
          headGesture={leaving ? undefined : pan}
          strip={strip}
          fill={cardFill}
          deck={{
            press,
            travel: off,
            // Every card fills its box, which the stack sizes.
            fill: true,
            live: !leaving,
            onContentHeight,
          }}
        />
      </View>
    ),
    stamp: stamp ? stampView : null,
    stampInk: stamp ? (
      <>
        <DoneStamp big delayMs={POP_CARD_STAMP.delayMs} onHit={stamp} />
        {stampBox && dust > 0 && <InkDust key={dust} width={stampBox.w} height={stampBox.h} colour={night ? VAPOR.pink : POP_INK} shape={POP_CARD_STAMP.dust} />}
      </>
    ) : null,
  };
  return <FrozenSlots value={slots}>{tree}</FrozenSlots>;
}

const NOTHING = () => {};
/** Where Done lands on the card: over the right of its title. */
const STAMP_AT = { position: 'absolute', right: 20, top: 38 } as const;
