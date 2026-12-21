// Graphite (HOUP-686): Home's Now card as a deck (mock phone.js layDeck,
// advanceNow and wireSwipe). The next two items peek under the top card, each
// a step lower, smaller and darker. Swipe the top card's head sideways and it
// leans with the finger; let go far or fast enough and it flies off, the deck
// steps forward and it comes back in at the back (the queue wraps, as in the
// mock). Finishing the top card (its slide track) flings it up and away; the
// item is finished once it has gone, and the rest step forward as it leaves
// the queue. Each card is the shared NowCardFrame, so open, expand and the
// slide all work as on the other pagers.
//
// Every card keeps its own `step` (0 = top), springing to its new place when
// the queue turns; a card that wraps round to the back starts from the mock's
// entry place (small, low and under a full shade). The numbers are core
// GRAPHITE_DECK. Web twin: apps/web/src/components/ui/now-card.tsx.
import * as React from 'react';
import { View } from 'react-native';
import { Gesture } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedReaction, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { GRAPHITE_COLORS, GRAPHITE_DECK, GRAPHITE_RADIUS, graphiteDeckPlace, nowQueueIndex, springPhysics } from '@homeup/core';
import { useStillMotion } from '../theme/theme-provider';
import { useLatestCallback } from '../lib/use-latest-callback';
import { ArriveView } from './arrive';
import { NOW_CARD_CHROME, NowCardFrame, type NowCardPagerItem, type NowCardPagerProps } from './now-card';

const D = GRAPHITE_DECK;
const STEP = springPhysics(D.spring);
const FLY = springPhysics(D.fly);
const BACK = springPhysics(D.release);
const FINISH = springPhysics(D.finish.spring);
/** The fly or the fling is over by now if its spring never says so (a lost UI-thread callback). */
const NET_MS = 700;
/** A finished item still on top after this long did not take: the card comes back. */
const GIVE_UP_MS = 3000;
const ABS = { position: 'absolute', left: 0, right: 0, top: 0 } as const;
/** A card's box: the deck's one height. The card inside fills it and draws the one face. */
const BOX = { borderRadius: GRAPHITE_RADIUS.card } as const;
/** The card flies off past this (it is off its place): the deck steps then, not when the spring's tail settles. */
const OFF_PX = D.flyPx * 0.8;
/**
 * A finished card's move (the store write, which redraws Home) runs once its fling has all but ended
 * (about 0.42 s on the mock's s(.4,1)): run mid-fling, the redraw's commit held the fling and the deck's
 * step for 0.16 to 0.32 s on the phone. The card is out of the deck's queue from the start either way.
 */
const GONE_AT = 0.99;
/** While a card flies or flings, the deck stands over the folding header (its zIndex is 10), as the mock's card passes over the parts above. */
const OVER_HEAD = 11;
/** How long a fly or a fling keeps the deck over the header. */
const MOVING_MS = 900;
const FILL = { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 } as const;
/** The screen reader's "Up next" control: the strip of back cards under the top one. */
const UP_NEXT = { position: 'absolute', left: 0, right: 0, bottom: 0, height: D.roomPx * 2 } as const;
const SHADE = { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: GRAPHITE_RADIUS.card, backgroundColor: GRAPHITE_COLORS.ground } as const;

export function NowCardDeck({ items, className, style }: NowCardPagerProps) {
  const still = useStillMotion();
  // Finished items that have flung off and wait for the store to drop them (more than one if finished quickly).
  const [leavingIds, setLeavingIds] = React.useState<string[]>([]);
  const live = leavingIds.length ? items.filter((item) => !leavingIds.includes(item.id)) : items;
  const leaving = leavingIds.length ? items.filter((item) => leavingIds.includes(item.id)) : [];
  const ids = live.map((item) => item.id);
  const count = live.length;
  // Which item is on top, and where it was, so the deck holds its place as the queue changes.
  const [anchor, setAnchor] = React.useState<{ id: string | null; index: number }>({ id: null, index: 0 });
  const index = count ? nowQueueIndex(ids, anchor.id, Math.min(anchor.index, count - 1)) : 0;
  const [expandedId, setExpandedId] = React.useState<string | null>(null);
  // Each card's own height, measured unclipped. The deck is as tall as its top card, eased between cards.
  const [heights, setHeights] = React.useState<Record<string, number>>({});
  // Once a finished item has left the queue (or an undo brings it back), it is no longer the leaving card.
  React.useEffect(() => {
    if (leavingIds.some((id) => !items.some((item) => item.id === id))) setLeavingIds((was) => was.filter((id) => items.some((item) => item.id === id)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items.map((item) => item.id).join('|'), leavingIds.join('|')]);
  // Both on the UI thread, so a fling never waits for a React render (films houp686f and g: the step and the
  // deck's rise waited 0.2 to 0.6 s for one).
  // 1 while the deck stands over the header: from a drag's start, through a fly or a fling, and MOVING_MS after.
  const over = useSharedValue(0);
  // How far the cards under a finishing one have stepped forward, 0 to 1: they step as it flings, as in the
  // mock's advanceNow. Once it has gone, the queue drops it in React and this goes back to 0 (see DeckCard).
  const advance = useSharedValue(0);
  const overStyle = useAnimatedStyle(() => ({ zIndex: over.value ? OVER_HEAD : 0 }));
  // The cards have taken the step into their own places by now (children's effects run first).
  // Counts finishes that have landed: each one's step is taken into the cards' places in its commit.
  const [landed, setLanded] = React.useState(0);
  React.useEffect(() => {
    if (landed) advance.value = 0;
    // The shared value never changes identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [landed]);
  const measured = React.useCallback((id: string, h: number) => setHeights((was) => (was[id] === h ? was : { ...was, [id]: h })), []);

  // The card that just flew off the top: only it comes back in at the back from the mock's entry place.
  // Any other card that moves back (an undo, a new item ahead of it) springs from where it is.
  const flown = React.useRef<string | null>(null);
  const wasFlown = React.useCallback((id: string) => {
    if (flown.current !== id) return false;
    flown.current = null;
    return true;
  }, []);
  // Used by the flown card's step effect in the commit after the turn; stale after that.
  React.useEffect(() => {
    flown.current = null;
  }, [anchor]);
  const turn = React.useCallback(() => {
    setExpandedId(null);
    setAnchor(() => {
      const next = (index + 1) % Math.max(1, count);
      return { id: ids[next] ?? null, index: next };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, count, ids.join('|')]);

  // Finishes still owed, by id: Home makes new item objects on every render, so the newest item's move runs.
  // A finish that is owed when the deck goes away still runs.
  const owed = React.useRef(new Map<string, NowCardPagerItem>());
  for (const item of items) if (owed.current.has(item.id)) owed.current.set(item.id, item);
  // The items on the deck now (set in render, so an unmounting card's cleanup sees this commit's queue).
  const present = React.useRef(new Set<string>());
  present.current = new Set(items.map((item) => item.id));
  // An owed item that left the queue another way (done elsewhere, by sync) is not finished again, and
  // the cards under it have stepped for nothing: put the step back.
  React.useEffect(() => {
    let dropped = false;
    for (const id of [...owed.current.keys()]) {
      if (present.current.has(id)) continue;
      owed.current.delete(id);
      dropped = true;
    }
    if (dropped) advance.value = 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items.map((item) => item.id).join('|')]);
  React.useEffect(
    () => () => {
      const left = [...owed.current.values()];
      owed.current.clear();
      left.forEach((item) => item.onComplete?.());
    },
    []
  );
  const finished = React.useCallback((id: string) => {
    const item = owed.current.get(id);
    if (!item) return;
    owed.current.delete(id);
    if (present.current.has(id)) item.onComplete?.();
  }, []);

  if (count === 0 && leaving.length === 0) return null;
  const shown = Math.min(count, D.shown + 1);
  const order = Array.from({ length: shown }, (_, k) => live[(index + k) % count]);
  // Every card is as tall as the tallest one drawn, as the mock's cards are one height: nothing moves inside
  // the deck as it turns, and a back card always peeks out by its step. Held in React, never animated.
  const cardH = Math.max(0, ...[...order, ...leaving].map((item) => heights[item.id] ?? 0));
  // The deck is one height whatever is in it, as the mock's (.deck 198 px): a deck that shrank as an item
  // left jumped the whole page under it (film houp686g).
  const backs = D.shown - 1;
  const lastFoot = backs > 0 ? graphiteDeckPlace(backs) : null;
  const deckH = cardH > 0 ? Math.max(cardH, lastFoot ? lastFoot.y + lastFoot.scale * cardH : cardH) + (lastFoot ? D.roomPx : 0) : undefined;
  const card = (item: NowCardPagerItem, k: number, going: boolean) => (
    <DeckCard
      key={item.id}
      item={item}
      step={k}
      count={count}
      cardH={cardH}
      over={over}
      advance={advance}
      still={still}
      leaving={going}
      expanded={!going && k === 0 && expandedId === item.id}
      onToggleExpanded={() => setExpandedId((open) => (open === item.id ? null : item.id))}
      onHeight={measured}
      wasFlown={wasFlown}
      onFlown={() => {
        flown.current = item.id;
        turn();
      }}
      onFinish={() => {
        owed.current.set(item.id, item);
        if (expandedId) setExpandedId(null);
      }}
      onFinished={() => {
        // Once the fling has ended: the queue drops the item and its move runs, in one render.
        setLeavingIds((was) => (was.includes(item.id) ? was : [...was, item.id]));
        setLanded((n) => n + 1);
        finished(item.id);
      }}
      onFinishFailed={() => setLeavingIds((was) => was.filter((id) => id !== item.id))}
    />
  );

  return (
    // Over the parts above it: a card that flies or flings up passes over them.
    <Animated.View className={className} style={[style, overStyle]}>
      <ArriveView only="rise">
        <View style={deckH ? { height: deckH } : null}>
          {/* One keyed list, so a card that starts to leave stays the same card and its fling goes on.
              The top card is drawn last, so it stands over the rest; a finishing card over them all. */}
          {[...order.map((item, k) => card(item, k, false)).reverse(), ...leaving.map((item) => card(item, 0, true))]}
          {/* A screen reader turns the deck here, as the other pagers' "Up next" (the back cards are hidden from it). */}
          {count > 1 && (
            <View
              accessible
              accessibilityRole="adjustable"
              accessibilityLabel="Up next"
              accessibilityValue={{ text: `item ${index + 1} of ${count}` }}
              accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
              onAccessibilityAction={(e) => {
                if (e.nativeEvent.actionName === 'increment') turn();
                if (e.nativeEvent.actionName === 'decrement') {
                  setExpandedId(null);
                  setAnchor(() => {
                    const back = (index - 1 + count) % count;
                    return { id: ids[back] ?? null, index: back };
                  });
                }
              }}
              pointerEvents="none"
              style={UP_NEXT}
            />
          )}
        </View>
      </ArriveView>
    </Animated.View>
  );
}

interface DeckCardProps {
  item: NowCardPagerItem;
  step: number;
  count: number;
  /** The deck's one card height (the tallest card drawn). */
  cardH: number;
  /** 1 while the deck stands over the header. */
  over: SharedValue<number>;
  /** How far the cards under a finishing one have stepped forward. */
  advance: SharedValue<number>;
  still: boolean;
  leaving: boolean;
  expanded: boolean;
  onToggleExpanded: () => void;
  onHeight: (id: string, h: number) => void;
  onFlown: () => void;
  /** True once for the card that just flew off the top (it comes back in at the back). */
  wasFlown: (id: string) => boolean;
  onFinish: () => void;
  onFinished: () => void;
  onFinishFailed: () => void;
}

function DeckCard({ item, step, count, cardH, over, advance, still, leaving, expanded, onToggleExpanded, onHeight, onFlown, wasFlown, onFinish, onFinished, onFinishFailed }: DeckCardProps) {
  const box = React.useMemo(() => ({ onContentHeight: (h: number) => onHeight(item.id, h + NOW_CARD_CHROME) }), [item.id, onHeight]);
  // The leaving card keeps the top card's props (its gesture, its taps), so starting its fling changes
  // nothing in its tree but its touches and its zIndex: a remounted gesture or head held the fling.
  const top = step === 0;
  const live = top && !leaving;
  const place = useSharedValue(step);
  const dx = useSharedValue(0);
  const lift = useSharedValue(0);
  // 1 while a fly is out, 2 while a fling is: the move runs once, when the card is off its place.
  const going = useSharedValue(0);
  const was = React.useRef(step);
  React.useEffect(() => {
    const from = was.current;
    was.current = step;
    if (from === step) return;
    // Wrapped round to the back (it flew off the top): it comes in from the mock's entry place. Any other
    // move back (an undo, a new item ahead) springs from where the card is.
    if (step > from && wasFlown(item.id)) {
      dx.value = 0;
      lift.value = 0;
      place.value = 3;
    } else if (step < from) {
      // A finished card has gone: this card has already stepped by `advance` on the UI thread, so its place
      // takes that step in now (the deck puts `advance` back to 0 in the same commit) and goes on from there.
      const a = advance.value;
      if (a) place.value = place.value - a;
    }
    place.value = still ? step : withSpring(step, STEP);
    // The shared values never change identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, still]);

  // The fly and the fling run their move once: when the card is off its place, or from the net.
  const net = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const giveUp = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  // A finish under way when the card goes (pushed out of the deck by new items) still lands.
  const finishing = React.useRef(false);
  const onFinishedNow = React.useRef(onFinished);
  onFinishedNow.current = onFinished;
  React.useEffect(
    () => () => {
      if (net.current) clearTimeout(net.current);
      if (giveUp.current) clearTimeout(giveUp.current);
      if (finishing.current) onFinishedNow.current();
    },
    []
  );
  // A card that comes back after a finish that did not take gets a fresh slide track.
  const [tries, setTries] = React.useState(0);
  const arm = (run: () => void) => {
    if (net.current) clearTimeout(net.current);
    net.current = setTimeout(() => {
      net.current = null;
      going.value = 0;
      run();
    }, NET_MS);
  };
  const landFinish = () => {
    if (!finishing.current) return;
    finishing.current = false;
    onFinished();
    // Still here long after: the finish did not take, so the card comes back.
    if (giveUp.current) clearTimeout(giveUp.current);
    giveUp.current = setTimeout(() => {
      giveUp.current = null;
      lift.value = still ? 0 : withSpring(0, BACK);
      setTries((n) => n + 1);
      onFinishFailed();
    }, GIVE_UP_MS);
  };
  const off = (kind: number) => {
    if (!net.current) return;
    clearTimeout(net.current);
    net.current = null;
    if (kind === 1) onFlown();
    else landFinish();
  };
  const startFly = () => arm(onFlown);
  useAnimatedReaction(
    () => (going.value === 1 && Math.abs(dx.value) >= OFF_PX ? 1 : going.value === 2 && lift.value >= GONE_AT ? 2 : 0),
    (kind, prev) => {
      if (!kind || kind === prev) return;
      going.value = 0;
      runOnJS(off)(kind);
    }
  );

  const finish = item.onComplete
    ? () => {
        finishing.current = true;
        onFinish();
        // The deck rises over the header and the cards under this one step forward at once, on the UI
        // thread: neither waits for a React render.
        over.value = 1;
        over.value = withDelay(MOVING_MS, withTiming(0, { duration: 0 }));
        if (still) {
          advance.value = 1;
          lift.value = 1;
          landFinish();
          return;
        }
        advance.value = withSpring(1, STEP);
        arm(landFinish);
        going.value = 2;
        lift.value = withSpring(1, FINISH);
      }
    : undefined;

  // off and startFly are fresh closures: the pan calls the latest ones, so it
  // is built again only when the card's place or the motion setting changes.
  const offLatest = useLatestCallback(off);
  const startFlyLatest = useLatestCallback(startFly);
  const pan = React.useMemo(
    () =>
      top && count > 1
        ? Gesture.Pan()
            .activeOffsetX([-D.startPx, D.startPx])
            .failOffsetY([-D.startPx, D.startPx])
            // The deck stands over the header from the drag's start: a leaning card's corner rises past the deck's top.
            .onStart(() => {
              'worklet';
              over.value = 1;
            })
            .onUpdate((e) => {
              'worklet';
              if (going.value) return;
              dx.value = e.translationX;
            })
            .onEnd((e) => {
              'worklet';
              over.value = withDelay(MOVING_MS, withTiming(0, { duration: 0 }));
              if (going.value) return;
              const x = dx.value;
              const v = e.velocityX;
              if (Math.abs(x) > D.goPx || Math.abs(v) > D.goPxS) {
                const dir = (x || v) > 0 ? 1 : -1;
                const to = dir * D.flyPx;
                runOnJS(startFlyLatest)();
                going.value = 1;
                if (still) {
                  dx.value = to;
                  going.value = 0;
                  runOnJS(offLatest)(1);
                  return;
                }
                // The mock's |v| / 460 on a 0..1 spring, as px a second.
                dx.value = withSpring(to, { ...FLY, velocity: (dir * Math.abs(v) / D.flyPx) * Math.abs(to - x) }, (done) => {
                  if (done && going.value === 1) {
                    going.value = 0;
                    runOnJS(offLatest)(1);
                  }
                });
                return;
              }
              dx.value = still ? 0 : withSpring(0, BACK);
            })
        : undefined,
    [top, count, still, over, going, dx, offLatest, startFlyLatest]
  );

  const cardStyle = useAnimatedStyle(() => {
    const p = graphiteDeckPlace(deckPlace(place.value, advance.value));
    const l = lift.value;
    return {
      opacity: Math.max(0, Math.min(1, 1 - l * D.finish.fade)),
      transform: [
        { translateX: dx.value },
        { translateY: p.y + l * D.finish.y },
        { rotate: `${dx.value * D.rotatePerPx}deg` },
        { scale: p.scale * (1 + l * (D.finish.scale - 1)) },
      ],
    };
  });
  const shadeStyle = useAnimatedStyle(() => ({ opacity: Math.max(0, Math.min(1, graphiteDeckPlace(deckPlace(place.value, advance.value)).shade)) }));

  return (
    <Animated.View
      testID={live ? 'now-card-deck-top' : undefined}
      pointerEvents={live ? 'box-none' : 'none'}
      accessibilityElementsHidden={!live}
      importantForAccessibility={live ? 'auto' : 'no-hide-descendants'}
      style={[top ? null : ABS, { transformOrigin: 'top center', zIndex: leaving ? 20 : 10 - step }, cardStyle]}
    >
      {/* Every card is the deck's one height, its content from the top: a shorter card has face to spare below. */}
      <View style={[BOX, cardH > 0 ? { height: cardH } : null]}>
        <View style={FILL}>
          <NowCardFrame
            key={tries}
            box={box}
            sectionId={item.sectionId}
            Icon={item.Icon}
            eyebrow={item.eyebrow}
            eyebrowTone={item.eyebrowTone}
            title={item.title}
            meta={item.meta}
            progress={item.progress}
            body={item.body}
            expanded={top && expanded}
            onToggleExpanded={top ? onToggleExpanded : undefined}
            onOpen={top ? item.onOpen : undefined}
            // Every card keeps its slide track, so a back card is as tall as it will be on top (only the top takes touches).
            onComplete={finish}
            footer={item.footer}
            headGesture={pan}
          />
        </View>
        <Animated.View pointerEvents="none" style={[SHADE, shadeStyle]} />
      </View>
    </Animated.View>
  );
}

/** Where a card stands: its place, less the step forward under a finishing card (the top card, at 0, does not step). */
function deckPlace(place: number, advance: number): number {
  'worklet';
  return place >= 0.5 ? place - advance : place;
}
