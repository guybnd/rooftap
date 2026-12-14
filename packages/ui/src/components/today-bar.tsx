// Pop Home's today bar (round 4 pick G, HOUP-884): one segment per item the
// count counts today, done / late / today in their own colours, and the Now
// card's item marked by an outlined box with a pointer down to the card, in
// the card's colour, that slides along the bar (picks B + M1, HOUP-916).
// Tapping a segment brings that item's card on top. There is no key on screen: a hold on the bar shows it for a moment
// (Guy: "I don't want to waste space on a one-time learning").
// Numbers: core POP_TODAY_BAR. Web twin: apps/web/src/components/ui/today-bar.tsx.
import * as React from 'react';
import { Pressable, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, type SharedValue } from 'react-native-reanimated';
import { POP_INK, POP_STACK, POP_TODAY_BAR, VAPOR, popHeaderFadeOut, springPhysics, todayBarMarkBox, todayBarMarkPlace, todayBarRankSegs, todayBarNextLabel, todayBarPlace, todayBarWords, type NowCardLink, type TodayBarHeldSeg, type TodayBarSegment } from '@homeup/core';
import { useStillMotion } from '../theme/theme-provider';
import { usePendingDone } from './pop-row-leave';
import * as haptics from '../lib/haptics';
import { stickerStyle } from '../lib/sticker-style';
import { usePopPage } from '../theme/sketch';
import { Text } from './text';
import { usePopShrinkProgress } from './pop-shrink-header';

export interface TodayBarProps {
  segments: readonly TodayBarSegment[];
  /** The Now card's item: the mark sits over its segment, in the card's colour. */
  currentId?: string | null;
  /** A tap on an open segment the card can show. */
  onPick?: (id: string) => void;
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
  if (segments.length === 0) return null;
  const done = segments.filter((s) => s.state === 'done').length;
  const late = segments.filter((s) => s.state === 'late').length;
  const words = todayBarWords(segments, done, late);
  const canPick = (id: string) => !!onPick && (!pickable || pickable.includes(id));
  const last = segments.length - 1;
  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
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
      <TodayBarMark at={markAt} segments={segments} width={width} night={night} link={link} />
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

function TodayBarMark({ at, segments, width, night, link }: { at: number; segments: readonly TodayBarSegment[]; width: number; night: boolean; link?: NowCardLink<SharedValue<number>> | null }) {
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
  const box = useAnimatedStyle(() => {
    const riding = pos ? todayBarMarkPlace(pos.value, rank0, segs) : -1;
    const b = todayBarMarkBox(width, count, riding >= 0 ? riding : place.value);
    return { left: b.left, width: b.width };
  }, [pos, rank0, segs, width, count]);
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
      style={[{ position: 'absolute', top: -M.rise, height: B.height + 2 * M.rise, borderWidth: M.line, borderColor: line, borderRadius: M.radius, backgroundColor: fill, alignItems: 'center' }, box]}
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
