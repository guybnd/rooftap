import { describe, expect, it } from 'vitest';
import type { Checklist, ChecklistTaskItem, HouseholdTask } from '../../types';
import { buildChecklist, buildChecklistItem } from '../checklists/checklists';
import { NEXT_COPY_FIELDS, nextCopyChecklistId, nextCopyId, nextCopyOf, planCarryList, planFinish, planReopen, type TaskDoneChanges, type TaskDoneState } from './finish-task';

const TODAY = '2026-12-23';

function task(over: Partial<HouseholdTask> = {}): HouseholdTask {
  return {
    id: 't1', group_id: 'g', title: 'Water plants', due_date: TODAY, due_time: '18:00:00', offset_days: null,
    recurrence_days: 7, repeat_rule: null, repeat_anchor: null, repeated_from: null, done: false, completed_at: null, completed_by: null,
    assigned_to: 'ava', assignees: ['ava', 'noa'], private: false, template_key: null, notes: 'Balcony too', sort_order: 3,
    priority: 'high', linked_checklist_id: null, waiting_on_contact_id: null, waiting_on_name: null, waiting_since: null,
    created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z', deleted: false, ...over,
  };
}

function withList(over: Partial<HouseholdTask> = {}, listOver: Partial<Checklist> = {}): TaskDoneState {
  const list = { ...buildChecklist({ id: 'l1', groupId: 'g', title: 'Water plants', createdBy: 'ava' }), linked_task_id: 't1', ...listOver };
  const items = ['Fern', 'Fig'].map((label, order) => ({
    ...buildChecklistItem({ id: `i${order}`, checklistId: 'l1', groupId: 'g', label, order }),
    is_done: order === 0, checked_by: order === 0 ? 'ava' : null,
  }));
  return { task: task({ linked_checklist_id: 'l1', ...over }), list, items };
}

/** The rows after the changes, as a store or the database would hold them. */
function apply(state: TaskDoneState, changes: TaskDoneChanges) {
  const table = <T extends { id: string }>(rows: (T | null | undefined)[], c: { save: T[]; patch: { id: string; patch: Partial<T> }[] }) => {
    const map = new Map(rows.filter((r): r is T => !!r).map((r) => [r.id, { ...r }]));
    c.save.forEach((r) => map.set(r.id, { ...map.get(r.id), ...r }));
    c.patch.forEach(({ id, patch }) => map.set(id, { ...map.get(id)!, ...patch }));
    return map;
  };
  const tasks = table<HouseholdTask>([state.task, state.next], changes.tasks);
  const lists = table<Checklist>([state.list, state.nextList], changes.lists);
  const items = [...table<ChecklistTaskItem>([...(state.items ?? []), ...(state.nextItems ?? [])], changes.items).values()];
  const nextList = lists.get(nextCopyChecklistId(state.task.id));
  const after: TaskDoneState = {
    task: tasks.get(state.task.id)!,
    next: tasks.get(nextCopyId(state.task.id)),
    list: state.list && lists.get(state.list.id),
    items: items.filter((i) => i.checklist_id === state.list?.id),
    nextList,
    nextItems: items.filter((i) => i.checklist_id === nextList?.id),
  };
  return after;
}
const openCopies = (s: TaskDoneState) => [s.task, s.next].filter((t) => t && !t.done && !t.deleted).length;

describe('nextCopyOf', () => {
  it('keeps everyone it is for, the notes, the time, the priority and the private flag', () => {
    const next = nextCopyOf(task(), TODAY)!;
    for (const [field, how] of Object.entries(NEXT_COPY_FIELDS) as [keyof HouseholdTask, string][]) {
      if (how === 'keep') expect(next[field], field).toEqual(task()[field]);
    }
    expect(next).toMatchObject({ id: nextCopyId('t1'), due_date: '2026-12-30', assignees: ['ava', 'noa'], repeated_from: 't1', done: false });
  });

  it('starts fresh what belongs to the finished one', () => {
    const next = nextCopyOf(
      task({ completed_by: 'ava', template_key: 'moving:x', offset_days: 3, waiting_since: 'x', waiting_on_name: 'Mira', repeat_anchor: '2026-12-20' }),
      TODAY,
    )!;
    expect(next).toMatchObject({ completed_by: null, template_key: null, offset_days: null, waiting_since: null, waiting_on_name: null, repeat_anchor: null });
  });

  it('writes no column the row does not have, for a server that lacks it', () => {
    const old = task();
    for (const key of ['assignees', 'repeat_rule', 'repeat_anchor', 'repeated_from', 'completed_by', 'linked_checklist_id'] as const) delete old[key];
    expect(Object.keys(nextCopyOf(old, TODAY)!).sort()).toEqual(Object.keys(old).sort());
  });

  it('follows the rule, counts it down, and stops when it has run out', () => {
    const monthly = task({ due_date: '2026-12-01', repeat_rule: 'FREQ=MONTHLY;BYMONTHDAY=1;COUNT=2' });
    expect(nextCopyOf(monthly, '2026-12-01')).toMatchObject({ due_date: '2027-01-01', repeat_rule: 'FREQ=MONTHLY;BYMONTHDAY=1;COUNT=1' });
    expect(nextCopyOf({ ...monthly, repeat_rule: 'FREQ=MONTHLY;BYMONTHDAY=1;COUNT=1' }, '2026-12-01')).toBeNull();
    expect(nextCopyOf(task({ recurrence_days: null }), TODAY)).toBeNull();
  });

  it('rolls an overdue one forward from the day of the person, not the machine', () => {
    const daily = task({ due_date: '2026-12-20', recurrence_days: 1 });
    expect(nextCopyOf(daily, '2026-12-23')?.due_date).toBe('2026-12-23');
    expect(nextCopyOf(daily, '2026-12-24')?.due_date).toBe('2026-12-24');
  });
});

describe('planFinish and planReopen', () => {
  it('finish, undo, finish leaves one next copy', () => {
    const start: TaskDoneState = { task: task() };
    const first = planFinish(start, { today: TODAY });
    const finished = apply(start, first.changes);
    expect(openCopies(finished)).toBe(1);

    const undone = apply(finished, first.undo);
    expect(undone.task).toEqual(start.task);
    expect(undone.next?.deleted).toBe(true);

    const again = apply(undone, planFinish(undone, { today: TODAY }).changes);
    expect(again.next).toMatchObject({ deleted: false, due_date: '2026-12-30' });
    expect(openCopies(again)).toBe(1);
  });

  it('finish, reopen later, finish leaves one next copy', () => {
    const finished = apply({ task: task() }, planFinish({ task: task() }, { today: TODAY }).changes);
    const reopened = apply(finished, planReopen(finished, { completedDay: TODAY }).changes);
    expect(openCopies(reopened)).toBe(1);
    expect(openCopies(apply(reopened, planFinish(reopened, { today: TODAY }).changes))).toBe(1);
  });

  it('reopening keeps a next copy someone has changed, and finishing again does not write over it', () => {
    const finished = apply({ task: task() }, planFinish({ task: task() }, { today: TODAY }).changes);
    finished.next = { ...finished.next!, notes: 'Use the new can' };
    const reopened = apply(finished, planReopen(finished, { completedDay: TODAY }).changes);
    expect(reopened.next).toMatchObject({ deleted: false, notes: 'Use the new can' });
    const again = planFinish(reopened, { today: TODAY });
    expect(again.changes.tasks.save).toEqual([]);
  });

  it('gives the next copy the same checklist with nothing ticked, and puts the old one away', () => {
    const start = withList();
    const finished = apply(start, planFinish(start, { today: TODAY }).changes);
    expect(finished.next?.linked_checklist_id).toBe(finished.nextList?.id);
    expect(finished.nextList).toMatchObject({ title: 'Water plants', linked_task_id: nextCopyId('t1'), completed_at: null, source_checklist_id: 'l1' });
    expect(finished.nextItems?.map((i) => [i.label, i.is_done, i.checked_by])).toEqual([['Fern', false, null], ['Fig', false, null]]);
    expect(finished.list?.completed_at).not.toBeNull();
    expect(finished.items?.map((i) => i.is_done)).toEqual([true, false]);
  });

  it('the copied checklist keeps fields this code does not know, such as who may see it', () => {
    const start = withList({}, { private: true } as Partial<Checklist>);
    expect(planFinish(start, { today: TODAY }).changes.lists.save[0]).toMatchObject({ private: true, created_by: 'ava' });
  });

  it('undo and reopen both take the copied checklist away and bring the old one back', () => {
    const start = withList();
    const plan = planFinish(start, { today: TODAY });
    const finished = apply(start, plan.changes);
    for (const back of [apply(finished, plan.undo), apply(finished, planReopen(finished, { completedDay: TODAY }).changes)]) {
      expect(back.next?.deleted).toBe(true);
      expect(back.nextList?.deleted).toBe(true);
      expect(back.list).toMatchObject({ completed_at: null, deleted: false });
      expect(back.task).toMatchObject({ done: false, linked_checklist_id: 'l1' });
    }
  });

  it('reopening keeps a next copy whose checklist has been started', () => {
    const start = withList();
    const finished = apply(start, planFinish(start, { today: TODAY }).changes);
    finished.nextItems![0].is_done = true;
    expect(apply(finished, planReopen(finished, { completedDay: TODAY }).changes).next?.deleted).toBe(false);
  });

  it('leaves a repeating checklist to its own cycle', () => {
    const start = withList({}, { type: 'repeating' });
    const { changes } = planFinish(start, { today: TODAY });
    expect(changes.lists).toMatchObject({ save: [], patch: [] });
    expect(changes.tasks.save[0].linked_checklist_id).toBeNull();
  });

  it('leaves the next checklist alone when someone else already made it', () => {
    const first = apply(withList(), planFinish(withList(), { today: TODAY }).changes);
    const { changes } = planFinish({ ...withList(), nextList: first.nextList, nextItems: first.nextItems }, { today: TODAY });
    expect(changes.lists.save).toEqual([]);
    expect(changes.items).toMatchObject({ save: [], patch: [] });
    expect(changes.tasks.save[0].linked_checklist_id).toBe(first.nextList!.id);
  });

  it('gives the checklist later when it had not loaded at the tick', () => {
    const start = withList();
    const finished = apply({ task: start.task }, planFinish({ task: start.task }, { today: TODAY }).changes);
    expect(finished.next?.linked_checklist_id).toBeNull();
    const late: TaskDoneState = { ...finished, list: start.list, items: start.items };
    const done = apply(late, planCarryList(late)!.changes);
    expect(done.next?.linked_checklist_id).toBe(done.nextList?.id);
    expect(planCarryList(done)).toBeNull();
  });
});
