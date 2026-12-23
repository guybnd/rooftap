'use client';

// What a to-do's row reads besides the to-do itself, wherever it shows and on both apps: its linked checklist, the
// module a reminder came from, and when the row's own exit is over.

import { useEffect } from 'react';
import { useModules } from '../../modules-store';
import type { Checklist, ChecklistTaskItem, HouseholdTask } from '../../types';
import { completion } from '../checklists/checklists';
import { taskReminderOrigin } from '../../task-modules';
import type { RowExitPhase } from './task-parts';
import type { useTaskRowActions } from './use-task-row-actions';

/** The changes a row's menu and person mark make, each written as its own field. */
export type TaskRowEdits = Pick<ReturnType<typeof useTaskRowActions>, 'reassign' | 'togglePrivate' | 'setPriority' | 'setRepeat' | 'setField'>;

export interface TaskRowInput {
  task: HouseholdTask;
  /** The row's own exit (useRowExit in each app). */
  exit: { phase: RowExitPhase; cancelComplete: () => void };
  checklistsById?: Record<string, Checklist>;
  checklistItemsByChecklistId?: Record<string, ChecklistTaskItem[]>;
}

export function useTaskRow({ task, exit, checklistsById, checklistItemsByChecklistId }: TaskRowInput) {
  const modules = useModules();

  // The tick came in from the store (or from somebody else): the row's own "done" look is over.
  useEffect(() => {
    if (task.done) exit.cancelComplete();
  }, [task.done]); // eslint-disable-line react-hooks/exhaustive-deps
  // A snoozed to-do can stay in the same list with a new time (HOUP-8): the row comes back in its new place.
  useEffect(() => {
    if (exit.phase === 'snoozing') exit.cancelComplete();
  }, [task.due_date, task.due_time]); // eslint-disable-line react-hooks/exhaustive-deps

  // The chip, the panel and "Add checklist" need Tasks and Checklists (module-features.ts).
  const checklistsOn = modules.feature('tasks.checklists');
  const checklist = checklistsOn && task.linked_checklist_id ? checklistsById?.[task.linked_checklist_id] : undefined;
  const checklistItems = checklist ? (checklistItemsByChecklistId?.[checklist.id] ?? []) : [];
  return {
    checklistsOn,
    checklist,
    checklistItems,
    /** How far the linked checklist is, for its chip. */
    checklistProgress: checklist ? completion(checklistItems) : null,
    /** The bill, policy or document a reminder came from, while that module is on. */
    reminderOrigin: taskReminderOrigin(task, modules.enabled),
  };
}
