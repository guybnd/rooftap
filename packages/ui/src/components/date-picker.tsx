// The one date picker (HOUP-727, epic HOUP-722): Guy's pick A "sticker
// calendar with quick chips" from the picker pick page (design/pop-pickers),
// with his chips Today, Tomorrow, Next week and Next month. Every number
// comes from core picker-look.ts, the mock's own values. The web twin is
// apps/web/src/components/date-picker.tsx. MonthDatePicker shows this
// calendar in a sheet.
//
// - The picked day in words ("Tomorrow, Wed 9 Dec") beside the label.
// - Quick chips, then the month with sticker arrows, the weekday letters
//   Monday first, and the grid. Today has a dashed ring; the picked day is
//   the band's sticker and pops (1.12) and springs back when picked.
// - Days outside min and max fade and do not take taps.
// Filled in where the design said nothing: a "No date" chip for a field that
// may be empty, and a tap on the month name to jump months and years (far
// dates such as a birthday).
//
// The value is "YYYY-MM-DD", or '' for no date, as DatePicker took.
import * as React from 'react';
import { Pressable, View, useWindowDimensions, type TextStyle, type ViewStyle } from 'react-native';
import { Text as RNText } from './text';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import {
  DATE_CHIPS,
  PICKER_CALENDAR,
  PICKER_CHIP,
  PICKER_MONTHS,
  POP_PRESS,
  calendarCanStep,
  clampCalendarView,
  calendarDayAllowed,
  calendarMonth,
  calendarMonthAllowed,
  calendarMonthOf,
  calendarNavLabel,
  calendarNextMode,
  calendarStep,
  calendarTitle,
  calendarTitleHint,
  calendarYears,
  type CalendarMode,
  dateChipValue,
  pickerDayLabel,
  pickerDropCss,
  springPhysics,
  todayISO,
  type PickerLook,
} from '@homeup/core';
import { cn } from '../lib/cn';
import { tick } from '../lib/haptics';
import { PopPressable } from '../primitives/pop-press';
import { useStillMotion } from '../theme/theme-provider';
import { PickerChip, usePickerLook } from './time-picker';

const C = PICKER_CALENDAR;
const POP_BACK = springPhysics(POP_PRESS.up);

export interface DatePickerProps {
  /** "YYYY-MM-DD", or '' for no date (the calendar opens on this month). */
  value: string;
  onChange: (value: string) => void;
  /** The field's name, shown left of the picked day in words. */
  label?: string;
  /** The first and last day that may be picked ("YYYY-MM-DD"). */
  min?: string | null;
  max?: string | null;
  /** Year bounds, for callers that think in years (birthdays, renewals). */
  minYear?: number;
  maxYear?: number;
  /** The field may be empty: a "No date" chip clears it, and this reads in place of a day. */
  emptyLabel?: string;
  /** Leave out the quick chips (a sheet that has its own). Shown by default. */
  chips?: boolean;
  /** Marks days that have something on them with a small dot. */
  hasItems?: (iso: string) => boolean;
  className?: string;
}

function face(look: PickerLook | null, size: number): TextStyle {
  if (look?.face === 'pop') return { fontFamily: 'ArchivoBlack_400Regular', fontSize: size };
  return { fontFamily: 'Geist_600SemiBold', fontWeight: '600', fontSize: size };
}

export function DatePicker({ value, onChange, label, min, max, minYear, maxYear, emptyLabel, chips = true, hasItems, className }: DatePickerProps) {
  const look = usePickerLook();
  const today = todayISO();
  const lo = min ?? (minYear ? `${minYear}-01-01` : null);
  const hi = max ?? (maxYear ? `${maxYear}-12-31` : null);
  const [view, setView] = React.useState(() => calendarMonthOf(value, today));
  // The month and year pages light the picked day's month and year, not the one in view.
  const picked = /^\d{4}-\d{2}/.test(value) ? calendarMonthOf(value, today) : null;
  const [mode, setMode] = React.useState<CalendarMode>('days');
  // A value set from outside (a chip, the parent) brings its month into view.
  React.useEffect(() => {
    if (value) setView(calendarMonthOf(value, today));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const pick = (iso: string) => {
    tick();
    onChange(iso);
  };
  const readout = value ? pickerDayLabel(value, today) : (emptyLabel ?? '');
  const chipList = chips
    ? DATE_CHIPS.map((c) => ({ key: c.id, label: c.label, iso: dateChipValue(c.id, today) })).filter((c) => calendarDayAllowed(c.iso, lo, hi))
    : [];

  return (
    <View className={className}>
      {label || readout ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginHorizontal: 2, marginBottom: 12 }}>
          {label ? <RNText className={cn(!look && 'text-foreground')} style={[{ fontFamily: 'Geist_600SemiBold', fontWeight: '600', fontSize: 15 }, look ? { color: look.ink } : null]}>{label}</RNText> : <View />}
          <RNText
            className={cn(!look && 'text-muted-foreground')}
            style={[{ fontFamily: 'Geist_400Regular', fontSize: C.readoutSize }, look ? { color: look.mute } : null]}
          >
            {readout}
          </RNText>
        </View>
      ) : null}
      {chipList.length > 0 || emptyLabel ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: PICKER_CHIP.gap, marginHorizontal: 2, marginBottom: PICKER_CHIP.below }} accessibilityRole="radiogroup" accessibilityLabel="Quick dates">
          {chipList.map((c) => (
            <PickerChip key={c.key} label={c.label} on={c.iso === value} look={look} onPress={() => onChange(c.iso)} />
          ))}
          {emptyLabel !== undefined ? <PickerChip label={emptyLabel || 'No date'} on={!value} look={look} onPress={() => onChange('')} /> : null}
        </View>
      ) : null}
      <MonthHeader
        look={look}
        title={calendarTitle(view, mode)}
        hint={calendarTitleHint(mode)}
        prevLabel={calendarNavLabel(mode, -1)}
        nextLabel={calendarNavLabel(mode, 1)}
        canPrev={calendarCanStep(view, mode, -1, lo, hi)}
        canNext={calendarCanStep(view, mode, 1, lo, hi)}
        onTitle={() => setMode(calendarNextMode)}
        onPrev={() => setView((v) => calendarStep(v, mode, -1, lo, hi))}
        onNext={() => setView((v) => calendarStep(v, mode, 1, lo, hi))}
      />
      {mode === 'days' ? (
        <DayGrid look={look} view={view} value={value} today={today} lo={lo} hi={hi} hasItems={hasItems} onPick={pick} />
      ) : (
        <ChipGrid
          look={look}
          items={
            mode === 'months'
              ? PICKER_MONTHS.map((m, i) => ({ key: i, label: m.slice(0, 3), a11y: `${m} ${view.year}`, on: picked?.year === view.year && picked.month === i, allowed: calendarMonthAllowed(view.year, i, lo, hi) }))
              : calendarYears(view, lo, hi).map((y) => ({ key: y.year, label: String(y.year), a11y: String(y.year), on: picked?.year === y.year, allowed: y.allowed }))
          }
          onPick={(k) => {
            tick();
            if (mode === 'months') {
              setView({ year: view.year, month: k });
              setMode('days');
            } else {
              setView((v) => clampCalendarView({ year: k, month: v.month }, lo, hi));
              setMode('months');
            }
          }}
        />
      )}
    </View>
  );
}

function navStyle(look: PickerLook | null): ViewStyle | undefined {
  if (!look) return undefined;
  return {
    backgroundColor: look.chip,
    borderWidth: look.kind === 'hard' ? PICKER_CHIP.border : 0,
    borderColor: look.chipOutline,
    boxShadow: pickerDropCss(look.chipDrop),
  };
}

function MonthHeader({
  look,
  title,
  hint,
  prevLabel,
  nextLabel,
  canPrev,
  canNext,
  onTitle,
  onPrev,
  onNext,
}: {
  look: PickerLook | null;
  title: string;
  hint: string;
  prevLabel: string;
  nextLabel: string;
  canPrev: boolean;
  canNext: boolean;
  onTitle: () => void;
  onPrev: () => void;
  onNext: () => void;
}) {
  const N = C.nav;
  const ink = look?.ink;
  const arrow = (dir: 'prev' | 'next') => {
    const Icon = dir === 'prev' ? ChevronLeft : ChevronRight;
    const can = dir === 'prev' ? canPrev : canNext;
    return (
      <PopPressable
        immediate
        disabled={!can}
        accessibilityRole="button"
        accessibilityState={{ disabled: !can }}
        accessibilityLabel={dir === 'prev' ? prevLabel : nextLabel}
        onPress={() => {
          tick();
          (dir === 'prev' ? onPrev : onNext)();
        }}
        className={cn(!look && 'border border-border bg-card')}
        style={[{ width: N.width, height: N.height, borderRadius: N.radius, alignItems: 'center', justifyContent: 'center', opacity: can ? 1 : C.pastOpacity }, navStyle(look)]}
      >
        <Icon size={N.icon} strokeWidth={N.stroke} color={ink} className={cn(!look && 'text-foreground')} />
      </PopPressable>
    );
  };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: 2, marginBottom: 10 }}>
      {arrow('prev')}
      <Pressable accessibilityRole="button" accessibilityLabel={`${title}, ${hint}`} onPress={onTitle} hitSlop={8}>
        <RNText className={cn(!look && 'font-heading text-foreground')} style={[face(look, C.monthSize), look ? { color: ink } : null]}>
          {title}
        </RNText>
      </Pressable>
      {arrow('next')}
    </View>
  );
}

function DayGrid({
  look,
  view,
  value,
  today,
  lo,
  hi,
  hasItems,
  onPick,
}: {
  look: PickerLook | null;
  view: { year: number; month: number };
  value: string;
  today: string;
  lo: string | null;
  hi: string | null;
  hasItems?: (iso: string) => boolean;
  onPick: (iso: string) => void;
}) {
  const cells = calendarMonth(view.year, view.month);
  const rows: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));
  const last = rows[rows.length - 1];
  while (last.length < 7) last.push(null);
  // Cells take a measured size: flex 1 with an aspect ratio did not lay out
  // in a sheet on the phone (the first week tall and thin, the rest flat).
  // Seeded from the window (less the sheet's side padding) so the first frame has
  // the full grid: a sheet that grows from its first height would cut it off.
  const win = useWindowDimensions().width;
  const [width, setWidth] = React.useState(() => Math.max(0, win - 32));
  const cell = width > 0 ? Math.floor((width - 6 * C.gap) / 7) : 0;
  return (
    <View style={{ gap: C.gap, alignSelf: 'stretch', alignItems: 'center' }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <View style={{ flexDirection: 'row', gap: C.gap }}>
        {C.weekdays.map((w, i) => (
          <RNText
            key={i}
            className={cn(!look && 'text-muted-foreground')}
            style={[{ width: cell || undefined, flex: cell ? undefined : 1, textAlign: 'center', fontFamily: 'Geist_600SemiBold', fontWeight: '600', fontSize: C.weekdaySize, paddingBottom: 2 }, look ? { color: look.mute } : null]}
          >
            {w}
          </RNText>
        ))}
      </View>
      {cell > 0 && rows.map((r, ri) => (
        <View key={ri} style={{ flexDirection: 'row', gap: C.gap }}>
          {r.map((iso, ci) =>
            iso ? (
              <Day
                key={iso}
                iso={iso}
                size={cell}
                label={pickerDayLabel(iso, today)}
                look={look}
                picked={iso === value}
                today={iso === today}
                allowed={calendarDayAllowed(iso, lo, hi)}
                dot={!!hasItems?.(iso)}
                onPick={onPick}
              />
            ) : (
              <View key={`b${ci}`} style={{ width: cell, height: cell }} />
            )
          )}
        </View>
      ))}
    </View>
  );
}

function Day({ iso, size, label, look, picked, today, allowed, dot, onPick }: { iso: string; size: number; label: string; look: PickerLook | null; picked: boolean; today: boolean; allowed: boolean; dot: boolean; onPick: (iso: string) => void }) {
  const still = useStillMotion();
  const scale = useSharedValue(1);
  const was = React.useRef(picked);
  React.useEffect(() => {
    if (picked && !was.current && !still) scale.value = withSequence(withTiming(C.popScale, { duration: 0 }), withSpring(1, POP_BACK));
    was.current = picked;
  }, [picked, still, scale]);
  const pop = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const day = Number(iso.slice(8, 10));
  const B = PICKER_CALENDAR;
  let box: ViewStyle | undefined;
  if (look && picked) {
    box = {
      backgroundColor: look.band,
      borderWidth: look.kind === 'hard' ? PICKER_CHIP.border : 0,
      borderColor: look.bandOutline,
      boxShadow: 'soft' in look.bandDrop ? look.bandDrop.soft : `${B.pickedDrop}px ${B.pickedDrop}px 0px 0px ${look.bandDrop.color}`,
    };
  } else if (look && today) {
    box =
      look.kind === 'soft'
        ? { boxShadow: `inset 0 0 0 ${B.softTodayRing}px ${look.todayRing}` }
        : { borderWidth: PICKER_CHIP.border, borderColor: look.todayRing, borderStyle: 'dashed' };
  }
  const sinks = allowed && look?.kind === 'hard';
  // Size sits on a plain View: a function `style` on Pressable did not reach the
  // phone here (the cells stayed 24 px wide). The press sink reads `pressed`
  // from the children function instead.
  return (
    <View style={{ width: size, height: size, opacity: allowed ? 1 : B.pastOpacity }}>
      <Pressable
        disabled={!allowed}
        onPress={() => onPick(iso)}
        accessibilityRole="button"
        accessibilityState={{ selected: picked, disabled: !allowed }}
        accessibilityLabel={label}
        style={{ flex: 1 }}
      >
        {({ pressed }) => (
          <Animated.View
            className={cn('flex-1 items-center justify-center', !look && picked && 'bg-primary', !look && today && !picked && 'border border-primary')}
            style={[{ borderRadius: B.cellRadius }, box, pressed && sinks ? { marginLeft: B.pressPx, marginTop: B.pressPx, marginRight: -B.pressPx, marginBottom: -B.pressPx } : null, pop]}
          >
            <RNText
              className={cn(!look && (picked ? 'text-primary-foreground' : 'text-foreground'))}
              style={[
                picked ? face(look, B.daySize) : { fontFamily: 'Geist_600SemiBold', fontWeight: '600', fontSize: B.daySize },
                { fontVariant: ['tabular-nums'] },
                look ? { color: picked ? look.bandInk : look.ink } : null,
              ]}
            >
              {day}
            </RNText>
            {dot ? <View className={cn('absolute bottom-1 h-1 w-1 rounded-full', !look && (picked ? 'bg-primary-foreground' : 'bg-primary'))} style={look ? { backgroundColor: picked ? look.bandInk : look.ink } : undefined} /> : null}
          </Animated.View>
        )}
      </Pressable>
    </View>
  );
}

function ChipGrid({ look, items, onPick }: { look: PickerLook | null; items: { key: number; label: string; a11y: string; on: boolean; allowed: boolean }[]; onPick: (key: number) => void }) {
  const rows = [0, 1, 2, 3].map((r) => items.slice(r * 3, r * 3 + 3));
  return (
    <View style={{ gap: C.gap * 2 }}>
      {rows.map((r, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: C.gap * 2 }}>
          {r.map((it) => (
            <View key={it.key} style={{ flex: 1, alignItems: 'center', opacity: it.allowed ? 1 : C.pastOpacity }}>
              <PickerChip label={it.label} a11yLabel={it.a11y} disabled={!it.allowed} on={it.on} look={look} onPress={() => onPick(it.key)} />
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}
