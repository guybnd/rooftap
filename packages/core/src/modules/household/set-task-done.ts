'use client';

// The one way the apps tick a to-do off or reopen it: every row, sheet, card
// and finished checklist, and the phone widget, which runs with no screen
// mounted (so this is a plain function, not a hook). finish-task.ts says which
// rows change; this reads them from the synced stores and writes them back.

import { syncState, when, type Observable } from '@legendapp/state';
import { checklistItems$, checklists$, householdTasks$ } from '../../data/stores';
import { readableRows } from '../../data/use-rows';
import { rowAt, writeRows } from '../../data/write-rows';
import { todayISO, toISODate } from '../../date-utils';
import type { HouseholdTask } from '../../types';
import {
  nextCopyChecklistId,
  nextCopyId,
  planCarryList,
  planFinish,
  planReopen,
  type TaskDoneChanges,
  type TaskDoneState,
} from './finish-task';

function writeChanges(groupId: string, changes: TaskDoneChanges): void {
  writeRows(householdTasks$(groupId), changes.tasks);
  if (changes.lists.save.length || changes.lists.patch.length) writeRows(checklists$(groupId), changes.lists);
  if (changes.items.save.length || changes.items.patch.length) writeRows(checklistItems$(groupId), changes.items);
}

/** The checklists a to-do's finish or reopen reads: its own and its next one's. */
function listsOf(groupId: string, taskId: string): string[] {
  const rows = [taskId, nextCopyId(taskId)].map((id) => rowAt(householdTasks$(groupId), id).peek());
  return rows.flatMap((t) => (t && !t.deleted && t.linked_checklist_id ? [t.linked_checklist_id] : []));
}

/**
 * Whether those checklists can be read whole: both stores have heard from the
 * server, or this device's own copy holds each list with its items. Tracked,
 * so `when()` can wait on it.
 */
function listsReady(groupId: string, listIds: string[]): boolean {
  if (listIds.length === 0) return true;
  const stores = [checklists$(groupId), checklistItems$(groupId)] as unknown as Observable[];
  // Reading a store starts its first load.
  for (const store$ of stores) store$.peek();
  if (stores.every((store$) => syncState(store$).isLoaded.get())) return true;
  if (!stores.every((store$) => syncState(store$).isPersistLoaded.get())) return false;
  const items = readableRows(checklistItems$(groupId).peek(), ['label']);
  return listIds.every((id) => rowAt(checklists$(groupId), id).peek() && items.some((i) => i.checklist_id === id));
}

/** How long a tick waits for a checklist this device does not hold yet. Past it (no network, say) the to-do is ticked anyway and the checklist follows. */
const LISTS_WAIT_MS = 3_000;

/** Runs `run` once, when the to-do's checklists can be read or the wait is over. Returns the way to call it off. */
function afterLists(groupId: string, listIds: string[], run: () => void): () => void {
  let open = true;
  const once = () => {
    if (!open) return;
    open = false;
    clearTimeout(timer);
    run();
  };
  const timer = setTimeout(once, LISTS_WAIT_MS);
  void when(() => listsReady(groupId, listIds), once);
  return () => {
    open = false;
    clearTimeout(timer);
  };
}

/** For a caller that must have written its tick when it returns (the widget): waits for what setTaskDone reads first. */
export function whenTaskListsReady({ id, group_id: groupId }: TaskRef): Promise<void> {
  const lists = listsOf(groupId, id);
  return new Promise((resolve) => {
    if (listsReady(groupId, lists)) resolve();
    else afterLists(groupId, lists, resolve);
  });
}

/** The rows a to-do's finish or reopen looks at, as the stores hold them now. */
function readState(groupId: string, taskId: string): TaskDoneState | null {
  const task = rowAt(householdTasks$(groupId), taskId).peek();
  if (!task || task.deleted) return null;
  const state: TaskDoneState = { task: { ...task }, next: rowAt(householdTasks$(groupId), nextCopyId(taskId)).peek() };
  const lists = listsOf(groupId, taskId);
  // Half loaded would copy a list without its items: act as if there is none.
  if (!lists.length || !listsReady(groupId, lists)) return state;
  const listId = task.linked_checklist_id;
  const nextListId = nextCopyChecklistId(taskId);
  const items = readableRows(checklistItems$(groupId).peek(), ['label']);
  return {
    ...state,
    list: listId ? rowAt(checklists$(groupId), listId).peek() : null,
    items: items.filter((i) => i.checklist_id === listId),
    nextList: rowAt(checklists$(groupId), nextListId).peek(),
    nextItems: items.filter((i) => i.checklist_id === nextListId),
  };
}

const nothing = () => {};
type TaskRef = Pick<HouseholdTask, 'id' | 'group_id'>;

/** Ticks that wait for a checklist to load, by to-do: the next tap on the same one takes over. */
const waiting = new Map<string, () => void>();

/**
 * Ticks a to-do off (`done` true) or reopens it, and returns the exact undo.
 * Reads the stored row, not the caller's copy, so a tap that lands late never
 * writes over a newer change; a to-do already in that state is left alone.
 * A to-do with a checklist this device has not loaded yet waits for it, up to
 * LISTS_WAIT_MS; `now` skips that, for a caller that awaited whenTaskListsReady.
 */
export function setTaskDone(task: TaskRef, done: boolean, { now = false }: { now?: boolean } = {}): () => void {
  return change(task, done, now);
}

/** `was`: the to-do before edits that were saved in the same go (saveTaskDone). */
function change({ id, group_id: groupId }: TaskRef, done: boolean, now: boolean, was?: HouseholdTask): () => void {
  waiting.get(id)?.();
  const task = rowAt(householdTasks$(groupId), id).peek();
  if (!task || task.deleted || task.done === done) return nothing;
  const lists = listsOf(groupId, id);
  if (now || listsReady(groupId, lists)) return writeDone(groupId, id, done, was);

  let undo = nothing;
  const callOff = afterLists(groupId, lists, () => {
    waiting.delete(id);
    undo = writeDone(groupId, id, done, was);
  });
  waiting.set(id, () => {
    waiting.delete(id);
    callOff();
  });
  return () => {
    callOff();
    undo();
  };
}

function writeDone(groupId: string, id: string, done: boolean, was?: HouseholdTask): () => void {
  const read = readState(groupId, id);
  if (!read || read.task.done === done) return nothing;
  const state = { ...read, task: was ?? read.task };
  const completedDay = state.task.completed_at ? toISODate(new Date(state.task.completed_at)) : todayISO();
  const plan = done ? planFinish(state, { today: todayISO() }) : planReopen(state, { completedDay });
  const lists = listsOf(groupId, id);
  const listsLate = !listsReady(groupId, lists);
  writeChanges(groupId, plan.changes);

  // The wait ran out: the checklists catch up as soon as they are here. The
  // next to-do gets its list, or, reopened, goes with it when nobody touched them.
  let undone = false;
  let undoLate = nothing;
  if (listsLate) {
    void when(
      () => listsReady(groupId, lists),
      () => {
        const late = undone ? null : readState(groupId, id);
        if (!late || late.task.done !== done) return;
        const more = done ? planCarryList(late) : planReopen({ ...late, task: state.task }, { completedDay });
        if (!more) return;
        writeChanges(groupId, more.changes);
        undoLate = () => writeChanges(groupId, more.undo);
      },
    );
  }

  return () => {
    undone = true;
    undoLate();
    writeChanges(groupId, plan.undo);
  };
}

/** What a sheet's copy of a to-do says that nobody changed there. */
const NOT_AN_EDIT = new Set<string>(['done', 'completed_at', 'completed_by', 'deleted', 'created_at', 'updated_at'] satisfies (keyof HouseholdTask)[]);

/**
 * Done, or Mark not done, in a to-do's sheet: saves the edits made there and
 * ticks or reopens the to-do, at once and in the order each needs. A sheet
 * calls this and closes; it never saves the row itself next to setTaskDone,
 * because a screen may write a sheet's save later, once the sheet has slid
 * away, and that row still says how the to-do was before the tick.
 */
export function saveTaskDone(saved: HouseholdTask, done: boolean): () => void {
  const tasks$ = householdTasks$(saved.group_id);
  const stored = rowAt(tasks$, saved.id).peek();
  if (!stored) return nothing;
  const was = { ...stored };
  const edits = Object.fromEntries(Object.entries(saved).filter(([field]) => !NOT_AN_EDIT.has(field)));
  writeRows(tasks$, { save: [], patch: [{ id: saved.id, patch: edits }] });
  // The next to-do is made from the edited row; whether it is still as it was
  // made is told from the row before the edits.
  return change(saved, done, false, done ? undefined : was);
}
