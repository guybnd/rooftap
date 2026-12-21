// Pop Home's today bar (round 4 pick G, HOUP-884): one segment per item the
// count counts today, done / late / today in their own colours, and the Now
// card's item marked by an outlined box with a pointer down to the card, in
// the card's colour, that slides along the bar (picks B + M1, HOUP-916).
// Tapping a segment brings that item's card on top. There is no key on screen: a hold on the bar shows it for a moment
// (Guy: "I don't want to waste space on a one-time learning").
// Numbers: core POP_TODAY_BAR. Web twin: apps/web/src/components/ui/today-bar.tsx.
import * as React from 'react';
import { PixelRatio, Pressable, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, runOnUI, useAnimatedReaction, useAnimatedStyle, useSharedValue, withSpring, type SharedValue } from 'react-native-reanimated';
import { POP_INK, POP_STACK, POP_TODAY_BAR, VAPOR, popHeaderFadeOut, springPhysics, todayBarMarkBox, todayBarMarkPlace, todayBarRankSegs, todayBarPickHoldMs, todayBarScrubAt, todayBarSnap, todayBarNextLabel, todayBarPlace, todayBarWords, type NowCardLink, type TodayBarHeldSeg, type TodayBarSegment } from '@homeup/core';
import { useStillMotion } from '../theme/theme-provider';
import { usePendingDone } from './pop-row-leave';
import * as haptics from '../lib/haptics';
import { useLatestCallback } from '../lib/use-latest-callback';
import { stickerStyle } from '../lib/sticker-style';
import { usePopPage } from '../theme/sketch';
import { Text } from './text';
import { usePopShrinkProgress } from './pop-shrink-header';

export interface TodayBarProps {
  segments: readonly TodayBarSegment[];
  /** The Now card's item: the mark sits over its segment, in the card's colour. */
  currentId?: string | null;
  /**
   * A tap on an open segment the card can show, or a drag along the bar let go there (HOUP-933).
   * Return null when the card cannot go there now: the mark then goes back to the card.
   */
  onPick?: (id: string) => string | null | void;
  /** Ids the card can show (the Now queue); other segments take no tap. */
  pickable?: readonly string[];
  /** The card stack's link (useNowCardLink): the mark then moves with the cards, frame by frame (HOUP-932). */
  link?: NowCardLink<SharedValue<number>> | null;
}

export function TodayBar({ segments: stored, currentId, onPick, pickable, link }: TodayBarProps) {
  const night = !!usePopPage().night;
  // A to-do finished on screen counts at the stamp's hit, like the count beside it (PendingProgress), not when the store write lands.
  const pending = usePendingDone();
  const segments = React.useMemo(
    () => (pending.size === 0 ? stored : stored.map((s) => (s.state !== 'done' && pending.has(s.id) ? { ...s, state: 'done' as const } : s))),
    [stored, pending]
  );
  const B = POP_TODAY_BAR;
  const fills = night ? B.fill.night : B.fill.day;
  const ink = night ? VAPOR.ink : POP_INK;
  const [keyOn, setKeyOn] = React.useState(false);
  const [width, setWidth] = React.useState(0);
  const hide = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(() => () => {
    if (hide.current) clearTimeout(hide.current);
  }, []);
  const showKey = () => {
    haptics.select();
    setKeyOn(true);
    if (hide.current) clearTimeout(hide.current);
    hide.current = setTimeout(() => setKeyOn(false), B.keyShowMs);
  };
  // A card being finished turns done at the stamp's hit while it still shows: the mark stays on it until the next card lands, then slides.
  const markAt = currentId ? segments.findIndex((s) => s.id === currentId) : -1;
  // ── A drag along the bar (HOUP-933, Guy: "swipe on the slider to swap between cards") ──
  // The mark follows the finger on the UI thread, a tick on each segment it crosses. Let go, it springs
  // onto the nearest card it can show and waits there while the stack brings that card up, then rides
  // the stack again. `scrub` is where the finger put it (-1: not dragged), `hold` where it waits.
  const scrub = useSharedValue(-1);
  const hold = useSharedValue(-1);
  const dragging = useSharedValue(0);
  const crossed = useSharedValue(-1);
  /** Where the stack puts the mark now (the mark writes it). */
  const rider = useSharedValue(0);
  const count = segments.length;
  const open = React.useMemo(
    () => segments.map((s) => !!onPick && s.state !== 'done' && (!pickable || pickable.includes(s.id))),
    [segments, onPick, pickable]
  );
  const ids = React.useMemo(() => segments.map((s) => s.id), [segments]);
  /** 0 to 1 while the mark goes back from where the finger left it to the card (`from`), -1 otherwise. */
  const back = useSharedValue(-1);
  const from = useSharedValue(0);
  // Back to wherever the stack puts the mark, also while the stack is moving: a blend onto the live place.
  const backToCard = () => {
    runOnUI(() => {
      'worklet';
      if (scrub.value < 0 || dragging.value) return;
      from.value = scrub.value;
      hold.value = -1;
      back.value = 0;
      back.value = withSpring(1, STEP);
    })();
  };
  const waitCap = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearCap = React.useCallback(() => {
    if (waitCap.current) clearTimeout(waitCap.current);
    waitCap.current = null;
  }, []);
  React.useEffect(() => clearCap, [clearCap]);
  const letGo = (to: number) => {
    const id = to >= 0 ? ids[to] : undefined;
    const went = id ? onPick?.(id) : null;
    clearCap();
    // Refused (a card is in flight) or nowhere to go: back to the card.
    if (went === null || !id) return backToCard();
    // The stack takes a step per card: should it never get there (the queue changed), the mark goes back to it.
    const from = currentId ? ids.indexOf(currentId) : to;
    waitCap.current = setTimeout(backToCard, todayBarPickHoldMs(from, to) + 600);
  };
  // letGo is a fresh closure each render: the gesture calls the latest one,
  // so it is built again only when what it checks changes.
  const letGoLatest = useLatestCallback(letGo);
  const pan = React.useMemo(
    () =>
      Gesture.Pan()
        .enabled(width > 0 && count > 1 && markAt >= 0 && open.some(Boolean))
        .activeOffsetX([-8, 8])
        .failOffsetY([-10, 10])
        .hitSlop({ top: 14, bottom: 14 })
        .onStart((e) => {
          'worklet';
          dragging.value = 1;
          hold.value = -1;
          back.value = -1;
          runOnJS(clearCap)();
          const p = todayBarScrubAt(e.x, width, count);
          scrub.value = p;
          crossed.value = Math.round(p);
        })
        .onUpdate((e) => {
          'worklet';
          const p = todayBarScrubAt(e.x, width, count);
          scrub.value = p;
          const seg = Math.round(p);
          if (seg !== crossed.value) {
            crossed.value = seg;
            runOnJS(haptics.tick)();
          }
        })
        .onEnd(() => {
          'worklet';
          const to = todayBarSnap(scrub.value, open);
          const target = to >= 0 ? to : rider.value;
          hold.value = target;
          scrub.value = withSpring(target, STEP);
          runOnJS(letGoLatest)(to);
        })
        .onFinalize(() => {
          'worklet';
          dragging.value = 0;
        }),
    [width, count, markAt, open, scrub, hold, back, dragging, crossed, rider, clearCap, letGoLatest]
  );
  if (segments.length === 0) return null;
  const done = segments.filter((s) => s.state === 'done').length;
  const late = segments.filter((s) => s.state === 'late').length;
  const words = todayBarWords(segments, done, late);
  const canPick = (id: string) => !!onPick && (!pickable || pickable.includes(id));
  const last = segments.length - 1;
  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <GestureDetector gesture={pan}>
      <Pressable
        onLongPress={showKey}
        delayLongPress={B.keyHoldMs}
        accessibilityRole="progressbar"
        accessibilityLabel={words}
        accessibilityHint="Hold to show what the colours mean"
        accessibilityValue={{ min: 0, max: segments.length, now: done }}
        className="flex-row overflow-hidden"
        style={{ height: B.height, borderWidth: B.line, borderColor: ink, borderRadius: 999, backgroundColor: night ? VAPOR.panel : '#fff' }}
      >
        {segments.map((s, i) => {
          // The mark carries the card's colour; the segment under it keeps its own (Guy, pick page).
          const fill = fills[s.state];
          const pick = canPick(s.id) && s.state !== 'done';
          return (
            <Pressable
              key={s.id}
              disabled={!pick}
              onPress={pick ? () => {
                haptics.tick();
                // A tap while the mark waits from a drag: the stack has it again.
                clearCap();
                backToCard();
                onPick?.(s.id);
              } : undefined}
              onLongPress={showKey}
              delayLongPress={B.keyHoldMs}
              hitSlop={{ top: 12, bottom: 12 }}
              accessible={false}
              style={{ flex: 1, backgroundColor: fill, borderRightWidth: i < last ? B.line : 0, borderColor: ink }}
            />
          );
        })}
      </Pressable>
      </GestureDetector>
      <TodayBarMark at={markAt} segments={segments} width={width} night={night} link={link} drag={{ scrub, hold, dragging, rider, back, from }} />
      {keyOn && <TodayBarKey night={night} showCurrent={!!currentId} />}
    </View>
  );
}

const STEP = springPhysics(POP_STACK.step);

/**
 * The current card's mark (pick B): an outlined box over its segment and a pointer down to
 * the card. It slides to a new card's segment on the stack's step spring (pick M1).
 */
const noSubscribe = () => () => {};
const noRanks = () => null;

interface TodayBarDrag {
  scrub: SharedValue<number>;
  hold: SharedValue<number>;
  dragging: SharedValue<number>;
  rider: SharedValue<number>;
  back: SharedValue<number>;
  from: SharedValue<number>;
}

function TodayBarMark({ at, segments, width, night, link, drag }: { at: number; segments: readonly TodayBarSegment[]; width: number; night: boolean; link?: NowCardLink<SharedValue<number>> | null; drag: TodayBarDrag }) {
  const count = segments.length;
  const B = POP_TODAY_BAR;
  const M = B.mark;
  const still = useStillMotion();
  const place = useSharedValue(Math.max(at, 0));
  const placed = React.useRef(false);
  React.useEffect(() => {
    if (at < 0 || width <= 0) {
      // Hidden (the day is clear): it comes back put down in place, as on the web.
      placed.current = false;
      return;
    }
    // The first time it shows it is put down where it belongs; after that it slides.
    place.value = still || !placed.current ? at : withSpring(at, STEP);
    placed.current = true;
  }, [at, width, still, place]);
  // With the stack's link the mark rides the stack's own value, so it never runs a step ahead or behind
  // the cards (HOUP-932, Guy: "staggered"). Its own spring is only for a bar with no stack.
  const ranks = React.useSyncExternalStore(link?.subscribe ?? noSubscribe, link?.get ?? noRanks, link?.get ?? noRanks);
  const pos = ranks?.pos ?? null;
  const rank0 = ranks?.rank0 ?? 0;
  // A leaving card keeps its segment until it is gone (core todayBarRankSegs).
  const held = React.useRef<TodayBarHeldSeg | null>(null);
  const segs = React.useMemo(() => {
    if (!ranks) return [];
    const r = todayBarRankSegs(ranks.ids, segments, held.current);
    held.current = r.held;
    return r.segs;
  }, [ranks, segments]);
  const { scrub, hold, dragging, rider, back, from } = drag;
  // Where the stack puts the mark. A drag let go waits at its card until the stack is there too, then
  // the stack has it again: the two are in one place then, so nothing jumps.
  useAnimatedReaction(
    () => {
      const riding = pos ? todayBarMarkPlace(pos.value, rank0, segs) : -1;
      return [riding >= 0 ? riding : place.value, scrub.value, back.value];
    },
    ([r, sc, t]) => {
      rider.value = r;
      const landed = hold.value >= 0 && !dragging.value && Math.abs(sc - hold.value) < 0.01 && Math.abs(r - hold.value) < 0.01;
      if (landed || t >= 0.999) {
        hold.value = -1;
        scrub.value = -1;
        back.value = -1;
      }
    },
    [pos, rank0, segs]
  );
  const px = PixelRatio.get();
  const box = useAnimatedStyle(() => {
    const riding = pos ? todayBarMarkPlace(pos.value, rank0, segs) : -1;
    const card = riding >= 0 ? riding : place.value;
    const shown = back.value >= 0 ? from.value + (card - from.value) * back.value : scrub.value >= 0 ? scrub.value : card;
    const b = todayBarMarkBox(width, count, shown);
    // The mark's width is fixed for a bar; only its place moves, as a
    // transform, so a card step does not lay the bar out again (HOUP-992).
    // Snapped to the pixel grid, as Yoga does for `left`, so the ink border stays sharp.
    return { transform: [{ translateX: Math.round(b.left * px) / px }] };
  }, [pos, rank0, segs, width, count, px]);
  const markW = todayBarMarkBox(width, count, 0).width;
  // The pointer goes as the header folds: the card it points at scrolls away under the bar (HOUP-931).
  const fold = usePopShrinkProgress();
  const pointer = useAnimatedStyle(() => ({ opacity: fold ? popHeaderFadeOut(fold.value) : 1 }));
  if (at < 0 || width <= 0) return null;
  const line = night ? M.nightLine : POP_INK;
  const fill = night ? B.fill.night.current : B.fill.day.current;
  return (
    <Animated.View
      pointerEvents="none"
      accessible={false}
      style={[{ position: 'absolute', left: 0, width: markW, top: -M.rise, height: B.height + 2 * M.rise, borderWidth: M.line, borderColor: line, borderRadius: M.radius, backgroundColor: fill, alignItems: 'center' }, box]}
    >
      <Animated.View
        style={[
          {
            position: 'absolute',
            top: B.height + 2 * M.rise - M.line - M.pointer.overlap,
            width: 0,
            height: 0,
            borderLeftWidth: M.pointer.w / 2,
            borderRightWidth: M.pointer.w / 2,
            borderTopWidth: M.pointer.h,
            borderLeftColor: 'transparent',
            borderRightColor: 'transparent',
            borderTopColor: line,
          },
          pointer,
        ]}
      />
    </Animated.View>
  );
}

/** The key under the bar while a hold shows it: done, late, today, this card. */
function TodayBarKey({ night, showCurrent }: { night: boolean; showCurrent: boolean }) {
  const B = POP_TODAY_BAR;
  const K = B.key;
  const fills = night ? B.fill.night : B.fill.day;
  const ink = night ? VAPOR.ink : POP_INK;
  const rows: [string, string][] = [
    [fills.done, 'done'],
    [fills.late, 'late'],
    [fills.today, 'today'],
    ...(showCurrent ? ([[fills.current, 'this card']] as [string, string][]) : []),
  ];
  return (
    <View
      accessibilityLiveRegion="polite"
      className="absolute left-0 flex-row items-center"
      style={[
        { top: B.height + K.gap, zIndex: 5, gap: 12, paddingHorizontal: K.pad.x, paddingVertical: K.pad.y },
        stickerStyle({ fill: night ? VAPOR.panel : '#fff', line: K.line, ink, drop: K.drop, shape: K.radius }, night),
      ]}
    >
      {rows.map(([fill, label]) => (
        <View key={label} className="flex-row items-center" style={{ gap: 4 }}>
          <View style={{ width: K.swatch.w, height: K.swatch.h, borderWidth: K.swatch.line, borderColor: ink, borderRadius: K.swatch.radius, backgroundColor: fill }} />
          <Text className="font-semibold" style={{ fontSize: K.px, color: night ? VAPOR.sub : '#555' }}>
            {label}
          </Text>
        </View>
      ))}
    </View>
  );
}

/**
 * The row under Home's card (round 4 G): Back, where the card is ("3 of 8 left"), Next card.
 * With nothing due it says so, and the buttons step aside. Web twin: today-bar.tsx.
 */
export function NowCardNav({ index, count, doneToday, onBack, onNext }: { index: number; count: number; /** Finished today: with nothing left the row says "All done today". */ doneToday?: number; onBack: () => void; onNext: () => void }) {
  const night = !!usePopPage().night;
  const N = POP_TODAY_BAR.nav;
  const ink = night ? VAPOR.text : POP_INK;
  const soft = night ? VAPOR.sub : N.ink;
  const many = count > 1;
  const button = (label: string, onPress: () => void, hint: string) => (
    <Pressable
      onPress={() => {
        haptics.tick();
        onPress();
      }}
      disabled={!many}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      hitSlop={8}
      style={{ paddingVertical: 4, paddingHorizontal: 2, opacity: many ? 1 : 0 }}
    >
      <Text className="font-semibold underline" style={{ fontSize: N.px, color: ink }}>
        {label}
      </Text>
    </Pressable>
  );
  return (
    <View className="flex-row items-center justify-between" style={{ marginTop: N.gap }}>
      {button('Back', onBack, 'Shows the card before')}
      <Text className="font-semibold" style={{ fontSize: N.px, color: soft, fontVariant: ['tabular-nums'] }} accessibilityLiveRegion="polite">
        {todayBarPlace(index, count, doneToday)}
      </Text>
      {button(todayBarNextLabel(index, count), onNext, index === count - 1 ? 'Shows the first card again' : 'Shows the next card')}
    </View>
  );
}
