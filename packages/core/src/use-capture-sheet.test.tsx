// @vitest-environment jsdom

import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { onAssistantPopup } from './assistant-door';
import type { GlobalHit } from './hooks/use-global-search-index';
import { buildLibraryMap } from './modules/groceries/item-library';
import { useGroceryItemForm } from './modules/groceries/use-grocery-item-form';
import { useCaptureSheet } from './use-capture-sheet';

const state = vi.hoisted(() => ({ rows: {} as Record<string, unknown[]>, on: ['groceries'], ask: true, opened: vi.fn(), storesFor: vi.fn(), auxFor: vi.fn(), refreshAux: vi.fn(), libMap: new Map() }));
vi.mock('./data/stores', () => {
  const store = (name: string) => () => ({ peek: () => Object.fromEntries((state.rows[name] ?? []).map((r) => [(r as { id: string }).id, r])) });
  return { householdTasks$: store('tasks'), groceryItems$: store('groceries'), costItems$: store('costs'), setupItems$: store('setup') };
});
vi.mock('./data/stores/grocery-items-store', () => ({ groceryItems$: vi.fn() }));
vi.mock('./data/create-group-store', () => ({ createGroupStore: () => ({}), useReconnectSync: () => {}, useStoreHelpers: () => ({ writeRow: vi.fn(), patchRow: vi.fn(), softDeleteRow: vi.fn() }) }));
vi.mock('./modules-store', () => ({ useModules: () => ({ feature: () => state.ask, enabled: new Set(state.on) }) }));
vi.mock('./store-modules', () => ({ syncedGroupId: () => 'g' }));
vi.mock('./modules/setup/use-setup-list', () => ({ useSetupStores: (id: string | null) => (state.storesFor(id), { stores: [], addStore: vi.fn() }) }));
vi.mock('./modules/groceries/use-grocery-aux', () => ({ useGroceryAux: (id: string | null) => (state.auxFor(id), { customAisles: [{ name: 'Pets' }], libMap: state.libMap, refresh: state.refreshAux }) }));

let popupHost: (() => void) | null = null;

function render(query = '') {
  const close = vi.fn();
  const go = vi.fn();
  return { close, go, ...renderHook(() => useCaptureSheet({ groupId: 'g', currentUserId: 'u', isOnline: true, open: true, query, close, go })) };
}

describe('useCaptureSheet', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.ask = true;
    popupHost?.();
    popupHost = onAssistantPopup(state.opened);
    state.rows = {
      tasks: [{ id: 't1', title: 'Fix tap', deleted: false }],
      groceries: [{ id: 'g1', name: 'Milk', deleted: false }, { id: 'g2', name: 'Eggs', deleted: true }],
      setup: [{ id: 's1', name: 'Lamp', room: 'Hall', deleted: false }],
    };
  });

  it('opens the item that already has the typed name, and a new one otherwise', () => {
    const { result, close } = render();
    act(() => result.current.addAs('grocery', ' milk '));
    expect(result.current.editor).toMatchObject({ kind: 'grocery', item: { id: 'g1' }, name: '', need: true });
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
    popupHost?.();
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

  it('fills in the price the household last paid, not the built-in one', () => {
    state.libMap = buildLibraryMap([{ item_name: 'Oat milk', typical_price_cents: 777, shelf_life_days: null, aisle: null }]);
    const { result } = render();
    expect(state.auxFor).toHaveBeenLastCalledWith(null);
    act(() => result.current.addAs('grocery', 'Oat'));
    expect(state.auxFor).toHaveBeenLastCalledWith('g');
    const form = renderHook(() =>
      useGroceryItemForm({ open: true, groupId: 'g', currentUserId: 'u', name: 'Oat', library: result.current.groceryLibrary, onSave: vi.fn(), onClose: vi.fn() }),
    );
    act(() => form.result.current.setName('Oat milk'));
    expect(form.result.current.priceCents).toBe(777);
    expect(result.current.customAisles.map((a) => a.name)).toEqual(['Pets']);
  });

  it('asks for the prices again at each later opening, since the sheet stays mounted', () => {
    state.refreshAux.mockClear();
    const { result } = render();
    act(() => result.current.add('grocery'));
    expect(state.refreshAux).not.toHaveBeenCalled();
    act(() => result.current.closeEditor());
    act(() => result.current.add('grocery'));
    expect(state.refreshAux).toHaveBeenCalledTimes(1);
  });

  it('reads no prices while Groceries is off', () => {
    state.on = [];
    const { result } = render();
    act(() => result.current.add('grocery'));
    expect(state.auxFor).toHaveBeenLastCalledWith(null);
    state.on = ['groceries'];
  });
});
