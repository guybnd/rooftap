// When a to-do sits in Google Calendar. Pure (imports only the other pure
// twins) so core's vitest suite can check it (packages/core/src/google-event-times.test.ts).
import { addDaysISO } from "./bin-schedule.ts";

export interface GoogleEventTime {
  dateTime?: string | null;
  date?: string | null;
  /** IANA zone for a naive (no-offset) `dateTime`, so Google resolves the wall clock and no UTC math happens here. */
  timeZone?: string;
}

export interface TodoTimes {
  due_date: string;
  due_time?: string | null;
}

export interface TodoTimeSettings {
  calendar_todo_mode?: string | null;
  calendar_todo_default_time?: string | null;
  calendar_todo_default_duration_minutes?: number | null;
}

/** A to-do with its own time takes half an hour. */
const TIMED_TODO_MINUTES = 30;

/**
 * `minutes` after a day's "HH:MM[:SS]", as Google's naive dateTime. Postgres
 * sends a time with its seconds, so only the hours and minutes are read.
 */
function wallClock(date: string, time: string, minutes: number): string {
  const [h, m] = time.split(":").map(Number);
  const total = h * 60 + m + minutes;
  const two = (n: number) => String(n).padStart(2, "0");
  return `${addDaysISO(date, Math.floor(total / 1440))}T${two(Math.floor((total % 1440) / 60))}:${two(total % 60)}:00`;
}

/**
 * Start and end of a to-do's event: at its own time, else as the person chose
 * (a block at their usual time, or all day; Google's end date is exclusive).
 */
export function todoEventTimes(
  todo: TodoTimes,
  settings: TodoTimeSettings | null | undefined,
  timeZone: string,
): { start: GoogleEventTime; end: GoogleEventTime } {
  const block = settings?.calendar_todo_mode === "timed_block";
  const time = todo.due_time || (block ? settings?.calendar_todo_default_time || "09:00" : null);
  if (!time) return { start: { date: todo.due_date }, end: { date: addDaysISO(todo.due_date, 1) } };
  const minutes = todo.due_time ? TIMED_TODO_MINUTES : (settings?.calendar_todo_default_duration_minutes ?? 30);
  return {
    start: { dateTime: wallClock(todo.due_date, time, 0), timeZone },
    end: { dateTime: wallClock(todo.due_date, time, minutes), timeZone },
  };
}

/**
 * A time as an update sends it. Google merges an update into the event it has,
 * so a to-do that gains or loses its time must clear the other kind.
 */
export function replacesTime(time: GoogleEventTime): GoogleEventTime {
  return { date: null, dateTime: null, ...time };
}
