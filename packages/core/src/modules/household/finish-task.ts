// Finishing a to-do, reopening it, and the exact undo of either. Everything
// that ticks a to-do goes through here: the web and phone apps and a finished
// checklist through setTaskDone (set-task-done.ts), the phone widget through
// the same, the Assistant's tools through mcp/task-done.ts. This file only
// works out which rows change; the callers read and write them.
//
// A repeating to-do makes its next one when it is finished. The next one's id
// comes from the finished one's (nextCopyId), so finishing twice, on two
// devices or after an undo, lands on the same row instead of adding another.

import type { RowChanges } from '../../data/write-rows';
import { revertPatch } from '../../pending-actions';
import type { Checklist, ChecklistTaskItem, HouseholdTask } from '../../types';
import { cloneRun, completion, deterministicId, liveItems } from '../checklists/checklists';
import { formatRepeatRule, nextOccurrenceISO, nextRepeat, parseRepeatRule } from './repeat-rule';

/** The id of the to-do that finishing this one makes. */
export function nextCopyId(taskId: string): string {
  return deterministicId(`next-task:${taskId}`);
}

/** The id of the checklist that next to-do gets, when the finished one has a checklist. */
export function nextCopyChecklistId(taskId: string): string {
  return deterministicId(`checklist:${nextCopyId(taskId)}`);
}

/**
 * What the next to-do does with each field: keep it, start it fresh, or work
 * it out. A field added to HouseholdTask does not compile until it is listed.
 */
export const NEXT_COPY_FIELDS = {
  id: 'set',
  group_id: 'keep',
  title: 'keep',
  due_date: 'set',
  due_time: 'keep',
  offset_days: 'fresh',
  recurrence_days: 'keep',
  repeat_rule: 'set',
  repeat_anchor: 'fresh',
  repeated_from: 'set',
  done: 'set',
  completed_at: 'fresh',
  completed_by: 'fresh',
  assigned_to: 'keep',
  assignees: 'keep',
  private: 'keep',
  template_key: 'fresh',
  notes: 'keep',
  sort_order: 'keep',
  priority: 'keep',
  linked_checklist_id: 'set',
  waiting_on_contact_id: 'fresh',
  waiting_on_name: 'fresh',
  waiting_since: 'fresh',
  created_at: 'set',
  updated_at: 'set',
  deleted: 'set',
} as const satisfies Record<keyof HouseholdTask, 'keep' | 'fresh' | 'set'>;

function nextDue(task: HouseholdTask, today: string): { dueDate: string; rule?: string } | null {
  // A calendar rule wins over the day count; one that has run out (its last
  // time, or past its end date) makes no next to-do.
  const rule = parseRepeatRule(task.repeat_rule);
  if (rule) {
    const next = nextRepeat(rule, task.due_date, today, task.repeat_anchor);
    return next && { dueDate: next.dueDate, rule: formatRepeatRule(next.rule) };
  }
  if (!task.recurrence_days || task.recurrence_days <= 0) return null;
  return { dueDate: nextOccurrenceISO(task.due_date, task.recurrence_days, today, task.repeat_anchor) };
}

/**
 * The to-do that follows a repeating one, or null when it does not repeat (any
 * more). `today` is the local day of the person who finishes it. Fields the
 * row does not have stay off the copy, so a server without the column never
 * sees them.
 */
export function nextCopyOf(task: HouseholdTask, today: string): HouseholdTask | null {
  const next = nextDue(task, today);
  if (!next) return null;
  const now = new Date().toISOString();
  const fresh = Object.fromEntries(
    Object.entries(NEXT_COPY_FIELDS)
      .filter(([key, how]) => how === 'fresh' && key in task)
      .map(([key]) => [key, null]),
  );
  return {
    ...task,
    ...fresh,
    id: nextCopyId(task.id),
    due_date: next.dueDate,
    ...(next.rule ? { repeat_rule: next.rule } : {}),
    ...('repeated_from' in task ? { repeated_from: task.id } : {}),
    ...('linked_checklist_id' in task ? { linked_checklist_id: null } : {}),
    done: false,
    created_at: now,
    updated_at: now,
    deleted: false,
  };
}

/** The rows finishing or reopening looks at. `next*` are the rows at the next to-do's ids, deleted ones included. */
export interface TaskDoneState {
  task: HouseholdTask;
  list?: Checklist | null;
  items?: ChecklistTaskItem[];
  next?: HouseholdTask | null;
  nextList?: Checklist | null;
  nextItems?: ChecklistTaskItem[];
}

export interface TaskDoneChanges {
  tasks: RowChanges<HouseholdTask>;
  lists: RowChanges<Checklist>;
  items: RowChanges<ChecklistTaskItem>;
}

export interface TaskDonePlan {
  changes: TaskDoneChanges;
  /** Puts every row back exactly as it was, and removes the ones `changes` added. */
  undo: TaskDoneChanges;
}

/** `from`: the finished to-do, which the rows of the next one are worked out from (RowChanges.from). */
const noChanges = (from?: HouseholdTask): TaskDoneChanges => ({
  tasks: { save: [], patch: [], from: from?.updated_at },
  lists: { save: [], patch: [], from: from?.updated_at },
  items: { save: [], patch: [], from: from?.updated_at },
});

function invert(changes: TaskDoneChanges, state: TaskDoneState): TaskDoneChanges {
  const undo = noChanges();
  const tasks = [state.task, state.next];
  for (const { id, patch } of changes.tasks.patch) {
    const row = tasks.find((t) => t?.id === id);
    if (row) undo.tasks.patch.push({ id, patch: revertPatch(row, patch) });
  }
  for (const { id, patch } of changes.lists.patch) {
    const row = [state.list, state.nextList].find((l) => l?.id === id);
    if (row) undo.lists.patch.push({ id, patch: revertPatch(row, patch) });
  }
  undo.tasks.patch.push(...changes.tasks.save.map(({ id }) => ({ id, patch: { deleted: true } })));
  undo.lists.patch.push(...changes.lists.save.map(({ id }) => ({ id, patch: { deleted: true } })));
  return undo;
}

/**
 * The next to-do's checklist: the same list with nothing ticked, plus the
 * finished one put away so only one of the two is open. A repeating list has
 * its own cycle and its own to-dos, so it is left alone. So is a next list that
 * is already there: someone may have ticked it.
 */
function carryList(state: TaskDoneState, next: Pick<HouseholdTask, 'id' | 'due_date'>, now: string, changes: TaskDoneChanges): string | null {
  const { list, items = [] } = state;
  if (!list || list.deleted || list.type === 'repeating') return null;
  if (!list.completed_at) changes.lists.patch.push({ id: list.id, patch: { completed_at: now } });
  if (state.nextList && !state.nextList.deleted) return state.nextList.id;
  const run = cloneRun({
    source: list,
    items,
    scheduledDate: list.scheduled_date ? next.due_date : null,
    createdBy: list.created_by,
    idSeed: next.id,
  });
  changes.lists.save.push({ ...run.checklist, linked_task_id: next.id });
  changes.items.save.push(...run.items);
  // Put back after an undo, the list may be shorter than it was then.
  const kept = new Set(run.items.map((i) => i.id));
  for (const old of liveItems(state.nextItems ?? [])) {
    if (!kept.has(old.id)) changes.items.patch.push({ id: old.id, patch: { deleted: true } });
  }
  return run.checklist.id;
}

/** Finishes a to-do: ticks it and, when it repeats, adds the next one unless that is already there. */
export function planFinish(state: TaskDoneState, opts: { today: string; now?: Date }): TaskDonePlan {
  const now = (opts.now ?? new Date()).toISOString();
  const changes = noChanges(state.task);
  changes.tasks.patch.push({ id: state.task.id, patch: { done: true, completed_at: now } });
  const next = state.next && !state.next.deleted ? null : nextCopyOf(state.task, opts.today);
  if (next) {
    const listId = carryList(state, next, now, changes);
    if (listId) next.linked_checklist_id = listId;
    changes.tasks.save.push(next);
  }
  return { changes, undo: invert(changes, state) };
}

/**
 * Gives a next to-do its checklist after the fact, for a device that finished
 * the old one before its checklists had loaded. Null when there is nothing to
 * give (no list, or the next to-do is gone or already has one).
 */
export function planCarryList(state: TaskDoneState, now = new Date()): TaskDonePlan | null {
  const { next } = state;
  if (!next || next.deleted || next.done || next.linked_checklist_id) return null;
  const changes = noChanges(state.task);
  const listId = carryList(state, next, now.toISOString(), changes);
  if (!listId) return null;
  changes.tasks.patch.push({ id: next.id, patch: { linked_checklist_id: listId } });
  return { changes, undo: invert(changes, state) };
}

const hhmm = (time: string | null | undefined) => time?.slice(0, 5) ?? null;
const people = (ids: string[] | null | undefined) => [...(ids ?? [])].sort().join();

/** True while nobody has touched the next to-do since finishing made it: only then may reopening remove it. */
function isUntouched(state: TaskDoneState, completedDay: string): boolean {
  const { task, next, nextList, nextItems = [], items = [] } = state;
  if (!next || next.done) return false;
  const made = nextCopyOf(task, completedDay);
  if (!made) return false;
  const same =
    next.title === made.title &&
    (next.notes ?? null) === (made.notes ?? null) &&
    next.due_date === made.due_date &&
    hhmm(next.due_time) === hhmm(made.due_time) &&
    (next.priority ?? null) === (made.priority ?? null) &&
    next.private === made.private &&
    next.assigned_to === made.assigned_to &&
    people(next.assignees) === people(made.assignees) &&
    (next.repeat_rule ?? null) === (made.repeat_rule ?? null) &&
    next.recurrence_days === made.recurrence_days &&
    !next.repeat_anchor &&
    !next.waiting_since;
  if (!same) return false;
  if (!next.linked_checklist_id) return true;
  if (!nextList || nextList.id !== next.linked_checklist_id) return false;
  // Nothing ticked, added or renamed on its list. The finished list may have
  // gained items since (an undone delete is often why it is being reopened).
  const labels = new Set(liveItems(items).map((i) => i.label));
  return liveItems(nextItems).every((i) => !i.is_done && labels.has(i.label));
}

/**
 * Reopens a finished to-do. The next one it made goes again unless someone has
 * since changed it, and a checklist that was put away with open items comes back.
 */
export function planReopen(state: TaskDoneState, opts: { completedDay: string }): TaskDonePlan {
  const { task, list, items = [], next, nextList } = state;
  const changes = noChanges();
  changes.tasks.patch.push({ id: task.id, patch: { done: false, completed_at: null } });
  if (next && !next.deleted && isUntouched(state, opts.completedDay)) {
    changes.tasks.patch.push({ id: next.id, patch: { deleted: true } });
    if (nextList && !nextList.deleted && next.linked_checklist_id === nextList.id) {
      changes.lists.patch.push({ id: nextList.id, patch: { deleted: true } });
    }
  }
  if (list && !list.deleted && list.completed_at && !completion(items).complete) {
    changes.lists.patch.push({ id: list.id, patch: { completed_at: null } });
  }
  return { changes, undo: invert(changes, state) };
}

