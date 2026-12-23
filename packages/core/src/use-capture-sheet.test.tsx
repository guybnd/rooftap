// @vitest-environment jsdom

import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GlobalHit } from './hooks/use-global-search-index';
import { useCaptureSheet } from './use-capture-sheet';

const state = vi.hoisted(() => ({ rows: {} as Record<string, unknown[]>, popup: true, ask: true, opened: vi.fn(), storesFor: vi.fn() }));
vi.mock('./data/stores', () => {
  const store = (name: string) => () => ({ peek: () => Object.fromEntries((state.rows[name] ?? []).map((r) => [(r as { id: string }).id, r])) });
  return { householdTasks$: store('tasks'), groceryItems$: store('groceries'), costItems$: store('costs'), setupItems$: store('setup') };
});
vi.mock('./data/create-group-store', () => ({ useReconnectSync: () => {}, useStoreHelpers: () => ({ writeRow: vi.fn(), patchRow: vi.fn(), softDeleteRow: vi.fn() }) }));
vi.mock('./modules-store', () => ({ useModules: () => ({ feature: () => state.ask, enabled: {} }) }));
vi.mock('./store-modules', () => ({ syncedGroupId: () => 'g' }));
vi.mock('./modules/setup/use-setup-list', () => ({ useSetupStores: (id: string | null) => (state.storesFor(id), { stores: [], addStore: vi.fn() }) }));
vi.mock('./modules/assistant/assistant-popup', () => ({ openAssistantPopup: (r: unknown) => (state.opened(r), state.popup) }));

function render(query = '') {
  const close = vi.fn();
  const go = vi.fn();
  return { close, go, ...renderHook(() => useCaptureSheet({ groupId: 'g', currentUserId: 'u', isOnline: true, open: true, query, close, go })) };
}

describe('useCaptureSheet', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(state, { popup: true, ask: true });
    state.rows = {
      tasks: [{ id: 't1', title: 'Fix tap', deleted: false }],
      groceries: [{ id: 'g1', name: 'Milk', deleted: false }, { id: 'g2', name: 'Eggs', deleted: true }],
      setup: [{ id: 's1', name: 'Lamp', room: 'Hall', deleted: false }],
    };
  });

  it('opens the item that already has the typed name, and a new one otherwise', () => {
    const { result, close } = render();
    act(() => result.current.addAs('grocery', ' milk '));
    expect(result.current.editor).toMatchObject({ kind: 'grocery', item: { id: 'g1' }, name: '' });
    expect(close).toHaveBeenCalledOnce();
    act(() => result.current.addAs('grocery', 'Eggs'));
    expect(result.current.editor).toEqual({ kind: 'grocery', item: undefined, name: 'Eggs' });
    act(() => result.current.addAs('task', 'fix tap'));
    expect(result.current.editor).toMatchObject({ kind: 'task', item: { id: 't1' } });
    act(() => result.current.closeEditor());
    expect(result.current.editor).toBeNull();
  });

  it('opens a hit in its editor or on its page', () => {
    const { result, go } = render();
    act(() => result.current.openHit({ section: 'tasks', id: 't1' } as GlobalHit));
    expect(result.current.editor).toMatchObject({ kind: 'task', item: { id: 't1' } });
    act(() => result.current.openHit({ section: 'recipes', id: 'r1', href: '/recipes/r1' } as GlobalHit));
    expect(go).toHaveBeenCalledWith('/recipes/r1');
  });

  it('asks in the pop-up chat, or on the chat page where there is none', () => {
    const { result, go, close } = render('what is for dinner?');
    expect(result.current.asking).toBe(true);
    act(() => result.current.ask('  '));
    expect(state.opened).not.toHaveBeenCalled();
    act(() => result.current.ask(' what is for dinner? '));
    expect(state.opened).toHaveBeenCalledWith({ ask: 'what is for dinner?' });
    expect(close).toHaveBeenCalledOnce();
    expect(go).not.toHaveBeenCalled();
    state.popup = false;
    act(() => result.current.ask('a & b'));
    expect(go).toHaveBeenLastCalledWith('/assistant/new?kind=quick&ask=a%20%26%20b');
    act(() => result.current.openChat());
    expect(go).toHaveBeenLastCalledWith('/assistant/new?kind=quick');
  });

  it('reads the setup stores and rooms only for the setup editor, and keeps the recipe one mounted', () => {
    const { result } = render();
    expect(state.storesFor).toHaveBeenLastCalledWith(null);
    expect(result.current.recipeMounted).toBe(false);
    act(() => result.current.add('setup'));
    expect(state.storesFor).toHaveBeenLastCalledWith('g');
    expect(result.current.setupRooms).toEqual(['Hall']);
    act(() => result.current.add('recipe'));
    act(() => result.current.closeEditor());
    expect(result.current.recipeMounted).toBe(true);
  });
});
