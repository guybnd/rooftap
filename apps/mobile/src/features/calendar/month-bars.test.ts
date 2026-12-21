// The Month view's bars, grouped once per grid, must match what the old
// per-cell filters gave: same days, same order, multi-day events on every
// day they span.
import { describe, expect, it } from 'vitest';
import {
  getEventsForDay,
  isSameLocalDay,
  monthGridDays,
  type Appointment,
  type GoogleCalendarEventWithAttribution,
  type GroupEvent,
} from '@homeup/core';
import { localDayKey, monthBarsByDay } from './month-bars';

const fill = (category: string) => `fill-${category}`;

const at = (y: number, m: number, d: number, h = 9) => new Date(y, m, d, h).toISOString();

const google = [
  { id: 'g1', title: 'Dentist', starts_at: at(2026, 11, 3, 10) },
  { id: 'g2', title: '', starts_at: at(2026, 11, 3, 23) },
  { id: 'g3', title: 'Late', starts_at: at(2026, 11, 31, 0) },
  { id: 'g4', title: 'Broken', starts_at: 'not a date' },
] as unknown as GoogleCalendarEventWithAttribution[];

const events = [
  { id: 'e1', title: 'Trip', category: 'travel', starts_at: at(2026, 11, 2), ends_at: at(2026, 11, 5) },
  { id: 'e2', title: 'Dinner', category: 'social', starts_at: at(2026, 11, 3, 19), ends_at: null },
  { id: 'e3', title: 'Over the month', category: 'general', starts_at: at(2026, 10, 28), ends_at: at(2026, 11, 1) },
] as unknown as GroupEvent[];

const viewings = [
  { id: 'a1', scheduled_at: at(2026, 11, 3, 12) },
  { id: 'a2', scheduled_at: at(2027, 0, 2, 12) },
] as unknown as Appointment[];

/** The old per-cell bars, as month-view.tsx built them. */
function oldBars(day: Date) {
  return [
    ...google
      .filter((ev) => isSameLocalDay(new Date(ev.starts_at), day))
      .map((ev) => ({ key: `g-${ev.id}`, title: ev.title || 'Untitled event', className: 'bg-secondary' })),
    ...getEventsForDay(events, day).map((ev) => ({ key: `e-${ev.id}`, title: ev.title, className: fill(ev.category) })),
    ...viewings
      .filter((a) => isSameLocalDay(new Date(a.scheduled_at), day))
      .map((a) => ({ key: `a-${a.id}`, title: 'Viewing', className: 'border border-border bg-card' })),
  ];
}

describe('monthBarsByDay', () => {
  it('gives every grid day the same bars as the per-cell filters', () => {
    const days = monthGridDays(new Date(2026, 11, 15));
    const byDay = monthBarsByDay(days, { calendarEvents: google, groupEvents: events, appointments: viewings }, fill);
    expect(byDay.size).toBe(42);
    for (const day of days) expect(byDay.get(localDayKey(day))).toEqual(oldBars(day));
  });

  it('shows a multi-day event on each day it spans and keeps list order on a busy day', () => {
    const days = monthGridDays(new Date(2026, 11, 15));
    const byDay = monthBarsByDay(days, { calendarEvents: google, groupEvents: events, appointments: viewings }, fill);
    expect(byDay.get(localDayKey(new Date(2026, 11, 3)))?.map((b) => b.key)).toEqual(['g-g1', 'g-g2', 'e-e1', 'e-e2', 'a-a1']);
    expect(byDay.get(localDayKey(new Date(2026, 11, 5)))?.map((b) => b.key)).toEqual(['e-e1']);
  });
});
