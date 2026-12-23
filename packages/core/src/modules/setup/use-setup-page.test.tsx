// @vitest-environment jsdom

import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SetupItem } from '../../types';
import { useSetupPage } from './use-setup-page';

const state = vi.hoisted(() => ({
  items: [] as unknown[],
  patchRow: vi.fn(),
  softDeleteRow: vi.fn(),
  confirm: vi.fn(async () => true),
  feel: vi.fn(),
  docs: true,
}));
vi.mock('./use-setup-list', async (real) => ({
  ...(await real<object>()),
  useSetupItems: () => ({ items: state.items, loaded: true, writeRow: vi.fn(), patchRow: state.patchRow, softDeleteRow: state.softDeleteRow, refresh: vi.fn() }),
  useSetupStores: () => ({ stores: [], addStore: vi.fn() }),
  useSetupRowPortals: () => ({ commentSummaries: {}, docLinks: { a: { id: 'doc' } }, refreshComments: vi.fn() }),
  useSeedSetupTemplates: () => ({ seed: vi.fn(), isSeeding: false }),
}));
vi.mock('../../modules-store', () => ({ useModules: () => ({ feature: () => state.docs, isEnabled: () => true }) }));
vi.mock('../../dialog-store', () => ({ dialog: { confirm: state.confirm } }));
vi.mock('../../feel', () => ({ feel: state.feel }));

const item = (id: string, room: string, sort_order: number, status = 'needed') => ({ id, name: id, room, sort_order, status, deleted: false }) as unknown as SetupItem;
const render = () => renderHook(() => useSetupPage({ groupId: 'g', currentUserId: 'u' }));

describe('useSetupPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.docs = true;
    state.items = [item('a', 'Kitchen', 0), item('b', 'Kitchen', 1, 'installed'), item('c', 'Bath', 0)];
  });

  it('counts, and shows a document only while Documents is on', () => {
    const { result, rerender } = render();
    expect(result.current.overall.total).toBe(3);
    expect(result.current.doneCount).toBe(1);
    expect(result.current.docOf('a')).toMatchObject({ id: 'doc' });
    state.docs = false;
    rerender();
    expect(result.current.docOf('a')).toBeUndefined();
  });

  it('celebrates the item that finishes its room, and ignores the status it already has', () => {
    const { result } = render();
    act(() => result.current.setStatus(state.items[0] as SetupItem, 'installed'));
    expect(state.patchRow).toHaveBeenCalledWith('a', { status: 'installed' });
    expect(state.feel).toHaveBeenLastCalledWith('celebrate');
    act(() => result.current.setStatus(state.items[1] as SetupItem, 'installed'));
    expect(state.patchRow).toHaveBeenCalledOnce();
  });

  it('reorders the whole list even with a search on', () => {
    vi.useFakeTimers();
    const { result } = render();
    act(() => result.current.filters.setSearch('zzzz'));
    // The search waits for a pause in the typing.
    act(() => void vi.advanceTimersByTime(300));
    vi.useRealTimers();
    expect(result.current.rooms).toHaveLength(0);
    act(() => result.current.modes.startReorder());
    expect(result.current.rooms).toHaveLength(2);
  });

  it('asks once before a bulk delete and keeps the selection on no', async () => {
    const { result } = render();
    act(() => result.current.modes.toggleSelectMode());
    act(() => result.current.modes.toggleSelect('a'));
    act(() => result.current.modes.toggleSelect('c'));
    expect(result.current.bulk.label).toBe('2 selected');
    state.confirm.mockResolvedValueOnce(false);
    await act(() => result.current.bulk.remove());
    expect(state.softDeleteRow).not.toHaveBeenCalled();
    expect(result.current.modes.selectedIds.size).toBe(2);
    await act(() => result.current.bulk.remove());
    expect(state.softDeleteRow.mock.calls.map(([id]) => id)).toEqual(['a', 'c']);
    expect(result.current.modes.selectMode).toBe(false);
  });
});
