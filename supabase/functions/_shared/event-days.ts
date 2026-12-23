// Which days an event covers: the twin of core's event-days.ts, which explains
// the rule (Edge Functions can't import core). core's event-days.test.ts checks
// that the two agree.
import { addDaysISO, localDateTime } from "./bin-schedule.ts";

export interface EventSpan {
  starts_at: string;
  ends_at?: string | null;
  is_all_day?: boolean | null;
}

const ALL_DAY_SHIFT_MS = 13.5 * 3_600_000;

/** The date an all-day instant stands for, in no zone. */
export function allDayDate(iso: string): string {
  return localDateTime(new Date(new Date(iso).getTime() + ALL_DAY_SHIFT_MS), "UTC").date;
}

/** The first and last day (YYYY-MM-DD, both included) an event covers in `timeZone`. */
export function eventDays(ev: EventSpan, timeZone: string): { first: string; last: string } {
  if (ev.is_all_day) {
    const first = allDayDate(ev.starts_at);
    const last = ev.ends_at ? addDaysISO(allDayDate(ev.ends_at), -1) : first;
    return { first, last: last > first ? last : first };
  }
  const start = new Date(ev.starts_at);
  const first = localDateTime(start, timeZone).date;
  const end = ev.ends_at ? new Date(ev.ends_at) : start;
  if (!(end.getTime() > start.getTime())) return { first, last: first };
  return { first, last: localDateTime(new Date(end.getTime() - 1), timeZone).date };
}

/** Does the event cover this day (YYYY-MM-DD)? */
export function eventCoversDay(ev: EventSpan, day: string, timeZone: string): boolean {
  const { first, last } = eventDays(ev, timeZone);
  return first <= day && day <= last;
}
