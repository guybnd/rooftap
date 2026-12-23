import { addDaysISO, daysBetweenISO, EVENT_DEFAULT_MINUTES, eventDays, localDateTime, withEventStart, type EventSpan, type EventTiming } from "@homeup/core";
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
  if (e.is_all_day) {
    const { first, last } = eventDays(e, timeZone);
    return { local_date: first, weekday: weekdayOf(first), ...(last > first ? { local_end_date: last } : {}) };
  }
  const start = localDateTime(e.starts_at, timeZone);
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

/**
 * An all-day event's start or end as the apps store it: local midnight, the
 * end being the midnight after its last day. The model gives a date (the
 * first or last day covered) or hands a stored instant back.
 */
export function allDayInstant(value: string, timeZone: string, end = false): string {
  const v = value.trim();
  const zoned = HAS_ZONE.test(v);
  const utcMidnight = /T00:00(:00(\.0+)?)?Z$/i.test(v);
  const local = zoned && !utcMidnight ? localDateTime(v, timeZone) : { date: v.slice(0, 10), time: "" };
  // A stored end is already the midnight after the last day.
  const exclusive = zoned && (utcMidnight || local.time === "00:00");
  return zonedInstant(end && !exclusive ? addDaysISO(local.date, 1) : local.date, "00:00", timeZone).toISOString();
}

/** The times an event tool was given; a field left out was not asked for. */
export interface AskedTimes {
  starts_at?: string;
  ends_at?: string | null;
  is_all_day?: boolean;
}

type StoredTimes = { starts_at: string; ends_at: string | null; is_all_day: boolean };

/** A timed event's times as the calendar's form holds them, on the person's clock. */
function formTiming(e: EventSpan, timeZone: string): EventTiming {
  const start = localDateTime(e.starts_at, timeZone);
  const end = e.ends_at ? localDateTime(e.ends_at, timeZone) : null;
  return { start_date: start.date, start_time: start.time, end_date: end?.date ?? "", end_time: end?.time ?? "", is_all_day: false };
}

/** Where an event's end goes when its start or its all-day switch changes: it stays as long as it was. */
function movedEnd(event: EventSpan, to: Omit<StoredTimes, "ends_at">, timeZone: string): string | null {
  if (!event.ends_at) return null;
  if (to.is_all_day) {
    const { first, last } = eventDays(event, timeZone);
    const start = eventDays(to, timeZone).first;
    return allDayInstant(addDaysISO(last, daysBetweenISO(first, start)), timeZone, true);
  }
  // Its old end was a midnight, which says nothing about how long the timed one is.
  if (event.is_all_day) return null;
  const start = localDateTime(to.starts_at, timeZone);
  const moved = withEventStart(formTiming(event, timeZone), start.date, start.time);
  return eventInstant(`${moved.end_date}T${moved.end_time}`, timeZone);
}

/**
 * The times to store for a new event (`event` null) or a changed one, by the
 * form's own rules: a new start carries the end along (core withEventStart),
 * so a moved event stays as long as it was. A date alone makes a new event
 * all day; an event with a time keeps its time on the new date.
 */
export function plannedEventTimes(event: EventSpan | null, asked: AskedTimes, timeZone: string): StoredTimes | { error: string } {
  const is_all_day = asked.is_all_day ?? event?.is_all_day ?? DATE_ONLY.test(asked.starts_at?.trim() ?? "");
  const turned = !!event && is_all_day !== !!event.is_all_day;
  let starts_at = event?.starts_at ?? "";
  if (asked.starts_at) {
    const day = asked.starts_at.trim();
    const sameClock = event && !turned && !is_all_day && DATE_ONLY.test(day);
    const start = sameClock ? `${day}T${localDateTime(event.starts_at, timeZone).time}` : asked.starts_at;
    starts_at = is_all_day ? allDayInstant(start, timeZone) : eventInstant(start, timeZone);
  } else if (turned && is_all_day) starts_at = allDayInstant(starts_at, timeZone);

  let ends_at = event?.ends_at ?? null;
  if (asked.ends_at) ends_at = is_all_day ? allDayInstant(asked.ends_at, timeZone, true) : eventInstant(asked.ends_at, timeZone);
  else if (asked.ends_at === null) ends_at = null;
  else if (event && (asked.starts_at || turned)) ends_at = movedEnd(event, { starts_at, is_all_day }, timeZone);

  if (ends_at && Date.parse(ends_at) < Date.parse(starts_at)) {
    // An end the model asked for is a mistake it can fix; a wrong one left over from before goes.
    if (asked.ends_at) return { error: "ends_at is before starts_at. Send both times, or leave ends_at out." };
    ends_at = null;
  }
  return { starts_at, ends_at, is_all_day };
}

interface EventQuery<Q> {
  or(filters: string): Q;
  lt(column: string, value: string): Q;
}

/**
 * Narrows an events query to those that can touch the days `from` to `to`
 * (both included) in any time zone, ones already under way included. A day
 * wide on either side: keep the exact ones with eventDays afterwards.
 */
export function eventsTouching<Q extends EventQuery<Q>>(q: Q, from: string, to: string): Q {
  const start = `${addDaysISO(from, -1)}T00:00:00Z`;
  return q.or(`starts_at.gte.${start},ends_at.gte.${start}`).lt("starts_at", `${addDaysISO(to, 2)}T00:00:00Z`);
}

/** Has the event finished? A timed one with no end counts as an hour, as the calendar's form gives it. */
export function eventOver(e: EventSpan, now: Date, timeZone: string): boolean {
  if (e.is_all_day) return eventDays(e, timeZone).last < localDateTime(now.toISOString(), timeZone).date;
  const end = e.ends_at ? Date.parse(e.ends_at) : Date.parse(e.starts_at) + EVENT_DEFAULT_MINUTES * 60_000;
  return end <= now.getTime();
}
