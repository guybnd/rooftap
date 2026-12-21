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
// How it is drawn: the top card and the one under it are real cards. The
// rest of the stack is edge pieces, plain stickers in each card's colour.
// Every card and piece has a rank that counts along the queue and stays the
// same while it is on screen. One shared value, `pos`, says which rank is on
// top, and a card sits `rank - pos` steps down the stack. So React can
// render again at any point of a move (the queue changed, the move ended)
// and nothing jumps: only `pos` moves things.
//
// The numbers are core POP_STACK and POP_CARD_STAMP. Web twin:
// apps/web/src/components/ui/now-card.tsx.
import * as React from 'react';
import { View, type LayoutChangeEvent, type ViewStyle } from 'react-native';
import { Gesture } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  runOnJS,
  runOnUI,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { POP_CARD_STAMP, POP_INK, POP_STACK, VAPOR, nowQueueIndex, nowStackRankIds, nowStackSteps, popTile, sectionHue, springPhysics } from '@homeup/core';
import { popPressThud, usePopPress, type PopPress } from '../primitives/pop-press';
import { useStillMotion, useThemeMaterial } from '../theme/theme-provider';
import { POP_CORNERS, SKETCH_LINE, usePopPage } from '../theme/sketch';
import { ArriveView } from './arrive';
import { DoneStamp } from './done-stamp';
import { InkDust } from './ink-dust';
import { NowCardDeck } from './now-card-deck';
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
// The card that comes back on top is drawn before the others, so it is never
// the one a touch or a test finds first, and stands over them by zIndex.
const OVER = { position: 'absolute', left: 0, top: 0, right: 0, zIndex: 2 } as const;
const UNDER = { ...FILL, zIndex: 0 } as const;
const SEEN = { opacity: 1 } as const;
const UNSEEN = { opacity: 0 } as const;
/** The longest a pull back from outside waits for the card before to draw and be measured. */
const DRAW_WAIT_MS = 120;
/** The top card stands over the one under it, whichever of the three it is drawn as. */
const TOP = { zIndex: 1 } as const;
/** The three cards, and what each is as the stack steps: see where they are drawn. */
const RING = [0, 1, 2] as const;
const ROLES = ['top', 'next', 'in'] as const;
/** No card is leaving. */
const NO_RANK = -1e9;
/** The flicked card is past the edge by now, so the stack can take the next touch. */
const FLICK_COMMIT_MS = 260;
/** The card that comes back has landed. */
const BACK_COMMIT_MS = 300;
const LIFT_EASE = Easing.bezier(0.16, 1, 0.3, 1);
const FLY_EASE = Easing.bezier(0.4, 0, 1, 1);
const CLOSE_EASE = Easing.bezier(0.45, 0, 0.55, 1);

/** What moves the stack: one set of shared values for all its cards. */
interface Deck {
  /** The rank on top. Whole at rest, between two while the stack steps. */
  pos: SharedValue<number>;
  /** The top card under the finger. */
  dragX: SharedValue<number>;
  tilt: SharedValue<number>;
  /** The rank of the card that is leaving (flicked away, or stamped and peeling off), and where it is. */
  outRank: SharedValue<number>;
  outX: SharedValue<number>;
  outY: SharedValue<number>;
  outTilt: SharedValue<number>;
  outScale: SharedValue<number>;
  /** 1 while it turns about its bottom left corner (a peel), 0 about its middle (a flick). */
  outPeel: SharedValue<number>;
  /** How far the leaving card's shadow reaches: 0 under the card, 1 at rest, more as it lifts. */
  shadow: SharedValue<number>;
  /** The card that comes back on top, as it comes in from the left. */
  inX: SharedValue<number>;
  /** 1 while that card is in play, 0 while it waits mounted and out of sight. */
  inPlay: SharedValue<number>;
  /** The card's width and the top card's height, for the peel's turn. */
  width: SharedValue<number>;
  topHeight: SharedValue<number>;
}

function useDeck(): Deck {
  const pos = useSharedValue(0);
  const dragX = useSharedValue(0);
  const tilt = useSharedValue(0);
  const outRank = useSharedValue(NO_RANK);
  const outX = useSharedValue(0);
  const outY = useSharedValue(0);
  const outTilt = useSharedValue(0);
  const outScale = useSharedValue(1);
  const outPeel = useSharedValue(0);
  const shadow = useSharedValue(0);
  const inX = useSharedValue(0);
  const inPlay = useSharedValue(0);
  const width = useSharedValue(0);
  const topHeight = useSharedValue(0);
  return React.useMemo(
    () => ({ pos, dragX, tilt, outRank, outX, outY, outTilt, outScale, outPeel, shadow, inX, inPlay, width, topHeight }),
    [pos, dragX, tilt, outRank, outX, outY, outTilt, outScale, outPeel, shadow, inX, inPlay, width, topHeight]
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
  const topPress = usePopPress();

  // Which item the person flicked to (null follows the head) and where it
  // was, so the stack holds its place when that item leaves the queue.
  const [anchor, setAnchor] = React.useState<{ id: string | null; index: number }>({ id: null, index: 0 });
  // The rank of the card on top. It only counts: a flick adds one, a pull back takes one.
  const [step, setStep] = React.useState(0);
  // The finished card, kept while it is stamped and peels off (the item itself has left the queue by then).
  const [leaving, setLeaving] = React.useState<{ item: NowCardPagerItem; at: number; count: number; stamped: boolean } | null>(null);
  // The card before this one waits off the left edge for a pull back. It stays
  // mounted while the stack rests, because mounting a whole card costs a frame
  // or two on a phone: mounted on the pull, it landed with no fly-in at all.
  // `copyOn` is only whether it is in play, so a step waits for it to finish.
  const [copyOn, setCopyOn] = React.useState(false);
  // The card before only draws its words once a finger lands on the stack
  // (HOUP-999): at rest it is an empty slot, so a settled page mounts two
  // cards, not three. The first touch draws it while the finger is still
  // short of the 12 px a pull needs, so it is ready before it shows.
  const [primed, setPrimed] = React.useState(false);
  const prime = React.useCallback(() => setPrimed(true), []);
  /** When a pull back from outside started to wait for the card before to draw (0: none waits). */
  const drawWait = React.useRef(0);
  const [, nudge] = React.useState(0);
  // A card is in flight: the stack takes no new touch.
  const [busy, setBusy] = React.useState(false);
  const [expandedId, setExpandedId] = React.useState<string | null>(null);
  const [width, setWidth] = React.useState(0);
  // Each card's content height, and the top card's whole height. Their
  // difference is what a card's box adds (padding and outline), so the height
  // of a card that is not laid out at its own height is known too.
  const [content, setContent] = React.useState<Record<string, number>>({});
  const [topBox, setTopBox] = React.useState<{ id: string; height: number } | null>(null);
  const [dust, setDust] = React.useState(0);

  const base = leaving ? items.filter((item) => item.id !== leaving.item.id) : items;
  const n = base.length;
  const ids = base.map((item) => item.id);
  const index = leaving ? (n ? leaving.at % n : 0) : nowQueueIndex(ids, anchor.id, anchor.index);
  const at = (k: number): NowCardPagerItem => base[(((index + k) % n) + n) % n];
  const total = n + (leaving ? 1 : 0);
  const depth = Math.max(0, Math.min(POP_STACK.depth, total - 1));
  const lead = leaving ? 1 : 0;
  const topItem = leaving ? leaving.item : n ? at(0) : null;
  const nextItem = leaving ? (n ? at(0) : null) : n > 1 ? at(1) : null;
  const prevItem = !leaving && n > 1 ? at(-1) : null;

  const chrome = topBox && content[topBox.id] ? topBox.height - content[topBox.id] : 0;
  const heightOf = (item: NowCardPagerItem | null): number => (item && content[item.id] && chrome > 0 ? content[item.id] + chrome : 0);
  const topH = topItem && topBox?.id === topItem.id ? topBox.height : heightOf(topItem);
  const nextH = heightOf(nextItem) || topH;
  const prevH = heightOf(prevItem) || topH;

  // The stack's own height while it steps: from the top card's to the height
  // of the card that takes its place, as `pos` goes from one rank to the next.
  // At rest the top card lays the stack out itself.
  const hOn = useSharedValue(0);
  const hFrom = useSharedValue(0);
  const hTo = useSharedValue(0);
  const pFrom = useSharedValue(0);
  const pTo = useSharedValue(1);
  /** 1 once the big card's place has closed: the last card has left. */
  const close = useSharedValue(0);
  // Whether the card before is in play. The 'in' card reads it for its own
  // opacity, so it waits mounted and out of sight until a pull back.
  const inOn = deck.inPlay;
  // The edges stand a step further down and right for each one, so the stack
  // takes those steps as room of its own. Without it the last edge hangs into
  // the gap under the card and nearly touches the row below.
  const roomFor = depth * off.dy;
  const room = useSharedValue(roomFor);
  React.useEffect(() => {
    room.value = still ? roomFor : withSpring(roomFor, STEP);
  }, [room, roomFor, still]);

  // Latest values for the callbacks that timers and worklets call later.
  const now = React.useRef({ step, index, n, ids, base, leaving, total, width, topH, nextH, prevH });
  now.current = { step, index, n, ids, base, leaving, total, width, topH, nextH, prevH };
  // The rank `pos` is already heading for, so a render does not start a second spring.
  const aimed = React.useRef(0);
  const run = React.useRef<{ timers: ReturnType<typeof setTimeout>[]; owed: NowCardPagerItem | null }>({ timers: [], owed: null });
  const later = (fn: () => void, ms: number) => {
    run.current.timers.push(setTimeout(fn, still ? 0 : ms));
  };

  // After a step: clear what the move left behind, and let the new top card
  // lay the stack out again. A step that no gesture made (a tap on the
  // strip) is sprung here.
  // An effect of the stack runs right after its cards' own, in one go, so
  // what a card is and what the move left behind change in the same frame.
  React.useEffect(() => {
    deck.outRank.value = NO_RANK;
    deck.dragX.value = 0;
    deck.tilt.value = 0;
    // The card that waits off the left edge is a different one after a step.
    deck.inPlay.value = 0;
    deck.inX.value = -(now.current.width + POP_STACK.backWait);
    hOn.value = 0;
    if (aimed.current !== step) {
      aimed.current = step;
      deck.pos.value = withSpring(step, STEP);
    }
    // Runs once per step.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  React.useEffect(() => {
    deck.width.value = width;
  }, [deck, width]);
  React.useEffect(() => {
    deck.topHeight.value = topH;
  }, [deck, topH]);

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

  const anchorAt = (to: number, list: string[]) => ({ id: to === 0 ? null : (list[to] ?? null), index: to });

  const dropPrev = () => {
    setCopyOn(false);
    inOn.value = 0;
  };
  /** The move is over: the stack is one card on (1) or back (-1). */
  const settle = (dir: 1 | -1) => {
    const { step: was, index: from, n: count, ids: list } = now.current;
    if (count < 1) return;
    const to = (((from + dir) % count) + count) % count;
    aimed.current = was + dir;
    setStep(was + dir);
    setAnchor(anchorAt(to, list));
    setExpandedId(null);
    setBusy(false);
    setCopyOn(false);
  };
  const flickedAway = () => {
    setBusy(true);
    later(() => settle(1), FLICK_COMMIT_MS);
  };
  const pulledBack = () => {
    setBusy(true);
    later(() => {
      // The card that flew in is the top card from here on, and the stack takes the landing.
      settle(-1);
      runOnUI(popPressThud)(topPress.sink, POP_STACK.landThud);
    }, BACK_COMMIT_MS);
  };
  const bringPrev = () => {
    if (now.current.n > 1) setCopyOn(true);
  };
  // ── A tap on the strip ─────────────────────────────────────────────────
  // The stack goes to that card the short way round (along the line for
  // Home's today bar): cards are flicked to the back one after another, or
  // the cards before come back on top.
  /** Steps still to make: flicks when above zero, pulls back when below. */
  const queued = React.useRef(0);
  const flickNow = () => {
    const { step: rank, n: count, width: wide, topH: from, nextH: to } = now.current;
    if (count < 2) {
      queued.current = 0;
      return;
    }
    runOnUI(() => {
      'worklet';
      if (from > 0) {
        hFrom.value = from;
        hTo.value = to;
        pFrom.value = rank;
        pTo.value = rank + 1;
        hOn.value = 1;
      }
      deck.outPeel.value = 0;
      deck.outX.value = 0;
      deck.outY.value = 0;
      deck.outScale.value = 1;
      deck.shadow.value = 0;
      deck.outRank.value = rank;
      deck.dragX.value = 0;
      deck.tilt.value = 0;
      // The card that leaves is the one that waits off the left edge next: that place is out of sight.
      deck.inX.value = -(wide + POP_STACK.backWait);
      deck.outX.value = withSpring(-(wide + POP_STACK.flyPast), { ...FLY, velocity: -POP_STACK.tapFlick });
      deck.pos.value = withSpring(rank + 1, STEP);
    })();
    flickedAway();
  };
  const backNow = () => {
    const { step: rank, n: count, width: wide, topH: high, prevH: to } = now.current;
    if (count < 2) {
      queued.current = 0;
      return;
    }
    setBusy(true);
    setCopyOn(true);
    // The card before is already mounted, so it can start from here at once.
    runOnUI(() => {
      'worklet';
      inOn.value = 1;
      deck.inX.value = -(wide + POP_STACK.backWait);
      if (high > 0) {
        hFrom.value = high;
        hTo.value = to;
        pFrom.value = rank;
        pTo.value = rank - 1;
        hOn.value = 1;
      }
      deck.inX.value = withSpring(0, LAND);
      deck.pos.value = withSpring(rank - 1, STEP);
    })();
    pulledBack();
  };
  const stepOn = () => {
    const todo = queued.current;
    if (todo > 0) {
      queued.current = todo - 1;
      flickNow();
    } else if (todo < 0) {
      queued.current = todo + 1;
      backNow();
    }
  };
  // `line`: along Home's today bar, so the mark never runs back through the wrap (HOUP-913).
  // True when the stack takes the move (it refuses one while a card is in flight).
  const goTo = (to: number, way: 'round' | 'line' = 'round'): boolean => {
    if (busy || leaving || copyOn || queued.current !== 0) return false;
    const steps = nowStackSteps(index, to, n, way);
    if (steps === 0) return false;
    queued.current = steps;
    setExpandedId(null);
    // A move from outside (Home's today bar, the row under the card) draws
    // the card before for good, so a flown card keeps its words in that slot.
    // A pull back waits for it: the step starts from the effect below once
    // the card has laid out and been measured, so it flies in drawn and the
    // stack takes its height.
    if (!primed) {
      setPrimed(true);
      if (steps < 0) {
        drawWait.current = Date.now();
        return true;
      }
    }
    stepOn();
    return true;
  };
  // Home's today bar and the row under the card steer the stack (HOUP-884).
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
        const { index: from, n: count, ids: list } = now.current;
        const to = (from + 1) % count;
        return count > 1 && goToRef.current(to) ? list[to] : null;
      },
      back: () => {
        const { index: from, n: count, ids: list } = now.current;
        const to = (from - 1 + count) % count;
        return count > 1 && goToRef.current(to) ? list[to] : null;
      },
    }),
    []
  );
  // Home's today bar reads where the stack is from here (HOUP-932): its mark rides `pos`, so it moves
  // with the cards frame by frame, also under a finger. Published as the step changes, in the same commit.
  const rankKey = nowStackRankIds(ids, index, leaving?.item.id ?? null).join('\n');
  React.useLayoutEffect(() => {
    if (!link) return;
    link.set({ pos: deck.pos, rank0: step - 1, ids: rankKey ? rankKey.split('\n').map((id) => id || null) : [] });
  }, [link, deck.pos, step, rankKey]);
  React.useEffect(() => (link ? () => link.set(null) : undefined), [link]);
  const topId = leaving ? null : n ? at(0).id : null;
  React.useEffect(() => {
    onTop?.(topId, index, n);
  }, [onTop, topId, index, n]);
  // The next step of a tap starts once the last one is over.
  React.useEffect(() => {
    if (busy || leaving || copyOn || queued.current === 0) return;
    if (drawWait.current) {
      // Wait for the card's measure, but never past DRAW_WAIT_MS (a card that never lays out still comes back).
      if (!heightOf(prevItem) && Date.now() - drawWait.current < DRAW_WAIT_MS) {
        const t = setTimeout(() => nudge((k) => k + 1), Math.max(0, DRAW_WAIT_MS - (Date.now() - drawWait.current)));
        return () => clearTimeout(t);
      }
      drawWait.current = 0;
    }
    stepOn();
  });

  // ── Finishing ──────────────────────────────────────────────────────────
  const celebrate = (item: NowCardPagerItem) => {
    // A move asked from outside may still wait for its card: it goes first.
    if (leaving || busy || queued.current !== 0) return;
    run.current.owed = item;
    setBusy(true);
    setExpandedId(null);
    setLeaving({ item, at: index, count: total, stamped: true });
  };
  /** The stamp hits: the card is knocked, ink flies, and the item is finished (so the count rolls now). */
  const hit = () => {
    const owed = run.current.owed;
    run.current.owed = null;
    runOnUI(popPressThud)(topPress.sink, 1);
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
    const { step: rank, n: left, topH: from, nextH: to, width: wide, total: cards } = now.current;
    const { liftMs, flyMs, liftTiltDeg, liftScale, liftRise, liftShadow, flyPast, flyRise, flyTiltDeg, stepAfterMs, closeMs } = POP_CARD_STAMP;
    const far = wide + flyPast;
    const stacked = cards > 1;
    aimed.current = rank + 1;
    runOnUI(() => {
      'worklet';
      deck.inX.value = -(wide + POP_STACK.backWait);
      deck.outPeel.value = 1;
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
      if (from > 0) {
        hFrom.value = from;
        hTo.value = left > 0 ? to : from;
        pFrom.value = rank;
        pTo.value = rank + 1;
        hOn.value = 1;
      }
      if (left > 0) deck.pos.value = withDelay(waitMs + stepAfterMs, withSpring(rank + 1, STEP));
      else close.value = withDelay(waitMs + liftMs + flyMs, withTiming(1, { duration: closeMs, easing: CLOSE_EASE }));
    })();
    later(
      () => {
        const { n: count, leaving: gone, ids: list } = now.current;
        if (!gone) return;
        const to = count ? gone.at % count : 0;
        setLeaving(null);
        setBusy(false);
        if (count > 0) {
          setStep(rank + 1);
          setAnchor(anchorAt(to, list));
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
      close.value = 0;
      hOn.value = 0;
      deck.outRank.value = NO_RANK;
    }
    hadCards.current = n > 0 || !!leaving;
    // The shared values are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n, leaving]);

  // ── The flick ──────────────────────────────────────────────────────────
  // Claimed on the top card's head only (never the slide track): a clearly
  // sideways drag. A vertical one fails it and stays the screen's scroll.
  const pan = Gesture.Pan()
    .enabled(!busy && !leaving && queued.current === 0 && width > 0 && total > 0)
    .activeOffsetX([-12, 12])
    .failOffsetY([-12, 12])
    .onUpdate((event) => {
      'worklet';
      const dx = event.translationX;
      if (n < 2) {
        deck.dragX.value = dx * POP_STACK.loneGive;
        deck.tilt.value = dx / POP_STACK.loneTiltPer;
        return;
      }
      if (topH > 0) {
        hFrom.value = topH;
        pFrom.value = step;
        hOn.value = 1;
      }
      if (dx <= 0) {
        // Toward the next card: the top one follows the finger and leans, the stack starts to step up.
        deck.inX.value = -(width + POP_STACK.backWait);
        deck.dragX.value = dx;
        deck.tilt.value = Math.max(-POP_STACK.tiltMax, dx / POP_STACK.tiltPer);
        hTo.value = nextH;
        pTo.value = step + 1;
        deck.pos.value = step + Math.min(1, -dx / POP_STACK.dragSpan) * POP_STACK.dragShare;
      } else {
        // The other way: the card before comes in from the left, over the stack.
        if (!inOn.value) {
          inOn.value = 1;
          runOnJS(bringPrev)();
        }
        deck.inX.value = Math.min(0, -(width + POP_STACK.backLead) + dx * POP_STACK.backGain);
        deck.dragX.value = dx * POP_STACK.backGive;
        deck.tilt.value = 0;
        hTo.value = prevH;
        pTo.value = step - 1;
        deck.pos.value = step - Math.min(1, dx / POP_STACK.backSpan) * POP_STACK.backShare;
      }
    })
    .onEnd((event) => {
      'worklet';
      const dx = event.translationX;
      const v = event.velocityX;
      if (n < 2) {
        deck.dragX.value = withSpring(0, STEP);
        deck.tilt.value = withSpring(0, STEP);
        return;
      }
      const next = dx < -POP_STACK.nextAt || (v < -POP_STACK.nextFlick && dx < 0);
      const prev = !next && (dx > POP_STACK.backAt || (v > POP_STACK.backFlick && dx > 0));
      if (next) {
        // Flicked away: it flies off, the stack steps up, and it is at the back when React catches up.
        deck.outPeel.value = 0;
        deck.outX.value = deck.dragX.value;
        deck.outY.value = 0;
        deck.outScale.value = 1;
        deck.shadow.value = 0;
        deck.outRank.value = step;
        // The card after it must not take the drag over when it becomes the top one.
        deck.dragX.value = 0;
        deck.tilt.value = 0;
        deck.inX.value = -(width + POP_STACK.backWait);
        deck.outX.value = withSpring(-(width + POP_STACK.flyPast), { ...FLY, velocity: v });
        deck.pos.value = withSpring(step + 1, STEP);
        runOnJS(flickedAway)();
        return;
      }
      if (prev && inOn.value) {
        // Pulled back: the card before lands on top, the stack steps down.
        deck.inX.value = withSpring(0, { ...LAND, velocity: v });
        deck.dragX.value = withSpring(0, STEP);
        deck.pos.value = withSpring(step - 1, STEP);
        runOnJS(pulledBack)();
        return;
      }
      // Let go short of either: everything goes back.
      deck.dragX.value = withSpring(0, STEP);
      deck.tilt.value = withSpring(0, STEP);
      deck.pos.value = withSpring(step, STEP, (finished) => {
        'worklet';
        if (finished) hOn.value = 0;
      });
      if (inOn.value) {
        deck.inX.value = withTiming(-(width + POP_STACK.backWait), { duration: 200, easing: FLY_EASE }, (finished) => {
          'worklet';
          if (finished) runOnJS(dropPrev)();
        });
      }
    });

  const deckStyle = useAnimatedStyle(() => {
    if (!hOn.value) return { height: 'auto' as const, marginBottom: room.value };
    const span = pTo.value - pFrom.value;
    const t = span === 0 ? 0 : Math.min(1, Math.max(0, (deck.pos.value - pFrom.value) / span));
    const h = hFrom.value + (hTo.value - hFrom.value) * t;
    return { height: h * (1 - close.value), marginBottom: room.value * (1 - close.value) - gap * close.value };
  });

  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);
  const onContent = React.useCallback((id: string, height: number) => {
    setContent((prev) => (prev[id] === height ? prev : { ...prev, [id]: height }));
  }, []);
  const onTopBox = React.useCallback((id: string, height: number) => {
    setTopBox((prev) => (prev && prev.id === id && prev.height === height ? prev : { id, height }));
  }, []);

  if (!topItem) return null;

  const stacked = total > 1;
  const openId = !leaving && expandedId !== null && expandedId === topItem.id ? expandedId : null;
  // Edge pieces, the far one first so a nearer one paints over it. One more
  // than shows, so the piece that a step uncovers is already there.
  // Always the same number of edges, from the back forward. The ones the
  // queue is too short for are simply not shown: an edge that unmounts while
  // the stack is moving takes a running worklet's view away with it.
  const most = POP_STACK.depth + 1;
  const edges: { rank: number; item: NowCardPagerItem | null }[] = [];
  for (let k = most; k >= 1; k--) edges.push({ rank: step + k, item: stacked && n > 0 && k <= depth + 1 ? at(k - lead) : null });
  // Each card says where it is in the queue. A card that is leaving keeps the
  // place it had, and the card under it already shows the queue without it.
  // Under the today bar (a fixed fill) the bar says where the card is, so the card has no strip of its own.
  const stripFor = (place: number, count: number) => (count > 1 && !cardFill ? { index: place, count, onPick: (to: number) => void goTo(to) } : undefined);
  const live = !busy && !leaving;

  return (
    // The stack is one of its page's stickers: it is swept off and lands with them (arrive.tsx).
    <ArriveView className={className} style={style}>
      <Animated.View onLayout={onLayout} style={deckStyle} onTouchStart={primed ? undefined : prime}>
        {/* Every card and edge keeps its key for the life of the stack, and a
            card keeps its item for as long as it can be seen. The three cards
            are a ring: a flick makes the card under the top one the top card,
            the card that flew off the one that waits off the left edge, and
            that one the new card under the top. So a step only changes what
            each card is told to be. Nothing on screen is drawn again, which on
            a phone showed as a blank or wrong card for a moment after a
            flick, and no running worklet loses its view. */}
        {edges.map((edge, slot) => (
          <StackEdge
            key={`edge:${slot}`}
            deck={deck}
            rank={edge.rank}
            depth={depth}
            off={off}
            ink={ink}
            on={!!edge.item}
            fill={cardFill ?? cardColours(edge.item?.sectionId ?? '', night).fill}
          />
        ))}
        {RING.map((slot) => {
          const role = ROLES[(((slot - step) % ROLES.length) + ROLES.length) % ROLES.length];
          const shared = { deck, depth, off, night, onContent, fill: cardFill };
          if (role === 'top') {
            return (
              <StackCard
                key={`card:${slot}`}
                {...shared}
                item={topItem}
                role="top"
                rank={step}
                stacked={stacked}
                live={live}
                press={topPress}
                strip={leaving ? stripFor(leaving.at, leaving.count) : stripFor(index, n)}
                headGesture={width > 0 ? pan : undefined}
                expanded={openId === topItem.id}
                onToggleExpanded={live ? () => setExpandedId((open) => (open === topItem.id ? null : topItem.id)) : undefined}
                onComplete={topItem.onComplete && live ? () => celebrate(topItem) : undefined}
                stamp={leaving?.stamped ? hit : undefined}
                dust={dust}
                onBox={onTopBox}
              />
            );
          }
          if (role === 'next') {
            return <StackCard key={`card:${slot}`} {...shared} item={nextItem} role="next" rank={step + 1} stacked={stacked} live={false} strip={stripFor(leaving ? index : (index + 1) % Math.max(1, n), n)} />;
          }
          return <StackCard key={`card:${slot}`} {...shared} item={prevItem} role="in" inPlay={copyOn} drawn={primed || copyOn} rank={step - 1} stacked={false} live={false} strip={stripFor((((index - 1) % Math.max(1, n)) + n) % Math.max(1, n), n)} />;
        })}
      </Animated.View>
    </ArriveView>
  );
}

/** One card's edge under the stack: a plain sticker in the card's colour. */
function StackEdge({ deck, rank, depth, off, ink, on, fill }: { deck: Deck; rank: number; depth: number; off: { dx: number; dy: number }; ink: string; on: boolean; fill: string }) {
  const dx = off.dx;
  const dy = off.dy;
  const style = useAnimatedStyle(() => {
    const slot = Math.min(Math.max(rank - deck.pos.value, 0), depth);
    return { opacity: on ? 1 : 0, transform: [{ translateX: dx * slot }, { translateY: dy * slot }] };
  }, [rank, depth, dx, dy, on]);
  return <Animated.View pointerEvents="none" style={[FILL, POP_CORNERS, { borderWidth: SKETCH_LINE, borderColor: ink, backgroundColor: fill }, style]} />;
}

interface StackCardProps {
  deck: Deck;
  /** The card that waits off the left edge has been pulled into play. */
  inPlay?: boolean;
  /** Draw the card's words. Only the card that waits off the left edge leaves them out, until a touch. */
  drawn?: boolean;
  /** Null when the queue has no card for this place: the card's view stays, empty and out of sight. */
  item: NowCardPagerItem | null;
  /** 'top' lays the stack out and takes the touches, 'next' fills the stack's box under it, 'in' is the card before as it flies back in. */
  role: 'top' | 'next' | 'in';
  rank: number;
  depth: number;
  off: { dx: number; dy: number };
  night: boolean;
  /** Cards stand under the top one, so it has no drop of its own. */
  stacked: boolean;
  live: boolean;
  press?: PopPress;
  strip?: { index: number; count: number; onPick: (at: number) => void };
  headGesture?: React.ComponentProps<typeof NowCardFrame>['headGesture'];
  expanded?: boolean;
  onToggleExpanded?: () => void;
  onComplete?: () => void;
  /** Done is stamped on the card: called at the hit. */
  stamp?: () => void;
  /** Counts the hits, so the ink flies once per hit. */
  dust?: number;
  onContent: (id: string, height: number) => void;
  onBox?: (id: string, height: number) => void;
  /** Every card in this colour (Home's card under the today bar). */
  fill?: string | null;
}

function StackCard({ deck, item, role, rank, inPlay = false, drawn = true, depth, off, night, stacked, live, press: given, strip, headGesture, expanded, onToggleExpanded, onComplete, stamp, dust = 0, onContent, onBox, fill: cardFill }: StackCardProps) {
  const own = usePopPress();
  const press = given ?? own;
  const colours = cardColours(item?.sectionId ?? '', night);
  const fill = cardFill ?? colours.fill;
  const shade = cardFill ? (night ? VAPOR.ink : POP_INK) : colours.shade;
  const shown = !!item;
  const dx = off.dx;
  const dy = off.dy;
  const rest = stacked ? 0 : 1;
  const sink = press.sink;

  // What React itself knows of an animated view is what its style answered
  // the first time the view was drawn, and on a phone a later draw by React
  // can put the view back to that. For a card that keeps one place for good
  // that first answer is also where it rests, so nothing shows. These cards
  // change places, so a card that began under the top one, or off the left
  // edge, went back to being that while it was the top card: a blank, dead
  // card (phone tests, Dec 7 2026). So:
  //  - the first answer of every card is "where it lies, untouched" (`armed`
  //    is 0 until the card has mounted), which is right for the top card;
  //  - what a card is at rest that the top card is not (under the others,
  //    out of sight) is plain style on the box around it, see `place`;
  //  - the style here only moves the card, and only says `transform`.
  const armed = useSharedValue(0);
  React.useEffect(() => {
    armed.value = 1;
  }, [armed]);
  const cardStyle = useAnimatedStyle(() => {
    if (!armed.value) return { transform: [{ translateX: 0 }, { translateY: 0 }, { rotate: '0deg' }, { scale: 1 }] };
    if (role === 'in') {
      const x = deck.inX.value;
      return { transform: [{ translateX: x }, { translateY: 0 }, { rotate: `${Math.max(-POP_STACK.backTiltMax, Math.min(0, x / POP_STACK.backTiltPer))}deg` }, { scale: 1 }] };
    }
    if (deck.outRank.value === rank) {
      const x = deck.outX.value;
      const scale = deck.outScale.value;
      const peel = deck.outPeel.value;
      const turn = peel ? deck.outTilt.value : Math.max(-POP_STACK.tiltOut, Math.min(0, x / POP_STACK.tiltPer));
      // A peel turns about the bottom left corner: move the middle to where that turn puts it.
      let px = 0;
      let py = 0;
      if (peel) {
        const rad = (turn * Math.PI) / 180;
        const vx = deck.width.value / 2;
        const vy = -deck.topHeight.value / 2;
        px = scale * (vx * Math.cos(rad) - vy * Math.sin(rad)) - vx;
        py = scale * (vx * Math.sin(rad) + vy * Math.cos(rad)) - vy;
      }
      return { transform: [{ translateX: x + px }, { translateY: deck.outY.value + py }, { rotate: `${turn}deg` }, { scale }] };
    }
    const slot = Math.min(Math.max(rank - deck.pos.value, 0), depth);
    if (role === 'top') return { transform: [{ translateX: dx * slot + deck.dragX.value }, { translateY: dy * slot }, { rotate: `${deck.tilt.value}deg` }, { scale: 1 }] };
    return { transform: [{ translateX: dx * slot }, { translateY: dy * slot }, { rotate: '0deg' }, { scale: 1 }] };
  }, [role, rank, depth, dx, dy]);

  // The card's own shadow. At rest it is the see-through drop every sticker
  // has (a lone card), or it hides under the card (a stack stands where it
  // would be). A filled one takes over once the card lifts off the page.
  const dropStyle = useAnimatedStyle(() => {
    let reach = rest;
    if (role === 'in') reach = Math.min(1, Math.max(0, -deck.inX.value / 60));
    else if (deck.outRank.value === rank) reach = deck.shadow.value;
    const under = Math.min(reach, 1);
    return { opacity: reach > 0.02 && reach <= 1 ? 1 : 0, transform: [{ translateX: (under - 1) * dx }, { translateY: (under - 1) * dy }] };
  }, [role, rank, rest, dx, dy]);
  const liftStyle = useAnimatedStyle(() => {
    const reach = role !== 'in' && deck.outRank.value === rank ? deck.shadow.value : 0;
    return { opacity: reach > 1 ? 1 : 0, transform: [{ translateX: reach * dx }, { translateY: reach * dy }] };
  }, [role, rank, dx, dy]);

  // A card under the top one shows only its edge, and it is cut to the top
  // card's height, which can run through its slide. So a plain sticker in
  // the card's colour lies over it until the card above comes away: under
  // the finger, flicked or peeling off. Said by rank alone, which a card
  // keeps for as long as it can be seen, and never shown in its first answer,
  // so a card that React draws again is never veiled while it is on top.
  const veilStyle = useAnimatedStyle(() => {
    if (!armed.value) return { opacity: 0 };
    const under = rank - deck.pos.value >= 0.999 && !(deck.dragX.value < 0) && deck.outRank.value !== rank - 1;
    return { opacity: under ? 1 : 0 };
  }, [rank]);

  // What is stamped on the card moves with it when the hit knocks it down.
  const stampStyle = useAnimatedStyle(() => ({ transform: [{ translateX: dx * sink.value }, { translateY: dy * sink.value }] }), [dx, dy, sink]);
  const [stampBox, setStampBox] = React.useState<{ w: number; h: number } | null>(null);

  // The box around the card: plain style, so it is always what the card is
  // now. The card that waits off the left edge is out of sight until a pull
  // back puts it in play.
  const place: ViewStyle = role === 'next' ? UNDER : role === 'in' ? OVER : TOP;
  const seen = shown && (role !== 'in' || inPlay);
  return (
    <View
      style={[place, seen ? SEEN : UNSEEN]}
      pointerEvents={live ? 'box-none' : 'none'}
      accessibilityElementsHidden={role !== 'top'}
      importantForAccessibility={role === 'top' ? 'auto' : 'no-hide-descendants'}
      testID={role === 'top' ? 'now-card-top' : undefined}
      onLayout={role === 'top' && onBox && item ? (e) => onBox(item.id, Math.round(e.nativeEvent.layout.height)) : undefined}
    >
    <Animated.View style={[role === 'next' ? FILL : undefined, cardStyle]} pointerEvents={live ? 'box-none' : 'none'}>
      {/* Both shadows are always there (a card under the top one shows neither), so a card that changes place keeps its views. */}
      <Animated.View pointerEvents="none" style={[FILL, POP_CORNERS, { boxShadow: `${dx}px ${dy}px 0px 0px ${shade}` }, dropStyle]} />
      <Animated.View pointerEvents="none" style={[FILL, POP_CORNERS, { backgroundColor: shade }, liftStyle]} />
      {/* The slot's view stays for the life of the stack, so a worklet never
          loses it. What it shows is keyed by the item, so a card that takes
          this place starts clean: it draws its own fill and words in one go,
          and it never inherits the last card's finished slide. */}
      {item && drawn && <NowCardFrame
        key={item.id}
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
        onOpen={live ? item.onOpen : undefined}
        // A card that waits under the top one, or that is leaving, keeps its
        // track: only the top card's slide finishes anything.
        onComplete={onComplete ?? (item.onComplete ? NOTHING : undefined)}
        headGesture={headGesture}
        strip={strip}
        fill={cardFill}
        deck={{
          press,
          travel: off,
          fill: role === 'next',
          live,
          onContentHeight: (height) => onContent(item.id, height),
        }}
      />}
      {/* Only a card under the top one is ever veiled, so the veil is not there at all on any other card:
          a redraw by React could hand the veil an old "under" answer and cover the top card's words with a
          blank card (phone, Dec 11 2026). Mounted fresh, it starts from what it is now. */}
      {role === 'next' && <Animated.View pointerEvents="none" style={[FILL, POP_CORNERS, { borderWidth: SKETCH_LINE, borderColor: night ? VAPOR.ink : POP_INK, backgroundColor: fill }, veilStyle]} />}
      {stamp && item && (
        <Animated.View pointerEvents="none" style={[STAMP_AT, stampStyle]} onLayout={(e) => setStampBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
          <DoneStamp big delayMs={POP_CARD_STAMP.delayMs} onHit={stamp} />
          {stampBox && dust > 0 && <InkDust key={dust} width={stampBox.w} height={stampBox.h} colour={night ? VAPOR.pink : POP_INK} shape={POP_CARD_STAMP.dust} />}
        </Animated.View>
      )}
    </Animated.View>
    </View>
  );
}

const NOTHING = () => {};
/** Where Done lands on the card: over the right of its title. */
const STAMP_AT = { position: 'absolute', right: 20, top: 38 } as const;

