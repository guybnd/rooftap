'use client';

// What a to-do's row can do wherever it shows (the Tasks page, Home, capture
// search), on both apps: snooze, delete and Just me, each with an Undo, and
// the changes that write one field. The rules live in household-tasks.ts and
// private-todo.ts.

import { useMemo, useRef } from 'react';
import type { HouseholdTask } from '../../types';
import type { TaskSnooze } from '../../date-utils';
import { createUndoPatchPresenter, createUndoToastPresenter } from '../../undo-toast';
import { taskFieldPatch, type TaskEditableField } from './household-tasks';
import { createTaskPrivacyToggle, reassignTaskPatch } from './private-todo';
import type { TaskRepeatFields } from './repeat-editor';
import { createTaskSnoozeUndo } from './task-list-view';

export interface TaskRowActionsInput {
  /** The to-do store's own writes (useStoreHelpers). */
  patchRow: (id: string, patch: Partial<HouseholdTask>) => void;
  softDeleteRow: (id: string) => void;
  currentUserId: string | null;
  /** Runs after every change made here, Undo included (the web's tab badge listens). */
  onChanged?: () => void;
}

export function useTaskRowActions({ patchRow: write, softDeleteRow, currentUserId, onChanged }: TaskRowActionsInput) {
  const changed = useRef(onChanged);
  changed.current = onChanged;
  return useMemo(() => {
    const patchRow = (id: string, patch: Partial<HouseholdTask>) => {
      write(id, patch);
      changed.current?.();
    };
    const snooze = createTaskSnoozeUndo(createUndoPatchPresenter<HouseholdTask>, patchRow);
    const togglePrivate = createTaskPrivacyToggle(createUndoPatchPresenter<HouseholdTask>, patchRow);
    const deletes = createUndoToastPresenter<HouseholdTask>({
      message: (count) => (count === 1 ? 'Task deleted' : `${count} tasks deleted`),
      restore: (task) => patchRow(task.id, { deleted: false }),
    });
    return {
      snooze: (task: HouseholdTask, until: TaskSnooze, today?: string) => snooze(task, until, today),
      /** A private to-do moved to someone else becomes shared. */
      reassign: (task: HouseholdTask, userId: string | null) => patchRow(task.id, reassignTaskPatch(task, userId, currentUserId)),
      /** Switches it between Just me and shared; missing with nobody signed in. */
      togglePrivate: currentUserId ? (task: HouseholdTask) => togglePrivate(task, currentUserId) : undefined,
      setPriority: (task: HouseholdTask, priority: HouseholdTask['priority']) => patchRow(task.id, { priority }),
      setRepeat: (task: HouseholdTask, repeat: TaskRepeatFields) => patchRow(task.id, repeat),
      /** An empty title changes nothing, and a moving to-do dated by hand leaves the template. */
      setField: (task: HouseholdTask, field: TaskEditableField, value: string) => {
        const patch = taskFieldPatch(task, field, value);
        if (patch) patchRow(task.id, patch);
      },
      remove: (task: HouseholdTask) => {
        softDeleteRow(task.id);
        changed.current?.();
        deletes.addAndShow(task);
      },
    };
  }, [write, softDeleteRow, currentUserId]);
}
