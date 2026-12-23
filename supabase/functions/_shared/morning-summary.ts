// The morning summary push (notify-morning-summary): when a person's push is
// due, and what it says. Pure, and imports only the other pure twins in
// _shared, so core's vitest suite checks it (packages/core/src/morning-summary.test.ts).
// Each person picks a time (user_settings.morning_summary_at, 07:30 by
// default) in their own time zone; the job runs every 15 minutes.
import { assigneesOf, type AssigneeFields } from "./assignees.ts";
import { addDaysISO, localDateTime } from "./bin-schedule.ts";
import { eventCoversDay, eventDays } from "./event-days.ts";
import { formatTaskTime, type PushPayload } from "./notify-plans.ts";

export const MORNING_SUMMARY_DEFAULT_AT = "07:30";
/** A run this long after the person's time still sends; later, the day is skipped. */
export const MORNING_SUMMARY_LATE_MINUTES = 120;
/** Overdue to-dos listed by name; past this the rest is a count, so the push stays under the 4 KB push limit. */
export const MORNING_SUMMARY_MAX_OVERDUE = 12;

export interface MorningSummarySettings {
  morning_summary?: boolean | null;
  morning_summary_at?: string | null;
  morning_summary_quiet?: boolean | null;
}

function minutesOf(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

/** The person's time as "HH:MM", or the default when unset or malformed. */
export function morningSummaryAt(settings: MorningSummarySettings | null | undefined): string {
  const at = settings?.morning_summary_at ?? "";
  return /^([01]\d|2[0-3]):[0-5]\d/.test(at) ? at.slice(0, 5) : MORNING_SUMMARY_DEFAULT_AT;
}

/**
 * The local date to send for, when the person's time has passed today (and
 * not by more than MORNING_SUMMARY_LATE_MINUTES), or null. On by default:
 * only an explicit false turns it off.
 */
export function morningSummaryDue(settings: MorningSummarySettings | null | undefined, now: Date, timeZone: string): string | null {
  if (settings?.morning_summary === false) return null;
  const local = localDateTime(now, timeZone);
  const late = minutesOf(local.time) - minutesOf(morningSummaryAt(settings));
  return late >= 0 && late <= MORNING_SUMMARY_LATE_MINUTES ? local.date : null;
}

export interface SummaryTask extends AssigneeFields {
  title: string;
  due_date: string;
  due_time?: string | null;
  private?: boolean | null;
  /** Waiting on someone since then (HOUP-837): never overdue while it waits. */
  waiting_since?: string | null;
}

/** The waiting rule of core isWaitingHeld, in the person's own time zone. */
function heldByWait(t: SummaryTask, _today: string, _timeZone: string): boolean {
  return !!t.waiting_since;
}

export interface SummaryEvent extends AssigneeFields {
  title: string;
  starts_at: string;
  ends_at?: string | null;
  is_all_day?: boolean | null;
  private?: boolean | null;
  created_by?: string | null;
}

/** A to-do goes in a person's summary when it is theirs, or nobody's and not "Just me". */
export function taskIsForReader(task: SummaryTask, userId: string): boolean {
  const who = assigneesOf(task);
  if (who.length > 0) return who.includes(userId);
  return !task.private;
}

/** A private event is its maker's; one with people on it is theirs; the rest are everyone's. */
export function eventIsForReader(event: SummaryEvent, userId: string): boolean {
  if (event.private) return event.created_by === userId;
  const who = assigneesOf(event);
  return who.length === 0 || who.includes(userId);
}

export interface MorningSummaryInput {
  userId: string;
  /** The person's local date. */
  today: string;
  timeZone: string;
  /** Open to-dos due up to tomorrow, overdue ones included. Filtered here. */
  tasks: readonly SummaryTask[];
  /** Events around today, ones under way included. Filtered here to the person's day. */
  events: readonly SummaryEvent[];
  /** Bins going out tonight, when it is this person's turn or there is no rotation. */
  bins?: { names: string; out: boolean } | null;
  dinner?: string | null;
  /** Birthdays and other days today, already without the ones kept from this person. */
  occasions?: readonly string[];
  weather?: string | null;
}

export interface MorningSummary {
  title: string;
  lines: string[];
  /** Nothing to do today: no to-dos, events, bins, dinner or occasions. Weather alone doesn't count. */
  quiet: boolean;
}

function capital(text: string): string {
  return text ? text[0].toUpperCase() + text.slice(1) : text;
}

/** An all-day event, or a later day of one that began before today: no clock to say. */
function runsAllDay(event: SummaryEvent, today: string, timeZone: string): boolean {
  return !!event.is_all_day || eventDays(event, timeZone).first < today;
}

function eventTime(event: SummaryEvent, today: string, timeZone: string): string {
  if (runsAllDay(event, today, timeZone)) return "All day";
  return formatTaskTime(localDateTime(new Date(event.starts_at), timeZone).time);
}

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** The plain summary: one line per thing, in the order the day runs. */
export function buildMorningSummary(input: MorningSummaryInput): MorningSummary {
  const { userId, today, timeZone } = input;
  const tomorrow = addDaysISO(today, 1);
  const mine = input.tasks.filter((t) => taskIsForReader(t, userId));
  const byTime = (a: SummaryTask, b: SummaryTask) =>
    a.due_date.localeCompare(b.due_date) || (a.due_time ?? "99").localeCompare(b.due_time ?? "99");
  const overdue = mine.filter((t) => t.due_date < today && !heldByWait(t, today, timeZone)).sort((a, b) => b.due_date.localeCompare(a.due_date));
  const due = mine.filter((t) => t.due_date === today).sort(byTime);
  const next = mine.filter((t) => t.due_date === tomorrow).sort(byTime);
  const events = input.events
    .filter((e) => eventIsForReader(e, userId) && eventCoversDay(e, today, timeZone))
    .sort((a, b) => Number(!runsAllDay(a, today, timeZone)) - Number(!runsAllDay(b, today, timeZone)) || a.starts_at.localeCompare(b.starts_at));
  const occasions = input.occasions ?? [];

  const lines: string[] = [];
  if (input.weather) lines.push(`Weather: ${input.weather}`);
  for (const o of occasions) lines.push(`Today: ${o}`);
  for (const e of events) lines.push(`${eventTime(e, today, timeZone)}: ${e.title}`);
  for (const t of due) lines.push(t.due_time ? `Due ${formatTaskTime(t.due_time)}: ${t.title}` : `Due: ${t.title}`);
  for (const t of overdue.slice(0, MORNING_SUMMARY_MAX_OVERDUE)) lines.push(`Overdue: ${t.title}`);
  if (overdue.length > MORNING_SUMMARY_MAX_OVERDUE) lines.push(`Overdue: ${overdue.length - MORNING_SUMMARY_MAX_OVERDUE} more`);
  if (input.bins) lines.push(`Tonight: ${input.bins.names}${input.bins.out ? ", already out" : " goes out"}`);
  if (input.dinner) lines.push(`Dinner: ${input.dinner}`);
  if (next.length) lines.push(`Tomorrow: ${next[0].title}${next.length > 1 ? ` and ${next.length - 1} more` : ""}`);

  const parts: string[] = [];
  if (occasions.length) parts.push(occasions.length === 1 ? occasions[0] : plural(occasions.length, "occasion"));
  if (events.length) parts.push(plural(events.length, "event"));
  if (due.length) parts.push(`${due.length} due`);
  if (overdue.length) parts.push(`${overdue.length} overdue`);
  if (input.bins && !input.bins.out) parts.push("bins tonight");
  const quiet = !occasions.length && !events.length && !due.length && !overdue.length && !input.bins && !input.dinner;

  if (quiet) {
    return {
      title: "Nothing due today",
      lines: input.weather ? [`${capital(input.weather)}. Enjoy the free day.`] : ["Enjoy the free day."],
      quiet,
    };
  }
  const title = parts.length ? `Today: ${parts.join(", ")}` : input.dinner ? `Tonight: ${input.dinner}` : "Your day";
  return { title, lines, quiet };
}

/** The push itself. A tap opens Home; one per person per day across devices. */
export function morningSummaryPush(userId: string, date: string, text: { title: string; lines: readonly string[] }): PushPayload {
  return {
    title: text.title,
    body: text.lines.join("\n"),
    url: "/",
    tag: `morning-${userId}-${date}`,
  };
}
