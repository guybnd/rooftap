// Home care as gear that wears down (Guy's pick B, 2026-12-04). Each job has a
// wear bar: how far it is through its interval. Three headline numbers come
// from the done log (kept on time, done this year, on time in a row), and a
// strip shows a year of upkeep, one cell a week. Both apps render these.
//
// The done log keeps the last CARE_LOG_MAX entries per job, from when a
// household started logging, so the numbers say "from what's logged".

import type { ScreenPanel } from '../../screen-panels';
import { addDaysISO, daysBetweenISO } from '../../date-utils';
import { CARE_SOON_DAYS, addIntervalISO, type CareJob } from './home-care';

/** The Care view's panels. The job list always shows. */
export const CARE_PANELS: ScreenPanel[] = [
  { id: 'kpis', label: 'Headline numbers' },
  { id: 'year', label: 'A year of upkeep' },
  { id: 'jobs', label: 'Jobs', keep: true },
];

/** A job done up to this many days after its due date still counts as on time. */
export const CARE_ON_TIME_GRACE_DAYS = 7;

export type CareWearTone = 'ok' | 'soon' | 'overdue';

export interface CareWear {
  /** 0 to 1: how far through its interval. 1 when due or overdue. */
  worn: number;
  tone: CareWearTone;
}

/**
 * How far a job is through its interval. It starts at its last done date, or
 * one interval before it is due when it has never been done. Null when it has
 * no due date.
 */
export function careWear(job: Pick<CareJob, 'next_due' | 'last_done' | 'every_n' | 'every_unit' | 'season_month'>, todayISO: string): CareWear | null {
  if (!job.next_due) return null;
  const left = daysBetweenISO(todayISO, job.next_due);
  const tone: CareWearTone = left < 0 ? 'overdue' : left <= CARE_SOON_DAYS ? 'soon' : 'ok';
  if (left <= 0) return { worn: 1, tone };
  // A season job comes round once a year; any other comes round each interval.
  const start =
    job.last_done && job.last_done < job.next_due
      ? job.last_done
      : job.season_month
        ? addDaysISO(job.next_due, -365)
        : backOneInterval(job.next_due, job.every_n, job.every_unit);
  const span = Math.max(1, daysBetweenISO(start, job.next_due));
  const worn = Math.min(1, Math.max(0, (span - left) / span));
  return { worn, tone };
}

function backOneInterval(dueISO: string, n: number, unit: CareJob['every_unit']): string {
  // addIntervalISO goes forward; step back by the same number of days.
  const ahead = addIntervalISO(dueISO, n, unit);
  return addDaysISO(dueISO, -daysBetweenISO(dueISO, ahead));
}

interface Done {
  on: string;
  by: string | null;
  onTime: boolean | null;
}

function doneEntries(jobs: readonly CareJob[]): Done[] {
  const out: Done[] = [];
  for (const j of jobs) {
    if (j.deleted) continue;
    for (const e of j.done_log ?? []) {
      out.push({ on: e.on, by: e.by, onTime: e.prev_due ? daysBetweenISO(e.prev_due, e.on) <= CARE_ON_TIME_GRACE_DAYS : null });
    }
  }
  return out.sort((a, b) => (a.on < b.on ? -1 : a.on > b.on ? 1 : 0));
}

export interface CareKpis {
  /** Share of the last 12 months' logged jobs done on time, 0 to 100. Null with nothing logged. */
  onTimePercent: number | null;
  /** Jobs logged as done in the last 12 months. */
  doneThisYear: number;
  /** Who did them, most first. `by` is a user id, or null when not known. */
  doneBy: { by: string | null; count: number }[];
  /** Jobs done on time in a row, newest back. */
  streak: number;
}

export function careKpis(jobs: readonly CareJob[], todayISO: string): CareKpis {
  const from = addDaysISO(todayISO, -365);
  const all = doneEntries(jobs);
  const year = all.filter((d) => d.on > from && d.on <= todayISO);
  const judged = year.filter((d) => d.onTime != null);
  const by = new Map<string | null, number>();
  for (const d of year) by.set(d.by, (by.get(d.by) ?? 0) + 1);
  let streak = 0;
  for (let i = all.length - 1; i >= 0; i--) {
    const t = all[i].onTime;
    if (t == null) continue;
    if (!t) break;
    streak++;
  }
  return {
    onTimePercent: judged.length ? Math.round((judged.filter((d) => d.onTime).length / judged.length) * 100) : null,
    doneThisYear: year.length,
    doneBy: [...by.entries()].map(([b, count]) => ({ by: b, count })).sort((a, b) => b.count - a.count),
    streak,
  };
}

/** Jobs done each week over the last 52 weeks, oldest first; the last week ends today. */
export function careYearStrip(jobs: readonly CareJob[], todayISO: string): { weeks: number[]; from: string } {
  const weeks = Array.from({ length: 52 }, () => 0);
  const from = addDaysISO(todayISO, -52 * 7 + 1);
  for (const d of doneEntries(jobs)) {
    if (d.on < from || d.on > todayISO) continue;
    const w = Math.floor(daysBetweenISO(from, d.on) / 7);
    weeks[Math.min(51, Math.max(0, w))]++;
  }
  return { weeks, from };
}
