// Home care as gear that wears down (Guy's pick B, 2026-12-04). Each job has a
// wear bar: how far it is through its interval (core repeatWear). Three headline numbers come
// from the done log (kept on time, done this year, on time in a row), and a
// strip shows a year of upkeep, one cell a week. Both apps render these.
//
// The done log keeps the last CARE_LOG_MAX entries per job, from when a
// household started logging, so the numbers say "from what's logged".

import type { ScreenPanel } from '../../screen-panels';
import { addDaysISO, daysBetweenISO } from '../../date-utils';
import type { CareJob } from './home-care';

export { repeatWear as careWear, type Wear as CareWear } from '../../repeats';

/** The Care view's panels. The job list always shows. */
export const CARE_PANELS: ScreenPanel[] = [
  { id: 'kpis', label: 'Headline numbers' },
  { id: 'year', label: 'A year of upkeep' },
  { id: 'jobs', label: 'Jobs', keep: true },
];

/** A job done up to this many days after its due date still counts as on time. */
export const CARE_ON_TIME_GRACE_DAYS = 7;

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
