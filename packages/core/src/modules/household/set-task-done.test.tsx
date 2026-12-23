// @vitest-environment jsdom
// Finishing a to-do against live stores: the tick, its undo, and a checklist
// whose last item finishes the to-do it belongs to.
import { observable, syncState, type Observable } from '@legendapp/state';
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Checklist, ChecklistTaskItem, HouseholdTask } from '../../types';

const stores = vi.hoisted(() => ({}) as Record<string, Observable<Record<string, never>>>);
vi.mock('../../data/stores', () => ({
  householdTasks$: () => stores.tasks,
  checklists$: () => stores.lists,
  checklistItems$: () => stores.items,
  costItems$: () => stores.costs,
}));

// eslint-disable-next-line import/first
import { useChecklistItemActions } from '../checklists/use-checklist-item-actions';
// eslint-disable-next-line import/first
import { buildChecklist, buildChecklistItem } from '../checklists/checklists';
// eslint-disable-next-line import/first
import { saveTaskDone, setTaskDone } from './set-task-done';

const rows = <T,>(name: string) => Object.values(stores[name].peek() as unknown as Record<string, T>);
const openTasks = () => rows<HouseholdTask>('tasks').filter((t) => !t.done && !t.deleted);

function task(over: Partial<HouseholdTask> = {}): HouseholdTask {
  return {
    id: 't1', group_id: 'g', title: 'Clean kitchen', due_date: '2026-12-23', due_time: null, offset_days: null,
    recurrence_days: 7, done: false, completed_at: null, assigned_to: 'ava', assignees: ['ava', 'noa'], private: false,
    template_key: null, notes: null, sort_order: 0, priority: 'medium', linked_checklist_id: null,
    created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z', deleted: false, ...over,
  };
}
const list: Checklist = { ...buildChecklist({ id: 'l1', groupId: 'g', title: 'Clean kitchen', createdBy: 'ava' }), linked_task_id: 't1' };
const items = ['Bench', 'Floor'].map((label, order) => buildChecklistItem({ id: `i${order}`, checklistId: 'l1', groupId: 'g', label, order }));

function load(name: string, value: Record<string, unknown>, loaded = true) {
  stores[name] = observable(value) as never;
  syncState(stores[name]).isLoaded.set(loaded);
  syncState(stores[name]).isPersistLoaded.set(loaded);
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 23, 10));
  load('tasks', { t1: task() });
  load('lists', {});
  load('items', {});
  load('costs', {});
});

describe('setTaskDone', () => {
  it('tick, undo, tick leaves one next to-do, for everyone', () => {
    const undo = setTaskDone(task(), true);
    expect(openTasks()).toMatchObject([{ due_date: '2026-12-30', assignees: ['ava', 'noa'] }]);
    undo();
    expect(openTasks()).toMatchObject([{ id: 't1', completed_at: null }]);
    setTaskDone(task(), true);
    expect(openTasks()).toMatchObject([{ due_date: '2026-12-30' }]);
  });

  it('reads the stored row: a second tap on a stale copy changes nothing', () => {
    setTaskDone(task(), true);
    const at = rows<HouseholdTask>('tasks')[0].completed_at;
    vi.setSystemTime(new Date(2026, 11, 23, 11));
    setTaskDone(task(), true)();
    expect(rows<HouseholdTask>('tasks')[0]).toMatchObject({ done: true, completed_at: at });
  });

});

describe('a to-do whose checklist has not loaded yet', () => {
  const loadLists = async () => {
    for (const name of ['lists', 'items']) {
      syncState(stores[name]).isPersistLoaded.set(true);
      syncState(stores[name]).isLoaded.set(true);
    }
    await Promise.resolve();
  };
  const openLists = () => rows<Checklist>('lists').filter((l) => !l.deleted && !l.completed_at).map((l) => l.id);
  /** The to-do after it was finished: its next one, with a list. */
  const finished = () => {
    load('tasks', { t1: task({ linked_checklist_id: 'l1' }) });
    load('lists', { l1: list });
    load('items', { i0: items[0], i1: items[1] });
    setTaskDone(task(), true);
    const now = Object.fromEntries(['tasks', 'lists', 'items'].map((n) => [n, structuredClone(stores[n].peek())]));
    load('tasks', now.tasks);
    load('lists', now.lists, false);
    load('items', now.items, false);
  };
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    load('tasks', { t1: task({ linked_checklist_id: 'l1' }) });
    load('lists', { l1: list }, false);
    load('items', { i0: items[0], i1: items[1] }, false);
  });

  it('is ticked together with its next one and the list of that, once it has', async () => {
    setTaskDone(task(), true);
    // Nothing half done is left behind if the app closes here.
    expect(openTasks().map((t) => t.id)).toEqual(['t1']);
    await loadLists();
    const [next] = openTasks();
    expect(next.due_date).toBe('2026-12-30');
    expect(openLists()).toEqual([next.linked_checklist_id]);
  });

  it('reopening it takes the next one and its list away', async () => {
    finished();
    setTaskDone(task(), false);
    await loadLists();
    expect(openTasks().map((t) => t.id)).toEqual(['t1']);
    expect(openLists()).toEqual(['l1']);
  });

  it('is ticked anyway after a while, and the next one gets its list later', async () => {
    setTaskDone(task(), true);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(openTasks()).toMatchObject([{ due_date: '2026-12-30', linked_checklist_id: null }]);
    await loadLists();
    expect(openLists()).toEqual([openTasks()[0].linked_checklist_id]);
  });

  it('is reopened anyway after a while, and the next one goes later', async () => {
    finished();
    setTaskDone(task(), false);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(rows<HouseholdTask>('tasks')[0].done).toBe(false);
    await loadLists();
    expect(openTasks().map((t) => t.id)).toEqual(['t1']);
    expect(openLists()).toEqual(['l1']);
  });

  it('a second tap, or the undo, calls a waiting tick off', async () => {
    setTaskDone(task(), true);
    setTaskDone(task(), false);
    setTaskDone(task(), true)();
    await loadLists();
    await vi.advanceTimersByTimeAsync(3_000);
    expect(openTasks().map((t) => t.id)).toEqual(['t1']);
  });
});

describe('saveTaskDone, from a to-do\'s sheet', () => {
  it('Done makes the next one from the edits', () => {
    saveTaskDone(task({ title: 'Clean kitchen and oven', due_date: '2026-12-24' }), true);
    expect(rows<HouseholdTask>('tasks')).toMatchObject([
      { id: 't1', done: true, title: 'Clean kitchen and oven' },
      { done: false, title: 'Clean kitchen and oven', due_date: '2026-12-31' },
    ]);
  });

  it('Mark not done keeps the edits and still takes the untouched next one away', () => {
    setTaskDone(task(), true);
    saveTaskDone({ ...rows<HouseholdTask>('tasks')[0], title: 'Clean kitchen and oven' }, false);
    expect(openTasks()).toMatchObject([{ id: 't1', title: 'Clean kitchen and oven', completed_at: null }]);
  });
});

describe('a checklist that finishes its to-do', () => {
  const live = () => rows<ChecklistTaskItem>('items').filter((i) => i.checklist_id === 'l1');
  beforeEach(() => {
    load('tasks', { t1: task({ linked_checklist_id: 'l1' }) });
    load('lists', { l1: list });
    load('items', { i0: { ...items[0], is_done: true }, i1: items[1] });
  });

  it('ticking the last item makes the next to-do with a fresh checklist, and the undo takes both back', () => {
    const { result } = renderHook(() => useChecklistItemActions(list, live(), 'ava'));
    result.current.toggleItem(live()[1]);

    expect(rows<HouseholdTask>('tasks')[0].done).toBe(true);
    const [next] = openTasks();
    expect(next).toMatchObject({ due_date: '2026-12-30', assignees: ['ava', 'noa'] });
    const copied = rows<ChecklistTaskItem>('items').filter((i) => i.checklist_id === next.linked_checklist_id);
    expect(copied.map((i) => [i.label, i.is_done])).toEqual([['Bench', false], ['Floor', false]]);

    result.current.uncheckItems(['i1']);
    expect(openTasks().map((t) => t.id)).toEqual(['t1']);
    expect(rows<Checklist>('lists').filter((l) => !l.deleted && !l.completed_at).map((l) => l.id)).toEqual(['l1']);
  });
});
