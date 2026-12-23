// @vitest-environment jsdom

import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAppToast } from './app-toast';
import type { LiveStores } from './modules/assistant/use-live-changes';
import type { CostItem, HouseholdTask, SetupItem } from './types';
import { useLiveRows } from './use-live-rows';

const state = vi.hoisted(() => ({ rows: {} as Record<string, unknown[]>, confirm: vi.fn(async () => true), feel: vi.fn(), reminders: vi.fn(async () => {}) }));
const NONE: unknown[] = [];
vi.mock('./data/stores', () => ({ checklistItems$: () => 'items', recipeIngredients$: () => 'ingredients' }));
vi.mock('./data/create-group-store', () => ({ useReconnectSync: () => {} }));
vi.mock('./data/use-rows', () => ({ useRows: (s: string) => state.rows[s] ?? NONE }));
vi.mock('./data/store-environment', () => ({ storeEnvironmentReady: () => false, envRandomUUID: () => 'next', getStoreEnvironment: () => ({ supabase: {} }) }));
vi.mock('./modules-store', () => ({ useModules: () => ({ feature: () => true, enabled: {} }) }));
vi.mock('./store-modules', () => ({ syncedGroupId: () => 'g' }));
vi.mock('./dialog-store', () => ({ dialog: { confirm: state.confirm } }));
vi.mock('./feel', () => ({ feel: state.feel }));
vi.mock('./modules/costs/cost-reminders', () => ({ deleteCostReminders: state.reminders }));

const message = vi.fn();
const task = (id: string) => ({ id, title: id, done: false, deleted: false }) as unknown as HouseholdTask;

function stores(over: Partial<LiveStores> = {}): LiveStores & { currentUserId: string | null } {
  const writes = Object.fromEntries(['writeTask', 'patchTask', 'softDeleteTask', 'patchCost', 'softDeleteCost', 'patchSetup', 'softDeleteSetup'].map((k) => [k, vi.fn()]));
  return { groupId: 'g', currentUserId: 'me', tasks: [], groceries: [], costItems: [], setupItems: [], recipes: [], checklists: [], shopperWants: [], ...writes, ...over } as unknown as LiveStores & { currentUserId: string | null };
}

describe('useLiveRows', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.rows = {};
    setAppToast({ message, success: vi.fn(), error: vi.fn() } as never);
  });
  afterEach(() => setAppToast(null));

  it('counts quick to-do deletes in one message, and Undo brings all of them back', () => {
    const s = stores({ tasks: [task('a'), task('b')] });
    const changed = vi.fn();
    const { result } = renderHook(() => useLiveRows(s, changed));
    act(() => result.current.taskActions.remove(task('a')));
    act(() => result.current.taskActions.remove(task('b')));
    expect(message.mock.calls.map(([m]) => m)).toEqual(['Task deleted', '2 tasks deleted']);
    act(() => message.mock.calls[1][1].action.run());
    expect(s.patchTask).toHaveBeenCalledWith('a', { deleted: false });
    expect(s.patchTask).toHaveBeenCalledWith('b', { deleted: false });
    expect(changed).toHaveBeenCalledTimes(4);
  });

  it('deletes a cost with its reminders, and offers Undo', () => {
    const s = stores();
    const { result } = renderHook(() => useLiveRows(s));
    act(() => result.current.deleteCost({ id: 'c', name: 'Rent' } as CostItem));
    expect(s.softDeleteCost).toHaveBeenCalledWith('c');
    expect(state.reminders).toHaveBeenCalledOnce();
    act(() => message.mock.calls[0][1].action.run());
    expect(s.patchCost).toHaveBeenCalledWith('c', { deleted: false });
  });

  it('asks before a setup delete, and cheers the item that finishes a room', async () => {
    const lamp = { id: 'l', name: 'Lamp', room: 'Hall', status: 'needed' } as unknown as SetupItem;
    const s = stores({ setupItems: [lamp, { ...lamp, id: 'm', status: 'installed' } as SetupItem] });
    const { result } = renderHook(() => useLiveRows(s));
    act(() => result.current.setSetupStatus(lamp, 'installed'));
    expect(state.feel).toHaveBeenCalledWith('success');
    state.confirm.mockResolvedValueOnce(false);
    await act(() => result.current.deleteSetup(lamp));
    expect(s.softDeleteSetup).not.toHaveBeenCalled();
    await act(() => result.current.deleteSetup(lamp));
    expect(s.softDeleteSetup).toHaveBeenCalledWith('l');
  });

  it("gives a list's items in their order", () => {
    state.rows.items = [{ id: '2', checklist_id: 'x', order: 2 }, { id: '1', checklist_id: 'x', order: 1 }];
    const { result } = renderHook(() => useLiveRows(stores()));
    expect(result.current.checklistItemsOf('x').map((i) => i.id)).toEqual(['1', '2']);
    expect(result.current.checklistItemsOf('y')).toEqual([]);
  });
});
