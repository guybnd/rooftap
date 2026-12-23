// The one rule for which days an event covers, for the calendar, Home, the
// meal plan and the Assistant's tools. The push functions keep a twin
// (supabase/functions/_shared/event-days.ts, checked by event-days.test.ts).
//
// An all-day event is a calendar date, the same one for everyone, so no time
// zone moves it. It is stored as an instant though: household events at their
// maker's local midnight, Google's at UTC midnight. Both read back as their
// date by adding 13.5 hours and taking the UTC day, which holds for every
// midnight from UTC-10 to UTC+13. Its end is the midnight after its last day.
//
// A timed event covers the days it touches on the reader's clock. An end at
// exactly midnight doesn't touch the day that starts there.
import { addDaysISO, toISODate } from './date-utils';
import { utcDayKey, zonedDateTime } from './locale';

export interface EventSpan {
  starts_at: string;
  ends_at?: string | null;
  is_all_day?: boolean | null;
}

const ALL_DAY_SHIFT_MS = 13.5 * 3_600_000;

/** The date an all-day instant stands for, in no zone. */
export function allDayDate(iso: string): string {
  return utcDayKey(new Date(new Date(iso).getTime() + ALL_DAY_SHIFT_MS));
}

/** The first and last day (YYYY-MM-DD, both included) an event covers, in `timeZone` or the device's own zone. */
export function eventDays(ev: EventSpan, timeZone?: string): { first: string; last: string } {
  if (ev.is_all_day) {
    const first = allDayDate(ev.starts_at);
    const last = ev.ends_at ? addDaysISO(allDayDate(ev.ends_at), -1) : first;
    return { first, last: last > first ? last : first };
  }
  const dayOf = (at: Date) => (timeZone ? zonedDateTime(at, timeZone).date : toISODate(at));
  const start = new Date(ev.starts_at);
  const first = dayOf(start);
  const end = ev.ends_at ? new Date(ev.ends_at) : start;
  if (!(end.getTime() > start.getTime())) return { first, last: first };
  return { first, last: dayOf(new Date(end.getTime() - 1)) };
}

/** Does the event cover this day (YYYY-MM-DD)? */
export function eventCoversDay(ev: EventSpan, day: string, timeZone?: string): boolean {
  const { first, last } = eventDays(ev, timeZone);
  return first <= day && day <= last;
}
