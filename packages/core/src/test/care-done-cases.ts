// What finishing a Home care job does to its next due date. The rule lives
// twice, in core careDonePatch and in the database's household_tasks_care_done
// (a ticked reminder), so both are tested with this one table:
// home-care.test.ts and apps/web reminders.contract.test.ts.
import type { CareUnit } from '../modules/home-care/home-care';

export interface CareDoneCase {
  name: string;
  job: { every_n: number; every_unit: CareUnit; season_month?: number; next_due: string; last_done?: string; remind_days_before?: number };
  /** Each finish in order: the day it is logged for, the date the job is then due, and the job's last done day. */
  finishes: readonly { on: string; next: string; last?: string }[];
}

const weekly = { every_n: 1, every_unit: 'week', remind_days_before: 7 } as const;
const gutters = { every_n: 1, every_unit: 'year', season_month: 11, remind_days_before: 14 } as const;

export const CARE_DONE_CASES: readonly CareDoneCase[] = [
  { name: 'done on the day', job: { ...weekly, next_due: '2026-10-23' }, finishes: [{ on: '2026-10-23', next: '2026-10-30' }] },
  { name: 'done late', job: { ...weekly, next_due: '2026-10-20' }, finishes: [{ on: '2026-10-23', next: '2026-10-30' }] },
  { name: 'done early once', job: { ...weekly, next_due: '2026-10-30' }, finishes: [{ on: '2026-10-23', next: '2026-11-06' }] },
  { name: 'done early once, a yearly job', job: { every_n: 1, every_unit: 'year', next_due: '2027-01-23' }, finishes: [{ on: '2026-01-23', next: '2028-01-23' }] },
  { name: 'done early once, a season job', job: { ...gutters, next_due: '2026-11-01' }, finishes: [{ on: '2026-10-23', next: '2027-11-01' }] },
  { name: 'done early once, at a short month', job: { every_n: 1, every_unit: 'month', next_due: '2027-02-28', last_done: '2026-12-31' }, finishes: [{ on: '2027-01-31', next: '2027-03-28' }] },
  {
    name: 'done early twice the same day',
    job: { ...weekly, next_due: '2026-10-30' },
    finishes: [{ on: '2026-10-23', next: '2026-11-06' }, { on: '2026-10-23', next: '2026-11-06' }],
  },
  {
    name: 'done on the day, twice',
    job: { ...weekly, next_due: '2026-10-23' },
    finishes: [{ on: '2026-10-23', next: '2026-10-30' }, { on: '2026-10-23', next: '2026-10-30' }, { on: '2026-10-23', next: '2026-10-30' }],
  },
  {
    name: 'done twice in the run-up, on different days',
    job: { ...gutters, next_due: '2026-11-01' },
    finishes: [{ on: '2026-10-10', next: '2027-11-01' }, { on: '2026-10-25', next: '2027-11-01' }],
  },
  {
    name: 'done early twice on different days, an interval job',
    job: { ...weekly, next_due: '2026-10-30' },
    finishes: [{ on: '2026-10-23', next: '2026-11-06' }, { on: '2026-10-25', next: '2026-11-06' }, { on: '2026-11-04', next: '2026-11-11' }],
  },
  {
    name: 'done late, then again in the same cycle',
    job: { ...gutters, next_due: '2026-11-01' },
    finishes: [{ on: '2026-12-10', next: '2027-11-01' }, { on: '2027-01-05', next: '2027-11-01' }, { on: '2027-10-05', next: '2028-11-01' }],
  },
  {
    name: 'an older finish logged after a newer one',
    job: { every_n: 1, every_unit: 'year', next_due: '2027-01-23', last_done: '2026-01-23' },
    finishes: [{ on: '2026-01-20', next: '2027-01-23', last: '2026-01-23' }],
  },
  {
    name: 'an older finish logged for a job never done, before its run-up',
    job: { every_n: 3, every_unit: 'month', next_due: '2027-01-23' },
    finishes: [{ on: '2026-10-10', next: '2027-01-23' }],
  },
  {
    name: 'an older finish logged for a season job long before its month',
    job: { ...gutters, next_due: '2027-11-01' },
    finishes: [{ on: '2027-01-05', next: '2027-11-01' }],
  },
  {
    name: 'an older finish logged while the job is overdue',
    job: { ...weekly, next_due: '2026-10-01' },
    finishes: [{ on: '2026-09-28', next: '2026-10-05' }],
  },
];
