// The Month view's bars, worked out once for the whole grid instead of once
// per day cell on every render. Google events and viewings are grouped by
// their local start day in one pass each; group events go through core's
// getEventsForDay per day, so a multi-day event shows on every day it spans.
import {
  getEventsForDay,
  type Appointment,
  type GoogleCalendarEventWithAttribution,
  type GroupEvent,
} from '@homeup/core';

export type MonthBar = { key: string; title: string; className: string };

/** A local day's key: the same calendar day as isSameLocalDay compares. */
export function localDayKey(day: Date): string {
  return day.toDateString();
}

function groupByLocalDay<T>(items: readonly T[], when: (item: T) => string): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const item of items) {
    const key = localDayKey(new Date(when(item)));
    const list = out.get(key);
    if (list) list.push(item);
    else out.set(key, [item]);
  }
  return out;
}

/**
 * Each grid day's bars, by localDayKey: Google events, then group events,
 * then viewings, each in its list's order.
 */
export function monthBarsByDay(
  days: readonly Date[],
  input: {
    calendarEvents: readonly GoogleCalendarEventWithAttribution[];
    groupEvents: GroupEvent[];
    appointments: readonly Appointment[];
  },
  eventFill: (category: GroupEvent['category']) => string,
): Map<string, MonthBar[]> {
  const google = groupByLocalDay(input.calendarEvents, (ev) => ev.starts_at);
  const viewings = groupByLocalDay(input.appointments, (a) => a.scheduled_at);
  const out = new Map<string, MonthBar[]>();
  for (const day of days) {
    const key = localDayKey(day);
    out.set(key, [
      ...(google.get(key) ?? []).map((ev) => ({ key: `g-${ev.id}`, title: ev.title || 'Untitled event', className: 'bg-secondary' })),
      ...getEventsForDay(input.groupEvents, day).map((ev) => ({
        key: `e-${ev.id}`,
        title: ev.title,
        className: eventFill(ev.category),
      })),
      ...(viewings.get(key) ?? []).map((a) => ({ key: `a-${a.id}`, title: 'Viewing', className: 'border border-border bg-card' })),
    ]);
  }
  return out;
}
