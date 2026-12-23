// @vitest-environment jsdom
// What deleting, dating, starting again and renewing a checklist does to the
// to-do it is linked to, against live stores.
import { observable, syncState, type Observable } from '@legendapp/state';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Checklist, ChecklistTaskItem, HouseholdTask } from '../../types';

const stores = vi.hoisted(() => ({}) as Record<string, Observable<Record<string, never>>>);
vi.mock('../../data/stores', () => ({
  householdTasks$: () => stores.tasks,
  checklists$: () => stores.lists,
  checklistItems$: () => stores.items,
}));

// eslint-disable-next-line import/first
import {
  deleteChecklist,
  renameChecklist,
  renewChecklist,
  saveNewChecklist,
  setChecklistDate,
  startChecklistAgain,
} from './checklist-runs';
// eslint-disable-next-line import/first
import { buildChecklist, buildChecklistItem, buildLinkedTask, isChecklistMadeTask, linkNewChecklistToTask } from './checklists';

const on = { linkTasks: true, userId: 'ava' };
const row = <T,>(store: string, id: string) => (stores[store].peek() as unknown as Record<string, T>)[id];
const task = (id: string) => row<HouseholdTask>('tasks', id);
const list = (id: string) => row<Checklist>('lists', id);
const openTasks = () => (Object.values(stores.tasks.peek()) as HouseholdTask[]).filter((t) => !t.deleted && !t.done);

function load(name: string, rows: { id: string }[], loaded = true) {
  stores[name] = observable(Object.fromEntries(rows.map((r) => [r.id, r]))) as never;
  syncState(stores[name]).isLoaded.set(loaded);
  syncState(stores[name]).isPersistLoaded.set(loaded);
}

/** A person's to-do, with notes, that a checklist was then added to. */
function mine(over: Partial<HouseholdTask> = {}, listOver: Partial<Checklist> = {}): Checklist {
  const own: HouseholdTask = {
    ...buildLinkedTask({ checklist: buildChecklist({ groupId: 'g', title: 'Renew passport' }) }),
    id: 'mine',
    notes: 'Photos are in the drawer',
    due_date: '2026-12-23',
    created_at: '2026-12-01T00:00:00Z',
    ...over,
  };
  const { checklist, taskPatch } = linkNewChecklistToTask({ task: own, createdBy: 'ava' });
  const added = { ...checklist, ...listOver };
  load('tasks', [{ ...own, ...taskPatch }]);
  load('lists', [added]);
  load('items', [
    { ...buildChecklistItem({ checklistId: added.id, groupId: 'g', label: 'Form', order: 0 }), is_done: true },
    buildChecklistItem({ checklistId: added.id, groupId: 'g', label: 'Photo', order: 1 }),
  ]);
  return added;
}

/** A dated list and the to-do it made for itself. */
function dated(over: Partial<Checklist> = {}): Checklist {
  load('tasks', []);
  load('lists', []);
  load('items', []);
  const made = { ...buildChecklist({ groupId: 'g', title: 'Weekly reset', scheduledDate: '2026-12-23' }), ...over };
  saveNewChecklist(made, [buildChecklistItem({ checklistId: made.id, groupId: 'g', label: 'Bins', order: 0 })], on);
  return { ...list(made.id) };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 23, 10));
});

describe("a person's to-do that a checklist was added to stays", () => {
  it('when the list is deleted: it only loses its checklist', () => {
    const added = mine();
    deleteChecklist(added);
    expect(list(added.id).deleted).toBe(true);
    expect(task('mine')).toMatchObject({ deleted: false, notes: 'Photos are in the drawer', linked_checklist_id: null });
  });

  it("when the list's date is cleared", () => {
    const added = mine();
    setChecklistDate(added, null, on);
    expect(list(added.id)).toMatchObject({ scheduled_date: null, linked_task_id: 'mine' });
    expect(task('mine')).toMatchObject({ deleted: false, due_date: '2026-12-23', linked_checklist_id: added.id });
  });

  it('when the list is started again: it moves to the fresh copy', () => {
    const fresh = startChecklistAgain(mine(), on);
    expect(openTasks()).toMatchObject([{ id: 'mine', linked_checklist_id: fresh.id }]);
    expect(list(fresh.id)).toMatchObject({ linked_task_id: 'mine', completed_at: null });
    const items = (Object.values(stores.items.peek()) as ChecklistTaskItem[]).filter((i) => i.checklist_id === fresh.id);
    expect(items.map((i) => [i.label, i.is_done])).toEqual([['Form', false], ['Photo', false]]);
  });

  it('when the list is renewed: it moves to the next date', () => {
    const added = mine({}, { type: 'repeating', repeat_cadence_days: 7, repeat_renewal_mode: 'clone' });
    const fresh = renewChecklist(added, on)!;
    expect(openTasks()).toMatchObject([{ id: 'mine', due_date: '2026-12-30', linked_checklist_id: fresh.id }]);
  });

  it('a finished one keeps its list when that is started again', () => {
    const added = mine({ done: true });
    const fresh = startChecklistAgain(added, on);
    expect(task('mine')).toMatchObject({ done: true, deleted: false, linked_checklist_id: added.id });
    expect(openTasks()).toMatchObject([{ linked_checklist_id: fresh.id }]);
  });

  it('also when the to-dos load after the list was deleted', async () => {
    const added = mine();
    const loaded = Object.values(stores.tasks.peek()) as HouseholdTask[];
    load('tasks', loaded, false);
    deleteChecklist(added);
    expect(task('mine').linked_checklist_id).toBe(added.id);
    syncState(stores.tasks).isLoaded.set(true);
    await Promise.resolve();
    expect(task('mine')).toMatchObject({ deleted: false, linked_checklist_id: null });
  });
});

describe('the to-do a dated list made for itself follows the list', () => {
  it('goes when the list is deleted', () => {
    deleteChecklist(dated());
    expect(openTasks()).toEqual([]);
  });

  it('goes when the date is cleared, and comes back with a new date', () => {
    const made = dated();
    setChecklistDate(made, null, on);
    expect(openTasks()).toEqual([]);
    setChecklistDate({ ...list(made.id) }, '2027-01-02', on);
    expect(openTasks()).toMatchObject([{ due_date: '2027-01-02', linked_checklist_id: made.id }]);
  });

  it('is replaced by one for the fresh copy', () => {
    const fresh = startChecklistAgain(dated(), on);
    expect(openTasks()).toMatchObject([{ id: fresh.linked_task_id ?? list(fresh.id).linked_task_id, linked_checklist_id: fresh.id }]);
  });

  it('two people who renew the same cycle get one copy and one to-do', () => {
    const made = dated({ type: 'repeating', repeat_cadence_days: 7, repeat_renewal_mode: 'clone' });
    renewChecklist(made, on);
    renewChecklist(made, { ...on, userId: 'noa' });
    expect(openTasks()).toMatchObject([{ due_date: '2026-12-30' }]);
  });

  it('is open again on the next date when the list resets in place', () => {
    const made = dated({ type: 'repeating', repeat_cadence_days: 7, repeat_renewal_mode: 'reset' });
    (stores.tasks as unknown as Record<string, Observable<HouseholdTask>>)[made.linked_task_id!].assign({ done: true });
    expect(renewChecklist(made, on)?.id).toBe(made.id);
    expect(openTasks()).toMatchObject([{ id: made.linked_task_id, due_date: '2026-12-30' }]);
  });

  it('takes the new name; an empty one changes nothing', () => {
    const made = dated();
    expect(renameChecklist(made, '  ')).toBe(false);
    expect(renameChecklist(made, 'Sunday reset')).toBe(true);
    expect(openTasks()[0].title).toBe('Sunday reset');
  });

  it('is not made while Tasks is off', () => {
    dated();
    load('tasks', []);
    saveNewChecklist(buildChecklist({ groupId: 'g', title: 'Trip', scheduledDate: '2026-12-24' }), [], { linkTasks: false });
    expect(openTasks()).toEqual([]);
  });
});

describe('isChecklistMadeTask, for lists from before their to-dos had a fixed id', () => {
  const old = buildChecklist({ groupId: 'g', title: 'Trip', scheduledDate: '2026-12-24' });
  const at = (iso: string, over: Partial<HouseholdTask> = {}) =>
    isChecklistMadeTask(
      { ...old, created_at: '2026-12-10T10:00:00Z' },
      { ...buildLinkedTask({ checklist: old }), id: 'random', created_at: iso, ...over },
    );

  it('counts a bare to-do saved with or after the list', () => {
    expect(at('2026-12-10T09:59:59Z')).toBe(true);
    expect(at('2026-12-12T10:00:00Z')).toBe(true);
  });

  it('never for a list made since: its own to-do has the fixed id, so any other is a person\'s', () => {
    const made = { ...old, created_at: '2026-12-23T10:00:00Z' };
    const own = buildLinkedTask({ checklist: made });
    expect(isChecklistMadeTask(made, own)).toBe(true);
    expect(isChecklistMadeTask(made, { ...own, id: 'random', created_at: '2026-12-23T09:59:57Z' })).toBe(false);
  });

  it('never an older one, or one that holds something', () => {
    expect(at('2026-12-10T09:59:00Z')).toBe(false);
    expect(at('2026-12-10T10:00:00Z', { notes: 'Call first' })).toBe(false);
    expect(at('2026-12-10T10:00:00Z', { recurrence_days: 7 })).toBe(false);
    // The next copy of a repeating to-do is saved together with its list.
    expect(at('2026-12-10T10:00:00Z', { repeated_from: 'x' })).toBe(false);
  });
});
