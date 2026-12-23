// @vitest-environment jsdom
// HOUP-1191: what a to-do's row reads and changes, once for the phone and the web, on Tasks, Home and capture search.
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Checklist, ChecklistTaskItem, HouseholdTask } from '../../types';

const state = vi.hoisted(() => ({ off: false }));
vi.mock('../../modules-store', () => ({ useModules: () => ({ feature: () => !state.off, enabled: new Set(['household', 'costs']) }) }));

const { useTaskRow } = await import('./use-task-row');
const { useTaskRowActions } = await import('./use-task-row-actions');

const task = (over: Partial<HouseholdTask> = {}) => ({ id: 't', title: 'Paint', done: false, due_date: '2026-10-19', due_time: null, linked_checklist_id: 'l', assigned_to: null, ...over }) as HouseholdTask;
const lists = { l: { id: 'l' } as Checklist };
const items = { l: [{ id: 'a', is_done: true }, { id: 'b', is_done: false }] as ChecklistTaskItem[] };

beforeEach(() => void (state.off = false));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('useTaskRow', () => {
  const cancelComplete = vi.fn();
  const mount = (t: HouseholdTask, phase: 'idle' | 'snoozing' | 'done-settling' = 'idle') =>
    renderHook((p: { t: HouseholdTask }) => useTaskRow({ task: p.t, exit: { phase, cancelComplete }, checklistsById: lists, checklistItemsByChecklistId: items }), { initialProps: { t } });

  it('finds the linked checklist and how far it is, and none with checklists off', () => {
    expect(mount(task()).result.current).toMatchObject({ checklist: { id: 'l' }, checklistItems: { length: 2 }, checklistProgress: { done: 1, total: 2 } });
    expect(mount(task({ linked_checklist_id: null })).result.current).toMatchObject({ checklist: undefined, checklistItems: [], checklistProgress: null });
    state.off = true;
    expect(mount(task()).result.current).toMatchObject({ checklistsOn: false, checklist: undefined, checklistProgress: null });
  });

  it('ends the row\'s own done look once the tick is saved', () => {
    const { rerender } = mount(task(), 'done-settling');
    rerender({ t: task({ title: 'Paint it' }) });
    expect(cancelComplete).not.toHaveBeenCalled();
    rerender({ t: task({ done: true }) });
    expect(cancelComplete).toHaveBeenCalledTimes(1);
  });

  it('brings a snoozed row back in its new place, and leaves a plain date change alone', () => {
    const snoozing = mount(task(), 'snoozing');
    cancelComplete.mockClear();
    snoozing.rerender({ t: task({ due_time: '15:00' }) });
    expect(cancelComplete).toHaveBeenCalledTimes(1);
    const idle = mount(task());
    cancelComplete.mockClear();
    idle.rerender({ t: task({ due_date: '2026-10-20' }) });
    expect(cancelComplete).not.toHaveBeenCalled();
  });
});

describe('useTaskRowActions', () => {
  it('writes only the field that changed, and tells the badge each time', () => {
    const patchRow = vi.fn();
    const onChanged = vi.fn();
    const { result } = renderHook(() => useTaskRowActions({ patchRow, softDeleteRow: vi.fn(), currentUserId: 'me', onChanged }));
    act(() => {
      result.current.setField(task(), 'due_date', '2026-10-21');
      result.current.setPriority(task(), 'high');
      result.current.reassign(task(), 'you');
      result.current.setField(task(), 'title', ' ');
    });
    expect(patchRow.mock.calls).toEqual([
      ['t', { due_date: '2026-10-21' }],
      ['t', { priority: 'high' }],
      ['t', { assigned_to: 'you' }],
    ]);
    expect(onChanged).toHaveBeenCalledTimes(3);
  });
});
