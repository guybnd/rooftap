// What the web and phone screens of Home care share: labels, options, tones, prop
// types and small helpers. One copy, so a change lands on both
// (apps/web/src/lib/twin-code.test.ts keeps it so).
import { careDateLabel, careEveryLabel, type CareUnit, type CareJob } from './home-care';
import type { CareJobEdit } from './use-care-jobs';

export const CARE_WEAR_FILL_CLASS = { ok: 'bg-foreground/55', soon: 'bg-warning', overdue: 'bg-destructive' } as const;

export const CARE_UNIT_OPTIONS: { value: CareUnit; label: string }[] = [
  { value: 'day', label: 'Days' },
  { value: 'week', label: 'Weeks' },
  { value: 'month', label: 'Months' },
  { value: 'year', label: 'Years' },
];

export function blankCareJob(): CareJobEdit {
  return {
    title: '',
    area: 'other',
    room: null,
    every_n: 3,
    every_unit: 'month',
    season_month: null,
    next_due: null,
    assigned_to: null,
    remind: true,
    remind_days_before: 0,
    notes: null,
  };
}

export function careJobDraft(job: CareJob): CareJobEdit {
  const { title, area, room, every_n, every_unit, season_month, next_due, assigned_to, remind, remind_days_before, notes } = job;
  return { title, area, room, every_n, every_unit, season_month, next_due, assigned_to, remind, remind_days_before, notes };
}

export type CareMode = 'due' | 'seasons' | 'rooms';

export const CARE_MODES: { value: CareMode; label: string }[] = [
  { value: 'due', label: 'Due' },
  { value: 'seasons', label: 'Seasons' },
  { value: 'rooms', label: 'Rooms' },
];

/** A row's facts after its due date: the room, how often, and that it stays quiet. */
export function careJobFacts(job: CareJob, southern: boolean, showRoom: boolean): string {
  return [showRoom ? job.room : null, careEveryLabel(job, southern), job.remind ? null : 'no reminder'].filter(Boolean).join(' · ');
}

/** The facts of a job that is off the schedule. */
export function careOffFacts(job: CareJob, southern: boolean, today: string): string {
  return [job.room, careEveryLabel(job, southern), job.last_done ? `last done ${careDateLabel(job.last_done, today)}` : null].filter(Boolean).join(' · ');
}
