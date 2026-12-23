// The calendar's Month view: a 6 x 7 grid where each day shows up to two of
// its items as small bars and a "+n" for the rest. Tapping a day picks it;
// the screen lists that day's agenda under the grid.
import * as React from 'react';
import { Pressable, View } from 'react-native';
import {
  monthGridDays,
  isSameLocalDay,
  type Appointment,
  type GoogleCalendarEventWithAttribution,
  type GroupEvent,
  useToday,
} from '@homeup/core';
import { Text, cn, haptics } from '@homeup/ui';
import { groupEventFillClasses } from './day-grid';
import { displayLocale } from '@homeup/core';
import { localDayKey, monthBarsByDay, type MonthBar } from './month-bars';

const WEEKDAY_LABELS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const SHOWN = 2;

const NO_BARS: MonthBar[] = [];

interface MonthViewProps {
  month: Date;
  selectedDay: Date;
  appointments: Appointment[];
  groupEvents: GroupEvent[];
  calendarEvents: GoogleCalendarEventWithAttribution[];
  /** Due to-dos count toward a day's "+n" but never take a bar. */
  taskCountFor: (day: Date) => number;
  onPressDay: (day: Date) => void;
}

// Memoised: picking a day re-renders the calendar screen, and the grid's
// bars and counts are worked out once per month and data change, not per
// cell on every render.
export const MonthView = React.memo(function MonthView({ month, selectedDay, appointments, groupEvents, calendarEvents, taskCountFor, onPressDay }: MonthViewProps) {
  useToday(); // the today mark moves on when the day turns
  const today = new Date();
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const days = React.useMemo(() => monthGridDays(month), [year, monthIndex]);
  const barsByDay = React.useMemo(
    () => monthBarsByDay(days, { calendarEvents, groupEvents, appointments }, groupEventFillClasses),
    [days, calendarEvents, groupEvents, appointments],
  );
  const tasksByDay = React.useMemo(() => new Map(days.map((d) => [localDayKey(d), taskCountFor(d)])), [days, taskCountFor]);

  return (
    <View className="px-2">
      <View className="flex-row">
        {WEEKDAY_LABELS.map((w, i) => (
          <View key={i} className="flex-1 items-center py-1">
            <Text className="text-[10px] font-medium text-muted-foreground">{w}</Text>
          </View>
        ))}
      </View>
      <View className="flex-row flex-wrap">
        {days.map((day) => {
          const inMonth = day.getMonth() === month.getMonth();
          const selected = isSameLocalDay(day, selectedDay);
          const isToday = isSameLocalDay(day, today);
          const key = localDayKey(day);
          const bars = barsByDay.get(key) ?? NO_BARS;
          const more = Math.max(0, bars.length - SHOWN) + (tasksByDay.get(key) ?? 0);
          return (
            <Pressable
              key={day.toDateString()}
              onPress={() => {
                if (!selected) haptics.select();
                onPressDay(day);
              }}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={`${day.toLocaleDateString(displayLocale(), { weekday: 'long', month: 'long', day: 'numeric' })}${
                bars.length ? `, ${bars.length} on` : ''
              }`}
              style={{ width: `${100 / 7}%`, height: 64 }}
              className={cn('gap-0.5 rounded-lg p-0.5', selected && 'bg-primary/15', !inMonth && 'opacity-40')}
            >
              <View
                className={cn(
                  'h-5 w-5 items-center justify-center self-center rounded-full border',
                  // Both sides set a CSS variable (border-border, shadow-none), so
                  // moving the pick onto or off today never makes NativeWind
                  // remount the ring (HOUP-678).
                  isToday && !selected ? 'border-border' : 'border-transparent shadow-none'
                )}
              >
                <Text
                  className={cn('text-xs font-semibold', selected ? 'text-primary' : 'text-foreground')}
                  style={{ fontVariant: ['tabular-nums'] }}
                >
                  {day.getDate()}
                </Text>
              </View>
              {bars.slice(0, SHOWN).map((bar) => (
                <View key={bar.key} className={cn('rounded-sm px-0.5', bar.className)}>
                  <Text numberOfLines={1} className="text-[8.5px] font-medium text-foreground">
                    {bar.title}
                  </Text>
                </View>
              ))}
              {more > 0 && <Text className="text-center text-[8.5px] text-muted-foreground">+{more}</Text>}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
});
