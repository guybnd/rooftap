import { localDateTime } from "@homeup/core";
import { zoneOffsetMinutes } from "@/lib/cost-month-server";

// Event times for the Assistant, in the person's time zone. Events are stored
// as UTC instants: left to convert "2026-12-08T05:30:00Z" itself, the model
// read a 4:30 PM Sydney swim as Monday morning and a Tuesday 9 AM plumber as
// Monday. So every event row also carries its local day and time, and a time
// the model writes without an offset means the person's own wall clock.

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** The weekday of a YYYY-MM-DD date. */
export function weekdayOf(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

/** The instant a wall-clock date and time ("2026-12-09", "16:30") falls on in `timeZone`. */
export function zonedInstant(date: string, time: string, timeZone: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  const [h, min] = time.split(":").map(Number);
  const wall = Date.UTC(y, m - 1, d, h, min);
  // The zone's offset at the guess, then again at the result for days the clocks change.
  let at = wall + zoneOffsetMinutes(timeZone, new Date(wall)) * 60_000;
  at = wall + zoneOffsetMinutes(timeZone, new Date(at)) * 60_000;
  return new Date(at);
}

/** An event's start and end as the person's own day and clock: what the Assistant should say. */
export function localEventTimes(
  e: { starts_at: string; ends_at?: string | null; is_all_day?: boolean | null },
  timeZone: string,
): Record<string, string> {
  const start = localDateTime(e.starts_at, timeZone);
  if (e.is_all_day) return { local_date: start.date, weekday: weekdayOf(start.date) };
  const out: Record<string, string> = { local_date: start.date, weekday: weekdayOf(start.date), local_start: start.time };
  if (e.ends_at) {
    const end = localDateTime(e.ends_at, timeZone);
    out.local_end = end.date === start.date ? end.time : `${end.date} ${end.time}`;
  }
  return out;
}

const HAS_ZONE = /(Z|[+-]\d{2}:?\d{2})$/i;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const LOCAL = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(:\d{2}(\.\d+)?)?$/;

/**
 * A time the model gave for starts_at or ends_at, as the UTC instant to store.
 * With an offset or Z it is kept as given. Without one it is the person's
 * wall clock, and a bare date is local midnight, as the apps store all-day events.
 */
export function eventInstant(value: string, timeZone: string): string {
  const v = value.trim();
  if (HAS_ZONE.test(v)) return v;
  if (DATE_ONLY.test(v)) return zonedInstant(v, "00:00", timeZone).toISOString();
  const m = LOCAL.exec(v);
  if (m) {
    const at = zonedInstant(m[1], m[2], timeZone);
    if (m[3]) at.setUTCSeconds(Number(m[3].slice(1, 3)));
    return at.toISOString();
  }
  return v;
}
