// Things that come round: a home care job every three months, a checkup every
// year. When the next one is due, what a finish does to that date, how it reads
// and how far through its interval it is. Pure helpers, one copy for every
// module that has such a thing (Home care, Health).
//
// The database applies the same rules when a reminder is ticked
// (household_tasks_care_done, care_done_next); test/care-done-cases.ts holds
// all of them to one table.

import { addDaysISO, daysBetweenISO } from './date-utils';
import { formatDate } from './locale';

export type IntervalUnit = 'day' | 'week' | 'month' | 'year';

export interface Repeat {
  /** Every `every_n` `every_unit`s. Ignored while season_month is set. */
  every_n: number;
  every_unit: IntervalUnit;
  /** Once a year in this month (1-12). */
  season_month?: number | null;
}

/** A repeat with its dates, YYYY-MM-DD. */
export interface RepeatDates extends Repeat {
  next_due: string | null;
  last_done: string | null;
}

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function monthShort(month: number): string {
  return MONTH_SHORT[(month - 1 + 12) % 12];
}

// ── Dates ───────────────────────────────────────────────────────────────────

/** Year, month (1-12) and day of a YYYY-MM-DD. */
export function isoDayParts(iso: string): [number, number, number] {
  const [y, m, d] = iso.split('-').map(Number);
  return [y, m, d];
}

export function isoDay(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Add whole months, clamping the day to the target month's length (Jan 31 + 1 month = Feb 28). */
export function addMonthsISO(dateISO: string, months: number): string {
  const [y, m, d] = isoDayParts(dateISO);
  const total = y * 12 + (m - 1) + months;
  const ty = Math.floor(total / 12);
  const tm = (total % 12) + 1;
  const last = new Date(ty, tm, 0).getDate();
  return isoDay(ty, tm, Math.min(d, last));
}

/** One interval on from a date. */
export function addIntervalISO(dateISO: string, n: number, unit: IntervalUnit): string {
  const k = Math.max(1, Math.round(n));
  if (unit === 'day') return addDaysISO(dateISO, k);
  if (unit === 'week') return addDaysISO(dateISO, k * 7);
  if (unit === 'month') return addMonthsISO(dateISO, k);
  return addMonthsISO(dateISO, k * 12);
}

/** The first day of `month` that falls after `afterISO`. */
export function nextMonthStartAfter(month: number, afterISO: string): string {
  const [y] = isoDayParts(afterISO);
  let candidate = isoDay(y, month, 1);
  while (candidate <= afterISO) candidate = addMonthsISO(candidate, 12);
  return candidate;
}

/**
 * When something is next due after it was done on `doneISO`: one interval on from
 * that day, or the next start of its season month. The database trigger in
 * 20261023090000_home_care.sql applies the same rule.
 */
export function nextDueAfter(item: Repeat, doneISO: string): string {
  if (item.season_month) return nextMonthStartAfter(item.season_month, doneISO);
  return addIntervalISO(doneISO, item.every_n, item.every_unit);
}

// ── Labels ──────────────────────────────────────────────────────────────────

const UNIT_WORD: Record<IntervalUnit, [string, string]> = {
  day: ['day', 'days'],
  week: ['week', 'weeks'],
  month: ['month', 'months'],
  year: ['year', 'years'],
};

/** "every 3 months", and "yearly" for once each. */
export function repeatLabel(repeat: Repeat): string {
  const n = Math.max(1, Math.round(repeat.every_n));
  if (n === 1) return { day: 'daily', week: 'weekly', month: 'monthly', year: 'yearly' }[repeat.every_unit];
  return `every ${n} ${UNIT_WORD[repeat.every_unit][1]}`;
}

/** "every year", "every 6 months": as a person says it, also for one. */
export function repeatEveryLabel(repeat: Repeat): string {
  return Math.round(repeat.every_n) <= 1 ? `every ${UNIT_WORD[repeat.every_unit][0]}` : repeatLabel(repeat);
}

export const INTERVAL_UNIT_OPTIONS: { value: IntervalUnit; label: string }[] = [
  { value: 'day', label: 'Days' },
  { value: 'week', label: 'Weeks' },
  { value: 'month', label: 'Months' },
  { value: 'year', label: 'Years' },
];

/** How far into another year a date still reads by its day: "11 Jan", seen in December, can only be the next one. */
const DAY_LABEL_DAYS = 92;

/** "12 Nov" this year or within three months, "Mar 2027" further off in another year. */
export function intervalDateLabel(dateISO: string, todayISO: string): string {
  const [y, m, d] = isoDayParts(dateISO);
  const near = Math.abs(daysBetweenISO(todayISO, dateISO)) <= DAY_LABEL_DAYS;
  return near || y === isoDayParts(todayISO)[0] ? `${d} ${monthShort(m)}` : `${monthShort(m)} ${y}`;
}

export type RepeatDueTone = 'overdue' | 'soon' | 'later';

export interface RepeatDue {
  tone: RepeatDueTone;
  /** "1 week overdue", "Friday", "12 Nov", "Dec". */
  text: string;
}

/** Days ahead that count as "due soon". */
export const REPEAT_SOON_DAYS = 14;

export function repeatDue(item: Pick<RepeatDates, 'next_due' | 'season_month'>, todayISO: string): RepeatDue | null {
  if (!item.next_due) return null;
  const diff = daysBetweenISO(todayISO, item.next_due);
  if (diff < 0) {
    const days = -diff;
    if (days < 7) return { tone: 'overdue', text: `${days} ${days === 1 ? 'day' : 'days'} overdue` };
    if (days < 60) {
      const w = Math.floor(days / 7);
      return { tone: 'overdue', text: `${w} ${w === 1 ? 'week' : 'weeks'} overdue` };
    }
    const mo = Math.floor(days / 30);
    return { tone: 'overdue', text: `${mo} months overdue` };
  }
  const [y, m, d] = isoDayParts(item.next_due);
  const date = new Date(y, m - 1, d);
  const tone: RepeatDueTone = diff <= REPEAT_SOON_DAYS ? 'soon' : 'later';
  if (diff === 0) return { tone, text: 'Today' };
  if (diff === 1) return { tone, text: 'Tomorrow' };
  if (diff < 7) return { tone, text: formatDate(date, { weekday: 'long' }) };
  const [ty] = isoDayParts(todayISO);
  // A season job is due across its month, so it reads as the month.
  if (item.season_month && d === 1) {
    return { tone, text: y === ty ? monthShort(m) : `${monthShort(m)} ${y}` };
  }
  return { tone, text: intervalDateLabel(item.next_due, todayISO) };
}

// ── Finishing ───────────────────────────────────────────────────────────────

/** Keep the history short: it is for "last done" and an undo, not an audit trail. */
export const REPEAT_LOG_MAX = 20;

/**
 * Where the run-up to a due date starts: one interval before it. A season job
 * comes once a year, so for it that is the season before its month.
 */
function leadUpStart(item: Repeat, dueISO: string): string {
  if (item.season_month) return addMonthsISO(dueISO, -3);
  const n = Math.max(1, Math.round(item.every_n));
  if (item.every_unit === 'day') return addDaysISO(dueISO, -n);
  if (item.every_unit === 'week') return addDaysISO(dueISO, -n * 7);
  return addMonthsISO(dueISO, item.every_unit === 'year' ? -n * 12 : -n);
}

/**
 * What a finish on `doneISO` does to the dates. Done early, the next date from
 * that day can be the one just finished: the first finish in its run-up moves
 * to the one after. A second finish, or one logged for an earlier day, leaves
 * the date alone, so a cycle is never skipped.
 */
export function repeatDone(item: RepeatDates, doneISO: string): { last_done: string; next_due: string } {
  const { last_done: last, next_due: due } = item;
  let next = nextDueAfter(item, doneISO);
  if (due && next <= due) {
    const leadUp = leadUpStart(item, due);
    next = doneISO >= leadUp && !(last && last >= leadUp) ? nextDueAfter(item, due) : due;
  }
  return { last_done: last && last > doneISO ? last : doneISO, next_due: next };
}

// ── Wear ────────────────────────────────────────────────────────────────────

export type WearTone = 'ok' | 'soon' | 'overdue';

export interface Wear {
  /** 0 to 1: how far through its interval. 1 when due or overdue. */
  worn: number;
  tone: WearTone;
}

/**
 * How far something is through its interval. It starts at its last done date, or
 * one interval before it is due when it has never been done. Null when it has
 * no due date.
 */
export function repeatWear(item: RepeatDates, todayISO: string): Wear | null {
  if (!item.next_due) return null;
  const left = daysBetweenISO(todayISO, item.next_due);
  const tone: WearTone = left < 0 ? 'overdue' : left <= REPEAT_SOON_DAYS ? 'soon' : 'ok';
  if (left <= 0) return { worn: 1, tone };
  // A season job comes round once a year; any other comes round each interval.
  const start =
    item.last_done && item.last_done < item.next_due
      ? item.last_done
      : item.season_month
        ? addDaysISO(item.next_due, -365)
        : backOneInterval(item.next_due, item.every_n, item.every_unit);
  const span = Math.max(1, daysBetweenISO(start, item.next_due));
  const worn = Math.min(1, Math.max(0, (span - left) / span));
  return { worn, tone };
}

function backOneInterval(dueISO: string, n: number, unit: IntervalUnit): string {
  // addIntervalISO goes forward; step back by the same number of days.
  const ahead = addIntervalISO(dueISO, n, unit);
  return addDaysISO(dueISO, -daysBetweenISO(dueISO, ahead));
}

/** The same bar for a count on its way to a target (HeroItem's module.progress). */
export const progressWear = ({ done, total }: { done: number; total: number }): Wear => ({ worn: total ? Math.min(1, done / total) : 0, tone: 'ok' });

/** The bar's fill by tone: neutral ink, and a status hue only when it asks for something (Hearth H2). */
export const WEAR_FILL_CLASS = { ok: 'bg-foreground/55', soon: 'bg-warning', overdue: 'bg-destructive' } as const;
