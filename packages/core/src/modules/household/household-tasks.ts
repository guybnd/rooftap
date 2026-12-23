// HOUP-81: pure household-task derivation shared by apps/web/src/app/tasks
// (via moving-tasks.ts's re-export) and apps/mobile/src/app/tasks. Extracted
// from apps/web/src/app/tasks/page.tsx. Finishing and reopening a task live in
// finish-task.ts.

import { addDaysISO, taskSnoozePatch, todayISO, type TaskSnooze } from '../../date-utils';
import type { HouseholdTask } from '../../types';
import { isWaiting, sortByWaited } from '../../waiting-on';

/**
 * What a new due date does to the day a repeating task counts from. A snooze
 * keeps the day the repeat gave, so the next one still lands on the usual
 * day; a date picked by hand starts the rhythm again from there. Empty when
 * the row has no repeat_anchor (an older server).
 */
export function repeatAnchorPatch(
  task: HouseholdTask,
  dueDate: string | null,
  how: 'snoozed' | 'picked',
): Pick<HouseholdTask, 'repeat_anchor'> | Record<string, never> {
  if (!('repeat_anchor' in task) || dueDate === task.due_date) return {};
  if (how === 'picked') return task.repeat_anchor ? { repeat_anchor: null } : {};
  if (!task.repeat_rule && !task.recurrence_days) return {};
  return { repeat_anchor: task.repeat_anchor ?? task.due_date };
}

/** The whole patch a snooze writes to a task: its new date or time, and the anchor above. */
export function snoozeTaskPatch(task: HouseholdTask, dur: TaskSnooze, today?: string): Partial<HouseholdTask> {
  const patch = taskSnoozePatch(task, dur, today);
  return patch.due_date === undefined ? patch : { ...patch, ...repeatAnchorPatch(task, patch.due_date, 'snoozed') };
}

/** A task row's inline-editable fields (title, due date, notes). */
export type TaskEditableField = 'title' | 'due_date' | 'notes';

/**
 * The patch an inline edit of one task field writes, or null when the edit is
 * a no-op (an empty title). An empty due date or notes clears the field.
 * Hand-setting the due date of a moving-template task (offset-based)
 * detaches it from the template, so it's never re-flagged as out of sync with
 * the move-in date; a reminder task (no offset) keeps its template_key so its
 * origin backlink survives. Shared by every native TaskRow owner (the Tasks
 * screen, the capture sheet's search results); web's TaskRow applies the
 * same rule inside the row.
 */
export function taskFieldPatch(task: HouseholdTask, field: TaskEditableField, value: string): Partial<HouseholdTask> | null {
  if (field === 'title') {
    const title = value.trim();
    return title ? { title } : null;
  }
  if (field === 'due_date') {
    const patch: Partial<HouseholdTask> = { due_date: value || null };
    if (task.template_key && task.offset_days != null) {
      patch.template_key = null;
      patch.offset_days = null;
    }
    return { ...patch, ...repeatAnchorPatch(task, patch.due_date!, 'picked') };
  }
  return { notes: value.trim() || null };
}

/**
 * A waiting to-do sits in Waiting on others, out of the overdue count, until
 * a follow-up due date set on or after the day the wait began has passed
 * (HOUP-837). Dates are the person's local days.
 */
export function isWaitingHeld(t: Pick<HouseholdTask, 'due_date' | 'waiting_since'>, today: string = todayISO()): boolean {
  // As the mock (pick 3 B): a waiting to-do is never late; its date reads
  // "Was due Dec 5". It turns late again once Waiting on is cleared.
  void today;
  return isWaiting(t);
}

/** Whether an open to-do counts as overdue: past its due day and not held by a wait. Home, the agenda and the list all use this. */
export function isTaskOverdue(t: Pick<HouseholdTask, 'done' | 'due_date' | 'waiting_since'>, today: string = todayISO()): boolean {
  return !t.done && !!t.due_date && t.due_date < today && !isWaitingHeld(t, today);
}

export interface HouseholdTaskBuckets {
  /** Waiting on someone (HOUP-837), longest wait first. Never counted overdue while it waits. */
  waiting: HouseholdTask[];
  overdue: HouseholdTask[];
  thisWeek: HouseholdTask[];
  upcoming: HouseholdTask[];
  done: HouseholdTask[];
}

/**
 * Buckets tasks by due date (overdue / this week / upcoming), separating
 * completed tasks into their own bucket. HOUP-245: a just-completed task
 * whose id is in `lingering` (its tick-off grace window) stays in its due-date
 * bucket, in its place, instead of jumping straight to Completed.
 */
export function bucketTasksByDueDate(
  tasks: HouseholdTask[],
  lingering?: ReadonlySet<string>,
  today: string = todayISO()
): HouseholdTaskBuckets {
  const weekOut = addDaysISO(today, 7);
  const buckets: HouseholdTaskBuckets = { waiting: [], overdue: [], thisWeek: [], upcoming: [], done: [] };
  for (const t of tasks) {
    if (t.done && !lingering?.has(t.id)) buckets.done.push(t);
    else if (isWaitingHeld(t, today)) buckets.waiting.push(t);
    else if (!t.due_date) buckets.upcoming.push(t);
    else if (t.due_date < today) buckets.overdue.push(t);
    else if (t.due_date <= weekOut) buckets.thisWeek.push(t);
    else buckets.upcoming.push(t);
  }
  buckets.waiting = sortByWaited(buckets.waiting);
  return buckets;
}

/** How far ahead the Upcoming bucket reaches when the user hasn't picked a window. */
export const DEFAULT_UPCOMING_WINDOW_DAYS = 90;

/** The user's Upcoming window in days (user_settings.tasks_upcoming_days), falling back to the default. */
export function upcomingWindowDays(settings: { tasks_upcoming_days?: number | null } | null | undefined): number {
  const v = settings?.tasks_upcoming_days;
  return v != null && Number.isFinite(v) && v > 0 ? Math.round(v) : DEFAULT_UPCOMING_WINDOW_DAYS;
}

/**
 * Splits the Upcoming bucket at the user's window: tasks due within `days` of
 * today stay in Upcoming, tasks due further out move to `later` (shown behind
 * a collapsed "Later" group). Undated tasks always stay in Upcoming.
 */
export function splitUpcomingByWindow(
  upcoming: HouseholdTask[],
  days: number,
  today: string = todayISO()
): { upcoming: HouseholdTask[]; later: HouseholdTask[] } {
  const cutoff = addDaysISO(today, days);
  const within: HouseholdTask[] = [];
  const later: HouseholdTask[] = [];
  for (const t of upcoming) {
    if (t.due_date && t.due_date > cutoff) later.push(t);
    else within.push(t);
  }
  return { upcoming: within, later };
}

/**
 * Free-form "every N days/weeks/months" recurrence editing. HOUP-120:
 * promoted from apps/web/src/app/tasks/household-task-modal.tsx (was
 * web-only, un-shared) so apps/mobile's task modal can gain the same custom
 * cadence input apps/web already has, instead of only the 5 fixed presets.
 */
export type RecurrenceUnit = 'days' | 'weeks' | 'months';

export const UNIT_DAYS: Record<RecurrenceUnit, number> = { days: 1, weeks: 7, months: 30 };

export const UNIT_OPTIONS: { value: RecurrenceUnit; label: string }[] = [
  { value: 'days', label: 'Day' },
  { value: 'weeks', label: 'Week' },
  { value: 'months', label: 'Month' },
];

/** Convert a stored recurrence_days value back into the most natural count + unit. */
export function splitRecurrence(days: number | null): { count: number | null; unit: RecurrenceUnit } {
  if (!days || days <= 0) return { count: null, unit: 'weeks' };
  if (days % 30 === 0) return { count: days / 30, unit: 'months' };
  if (days % 7 === 0) return { count: days / 7, unit: 'weeks' };
  return { count: days, unit: 'days' };
}
