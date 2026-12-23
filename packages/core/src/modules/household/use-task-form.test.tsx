// @vitest-environment jsdom
// The to-do sheet's logic, once for both apps.
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { addDaysISO, todayISO } from '../../date-utils';
import { itemSheetDrafts } from '../../item-sheet';
import type { HouseholdTask } from '../../types';
import { JUST_ME_ID } from './private-todo';
import { useTaskForm, type TaskFormInput } from './use-task-form';

const saveTaskDone = vi.hoisted(() => vi.fn());
const live = vi.hoisted(() => ({ rows: [] as unknown[] }));
vi.mock('../../modules-store', () => ({ useModules: () => ({ server: () => true, feature: () => true }) }));
vi.mock('../../data/use-rows', () => ({ useRows: () => live.rows }));
vi.mock('../../data/create-group-store', () => ({ useStoreHelpers: () => ({ patchRow: vi.fn() }) }));
vi.mock('./set-task-done', () => ({ saveTaskDone }));
vi.mock('../../data/stores/household-tasks-store', () => ({ householdTasks$: () => ({}) }));

const today = todayISO();
const task = (patch: Partial<HouseholdTask> = {}) =>
  ({ id: 't1', group_id: 'g1', title: 'Clean the gutters', due_date: today, due_time: null, priority: 'medium', assigned_to: null, notes: null, recurrence_days: null, offset_days: null, done: false, template_key: null, ...patch }) as HouseholdTask;

function open(input: Partial<TaskFormInput> = {}) {
  const onSave = vi.fn();
  const onClose = vi.fn();
  const hook = renderHook((props: Partial<TaskFormInput>) =>
    useTaskForm({
      open: true,
      groupId: 'g1',
      currentUserId: 'me',
      groupMembers: [{ user_id: 'me' }, { user_id: 'sam' }] as TaskFormInput['groupMembers'],
      memberProfiles: { me: { name: 'Mia' }, sam: { name: 'Sam Lee' } } as unknown as TaskFormInput['memberProfiles'],
      defaultPrivate: false,
      onClose,
      onSave,
      ...input,
      ...props,
    }),
    { initialProps: {} },
  );
  return { ...hook, onSave, onClose };
}

afterEach(() => {
  itemSheetDrafts.clear('household-task');
  live.rows = [];
  saveTaskDone.mockClear();
});

describe('useTaskForm', () => {
  it('reads the date, time and person in a title, and saves the title without them', () => {
    const { result, onSave } = open();
    act(() => result.current.set({ title: 'Call the plumber tomorrow 5pm @sam' }));
    expect(result.current.view).toMatchObject({ title: 'Call the plumber', dueDate: addDaysISO(today, 1), dueTime: '17:00', assignees: ['me', 'sam'] });
    expect(result.current.lit('due')).toBe(true);
    act(() => result.current.submit());
    expect(onSave.mock.calls[0][0]).toMatchObject({ title: 'Call the plumber', due_date: addDaysISO(today, 1), due_time: '17:00', group_id: 'g1', done: false });
  });

  it('a date picked by hand turns the word back into text', () => {
    const { result } = open();
    act(() => result.current.set({ title: 'Sort photos tomorrow' }));
    act(() => result.current.setDue(addDaysISO(today, 5)));
    expect(result.current.view).toMatchObject({ title: 'Sort photos tomorrow', dueDate: addDaysISO(today, 5) });
    expect(result.current.lit('due')).toBe(false);
  });

  it('keeps an unfinished add for the next one, unless that is filled in for you', () => {
    const first = open();
    act(() => first.result.current.set({ title: 'Buy paint' }));
    act(() => first.result.current.closeAdd());
    expect(first.onClose).toHaveBeenCalled();
    expect(open({ title: 'From search' }).result.current.draft.title).toBe('From search');
    const next = open();
    expect(next.result.current.draft.title).toBe('Buy paint');
    act(() => next.result.current.submit());
    expect(open().result.current.draft.title).toBe('');
  });

  it('does not add with no title', () => {
    const { result, onSave } = open();
    expect(result.current.titleError).toBeNull();
    act(() => result.current.submit());
    expect(onSave).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({ titleError: 'Give it a name first', nudge: 1 });
  });

  it('closes an edit with no change, and never saves an empty title', () => {
    const { result, onSave, onClose } = open({ task: task() });
    act(() => result.current.submit());
    expect(onSave).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
    act(() => result.current.set({ title: ' ', priority: 'high' }));
    act(() => result.current.submit());
    expect(onSave.mock.calls[0][0]).toMatchObject({ title: 'Clean the gutters', priority: 'high' });
  });

  it('saves over the row as it is now, not as the sheet opened', () => {
    const { result, onSave } = open({ task: task() });
    live.rows = [task({ done: true, completed_at: 'now' })];
    act(() => result.current.set({ notes: 'Ladder is at Dad’s' }));
    act(() => result.current.submit());
    expect(onSave.mock.calls[0][0]).toMatchObject({ done: true, completed_at: 'now', notes: 'Ladder is at Dad’s' });
    // A finished to-do offers only Comment.
    expect(result.current.moves.map((m) => m.id)).toEqual(['comment']);
  });

  it('a date changed by hand leaves the moving template, a snooze does not', () => {
    const moving = task({ template_key: 'moving:keys', offset_days: 3 });
    const byHand = open({ task: moving });
    act(() => byHand.result.current.setDue(addDaysISO(today, 2)));
    act(() => byHand.result.current.submit());
    expect(byHand.onSave.mock.calls[0][0]).toMatchObject({ template_key: null, offset_days: null });
    const snoozed = open({ task: moving });
    act(() => snoozed.result.current.snooze('1d'));
    act(() => snoozed.result.current.submit());
    expect(snoozed.onSave.mock.calls[0][0]).toMatchObject({ due_date: addDaysISO(today, 1), template_key: 'moving:keys' });
  });

  it('Done ticks it off with the edits, through the one way a to-do is ticked', () => {
    const { result, onSave, onClose } = open({ task: task({ recurrence_days: 7 }) });
    act(() => result.current.set({ priority: 'high' }));
    act(() => result.current.moves.find((m) => m.id === 'done')!.onPress());
    expect(saveTaskDone).toHaveBeenCalledWith(expect.objectContaining({ id: 't1', priority: 'high' }), true);
    // A save of its own would carry the row from before the tick.
    expect(onSave).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it('Just me is one person, and Anyone clears', () => {
    const { result } = open();
    act(() => result.current.pickWho(JUST_ME_ID));
    expect(result.current).toMatchObject({ who: [JUST_ME_ID], whoLabel: 'Just me', whoSet: true });
    act(() => result.current.pickWho(''));
    expect(result.current).toMatchObject({ who: [], whoLabel: 'Anyone', whoSet: false });
  });
});
