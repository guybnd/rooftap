// Pop Home's today bar (round 4 pick G, HOUP-884): one segment per item the
// count counts today, done / late / today in their own colours, and the Now
// card's item in the card's colour. Tapping a segment brings that item's card
// on top. There is no key on screen: a hold on the bar shows it for a moment
// (Guy: "I don't want to waste space on a one-time learning").
// Numbers: core POP_TODAY_BAR. Web twin: apps/web/src/components/ui/today-bar.tsx.
import * as React from 'react';
import { Pressable, View } from 'react-native';
import { POP_INK, POP_TODAY_BAR, VAPOR, todayBarPlace, todayBarWords, type TodayBarSegment } from '@homeup/core';
import { usePendingDone } from './pop-row-leave';
import * as haptics from '../lib/haptics';
import { stickerStyle } from '../lib/sticker-style';
import { usePopPage } from '../theme/sketch';
import { Text } from './text';

export interface TodayBarProps {
  segments: readonly TodayBarSegment[];
  /** The Now card's item: its segment wears the card's colour. */
  currentId?: string | null;
  /** A tap on an open segment the card can show. */
  onPick?: (id: string) => void;
  /** Ids the card can show (the Now queue); other segments take no tap. */
  pickable?: readonly string[];
}

export function TodayBar({ segments: stored, currentId, onPick, pickable }: TodayBarProps) {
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
  if (segments.length === 0) return null;
  const done = segments.filter((s) => s.state === 'done').length;
  const late = segments.filter((s) => s.state === 'late').length;
  const words = todayBarWords(segments, done, late);
  const canPick = (id: string) => !!onPick && (!pickable || pickable.includes(id));
  const last = segments.length - 1;
  return (
    <View>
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
          const fill = s.id === currentId && s.state !== 'done' ? fills.current : fills[s.state];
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
      {keyOn && <TodayBarKey night={night} showCurrent={!!currentId} />}
    </View>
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
      {button('Next card', onNext, 'Shows the next card')}
    </View>
  );
}
