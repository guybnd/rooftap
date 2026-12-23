'use client';

// What happens to a checklist's to-do when the list is made, dated, started
// again, renewed, renamed or deleted. The web and phone list screens all call
// these, so a to-do someone else's work is on is treated the same everywhere:
// one the list made for itself (isChecklistMadeTask) goes with the list, and a
// person's own to-do the list was added to always stays.

import { when, type Observable } from '@legendapp/state';
import { checklistItems$, checklists$, householdTasks$ } from '../../data/stores';
import { storeDrawable } from '../../data/use-store-loaded';
import { readableRows } from '../../data/use-rows';
import { rowAt, writeRows } from '../../data/write-rows';
import { todayISO } from '../../date-utils';
import type { Checklist, ChecklistTaskItem, HouseholdTask } from '../../types';
import { repeatAnchorPatch } from '../household/household-tasks';
import { setTaskDone } from '../household/set-task-done';
import {
  addDays,
  buildLinkedTask,
  checklistTaskId,
  cloneRun,
  isChecklistMadeTask,
  isRepeatingDue,
  liveItems,
  renameChecklistPatch,
} from './checklists';

/** `linkTasks`: whether a dated list may make a to-do (the `tasks.checklists` feature). One that exists always follows its list. */
export interface ChecklistRunOptions {
  linkTasks: boolean;
}

/** `userId`: who starts the fresh copy. */
export interface ChecklistCopyOptions extends ChecklistRunOptions {
  userId: string | null | undefined;
}

const patchList = (list: Checklist, patch: Partial<Checklist>) =>
  writeRows(checklists$(list.group_id), { save: [], patch: [{ id: list.id, patch }] });
const patchTask = (task: HouseholdTask, patch: Partial<HouseholdTask>) =>
  writeRows(householdTasks$(task.group_id), { save: [], patch: [{ id: task.id, patch }] });

/** Runs `then` with the list's to-do (null when it has none here), now or as soon as the to-dos have loaded. */
function withLinkedTask(list: Checklist, then: (task: HouseholdTask | null) => void): void {
  const taskId = list.linked_task_id;
  if (!taskId) return then(null);
  const tasks$ = householdTasks$(list.group_id);
  const read = () => {
    const task = rowAt(tasks$, taskId).peek();
    then(task && !task.deleted ? { ...task } : null);
  };
  // Reading a store starts its first load.
  tasks$.peek();
  if (storeDrawable(tasks$ as unknown as Observable)) read();
  else void when(() => storeDrawable(tasks$ as unknown as Observable), read);
}

/** When the server last changed the list, for the rows worked out from it (RowChanges.from). */
const listTime = (list: Checklist) => rowAt(checklists$(list.group_id), list.id).peek()?.updated_at;

function makeTask(list: Checklist): void {
  writeRows(householdTasks$(list.group_id), { save: [buildLinkedTask({ checklist: list })], patch: [], from: listTime(list) });
  patchList(list, { linked_task_id: checklistTaskId(list.id) });
}

/** Saves a new list with its items, and its to-do when it has a date. */
export function saveNewChecklist(list: Checklist, items: ChecklistTaskItem[], opts: ChecklistRunOptions): void {
  writeRows(checklists$(list.group_id), { save: [list], patch: [] });
  writeRows(checklistItems$(list.group_id), { save: items, patch: [] });
  if (opts.linkTasks && list.scheduled_date) makeTask(list);
}

/** Deletes a list. A to-do it made goes with it; a person's own to-do only loses its checklist. */
export function deleteChecklist(list: Checklist): void {
  patchList(list, { deleted: true });
  withLinkedTask(list, (task) => {
    if (task) patchTask(task, isChecklistMadeTask(list, task) ? { deleted: true } : { linked_checklist_id: null });
  });
}

/** Sets or clears a list's date. Clearing it removes the to-do the list made; a person's own to-do keeps its date and its checklist. */
export function setChecklistDate(list: Checklist, date: string | null, opts: ChecklistRunOptions): void {
  patchList(list, { scheduled_date: date });
  const dated = { ...list, scheduled_date: date };
  if (!list.linked_task_id) {
    if (date && opts.linkTasks) makeTask(dated);
    return;
  }
  withLinkedTask(list, (task) => {
    if (!task) return;
    if (date) patchTask(task, { due_date: date, ...repeatAnchorPatch(task, date, 'picked') });
    else if (isChecklistMadeTask(list, task)) {
      patchTask(task, { deleted: true });
      patchList(list, { linked_task_id: null });
    }
  });
}

/** Renames a list and its to-do. An empty title changes nothing (false). */
export function renameChecklist(list: Checklist, title: string): boolean {
  const patch = renameChecklistPatch(title);
  if (!patch) return false;
  patchList(list, patch);
  withLinkedTask(list, (task) => task && patchTask(task, { title: patch.title }));
  return true;
}

/**
 * Puts a list away and opens a fresh copy with nothing ticked. The to-do it
 * made is replaced by one for the copy. A person's own open to-do moves to the
 * copy; a finished one stays as it was, with the list it was finished with.
 */
function openCopy(list: Checklist, date: string | null, opts: ChecklistCopyOptions, idSeed?: string): Checklist {
  const items = readableRows(checklistItems$(list.group_id).peek(), ['label']).filter((i) => i.checklist_id === list.id);
  const run = cloneRun({ source: list, items, scheduledDate: date, createdBy: opts.userId, idSeed });
  const fresh = run.checklist;
  writeRows(checklists$(list.group_id), { save: [fresh], patch: [], from: listTime(list) });
  writeRows(checklistItems$(list.group_id), { save: run.items, patch: [], from: listTime(list) });
  patchList(list, { completed_at: list.completed_at ?? new Date().toISOString() });
  withLinkedTask(list, (task) => {
    const open = task && !task.done ? task : null;
    if (open && !isChecklistMadeTask(list, open)) {
      patchTask(open, {
        linked_checklist_id: fresh.id,
        ...(date && open.due_date ? { due_date: date, ...repeatAnchorPatch(open, date, 'picked') } : {}),
      });
      patchList(fresh, { linked_task_id: open.id });
      return;
    }
    if (open) patchTask(open, { deleted: true });
    if (opts.linkTasks && date) makeTask(fresh);
  });
  return fresh;
}

/** "Start again": a fresh copy of the list, on the same date. Returns the copy. */
export function startChecklistAgain(list: Checklist, opts: ChecklistCopyOptions): Checklist {
  return openCopy(list, list.scheduled_date, opts);
}

/**
 * Starts a repeating list's next cycle, in place or as a fresh copy (its
 * renewal mode). Returns the list to show, or null when it is not due.
 */
export function renewChecklist(list: Checklist, opts: ChecklistCopyOptions): Checklist | null {
  if (list.completed_at || !isRepeatingDue(list, todayISO())) return null;
  const date = addDays(list.scheduled_date as string, list.repeat_cadence_days ?? 7);
  // Ids that follow from the list and the date: two people who renew the same cycle get one copy.
  if ((list.repeat_renewal_mode ?? 'clone') === 'clone') return openCopy(list, date, opts, `${list.id}:${date}`);

  const items = readableRows(checklistItems$(list.group_id).peek(), ['label']).filter((i) => i.checklist_id === list.id);
  writeRows(checklistItems$(list.group_id), {
    save: [],
    // Logged costs stay as real spend; without the link, ticking again logs the new cycle.
    patch: liveItems(items)
      .filter((i) => i.is_done || i.linked_cost_item_id)
      .map((i) => ({ id: i.id, patch: { is_done: false, checked_by: null, checked_at: null, linked_cost_item_id: null } })),
  });
  patchList(list, { scheduled_date: date });
  withLinkedTask(list, (task) => {
    if (!task) return;
    setTaskDone(task, false);
    patchTask(task, { due_date: date, ...repeatAnchorPatch(task, date, 'picked') });
  });
  return { ...list, scheduled_date: date };
}
