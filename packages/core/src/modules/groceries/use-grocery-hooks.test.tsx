// @vitest-environment jsdom

import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { useGrocerySearch, useGrocerySearchCard } from './use-grocery-search';
import { useGroceryAux } from './use-grocery-aux';
import { useSuggestDismiss } from './use-suggest-dismiss';
import type { GroceryCustomAisle, GroceryItem } from '../../types';

function item(overrides: Partial<GroceryItem> = {}): GroceryItem {
  return {
    id: 'gi1',
    group_id: 'g1',
    name: 'Milk',
    aisle: 'dairy_eggs',
    quantity: null,
    unit: null,
    status: 'needed',
    notes: null,
    assigned_to: null,
    private: false,
    template_key: null,
    sort_order: 0,
    created_by: null,
    updated_by: null,
    created_at: '2026-06-01T00:00:00.000Z',
    updated_at: '2026-06-01T00:00:00.000Z',
    deleted: false,
    recurrence_days: null,
    status_changed_at: null,
    last_purchased_at: null,
    last_price: null,
    lowest_price: null,
    expiry_date: null,
    shelf_life_days: null,
    price_cents: null,
    is_essential: false,
    recipe_note: null,
    recipe_source_id: null,
    re_add_snoozed_until: null,
    re_add_dismissed_at: null,
    ...overrides,
  } as GroceryItem;
}

afterEach(() => {
  vi.useRealTimers();
});

describe('useGrocerySearch', () => {
  const items = [item({ id: 'milk' }), item({ id: 'cheese', name: 'Cheese' }), item({ id: 'bread', name: 'Bread', aisle: 'bakery' })];

  it('passes everything through with no query', () => {
    const { result } = renderHook(() => useGrocerySearch(items, '', []));
    expect(result.current.searchedItems).toBe(items);
  });

  it('keeps the quantity apart and lists a named aisle', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ q }) => useGrocerySearch(items, q, []), { initialProps: { q: '' } });
    rerender({ q: '2 bread' });
    act(() => {
      vi.advanceTimersByTime(350);
    });
    expect(result.current.searchEntry.name).toBe('bread');
    expect(result.current.searchedItems.map((i) => i.id)).toEqual(['bread']);

    rerender({ q: 'dairy' });
    act(() => {
      vi.advanceTimersByTime(350);
    });
    expect(result.current.searchedItems.map((i) => i.id).sort()).toEqual(['cheese', 'milk']);
  });

  it('finds name typos at once for the results card, with nothing for a blank query', () => {
    const { result, rerender } = renderHook(({ q }) => useGrocerySearch(items, q, []), { initialProps: { q: '' } });
    expect(result.current.nameHits).toEqual([]);
    rerender({ q: 'chese' });
    // No timers advanced: the card never waits on the list's debounce.
    expect(result.current.nameHits.map((i) => i.id)).toEqual(['cheese']);
  });
});

/** A thenable query builder that resolves to `rows`, like supabase-js. */
function query(rows: unknown[]) {
  const q: Record<string, unknown> = {
    then: (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => Promise.resolve({ data: rows, error: null }).then(res, rej),
  };
  for (const m of ['select', 'eq', 'order', 'limit']) q[m] = () => q;
  return q;
}

/** A client whose grocery_aisles read returns `aisles` and whose item library read returns `library`. */
function fakeClient(aisles: Partial<GroceryCustomAisle>[], library: unknown[] = []) {
  return { from: (table: string) => query(table === 'grocery_aisles' ? aisles : library) } as unknown as SupabaseClient;
}

describe('useGroceryAux', () => {
  it('loads the aisles and keeps the same object across renders', async () => {
    const client = fakeClient([{ id: 'a1', name: 'Pets', sort_order: 0 }]);
    const getClient = () => client;
    const { result, rerender } = renderHook(() => useGroceryAux('g1', getClient));
    await waitFor(() => expect(result.current.customAisles.map((a) => a.name)).toEqual(['Pets']));
    const first = result.current;
    rerender();
    expect(result.current).toBe(first);
  });

  it("reads the aisles again when an item lands in one another member made", async () => {
    let rows = [{ id: 'a1', name: 'Pets', sort_order: 0 }];
    const getClient = () => fakeClient(rows);
    const { result, rerender } = renderHook(({ items }) => useGroceryAux('g3', getClient, items), { initialProps: { items: [item()] } });
    await waitFor(() => expect(result.current.customAisles).toHaveLength(1));
    rows = [...rows, { id: 'a2', name: 'Garden', sort_order: 1 }];
    rerender({ items: [item(), item({ id: 'gi2', aisle: 'Garden' })] });
    await waitFor(() => expect(result.current.customAisles.map((a) => a.name)).toEqual(['Pets', 'Garden']));
  });

  it('after a first read that failed, an item in an unknown aisle asks again', async () => {
    let online = false;
    const getClient = vi.fn(() => {
      if (!online) throw new Error('offline');
      return fakeClient([{ id: 'a1', name: 'Garden', sort_order: 0 }]);
    });
    const { result, rerender } = renderHook(({ items }) => useGroceryAux('g5', getClient, items), { initialProps: { items: [item()] } });
    await act(async () => {});
    expect(getClient).toHaveBeenCalledTimes(1);
    online = true;
    rerender({ items: [item(), item({ id: 'gi2', aisle: 'Garden' })] });
    await waitFor(() => expect(result.current.customAisles.map((a) => a.name)).toEqual(['Garden']));
  });

  it('keeps the aisles and prices it has when a later read fails', async () => {
    let failing = false;
    const failed = { ...query([]), then: (res: (v: unknown) => unknown) => Promise.resolve({ data: null, error: { message: 'offline' } }).then(res) };
    for (const m of ['select', 'eq', 'order', 'limit'] as const) (failed as Record<string, unknown>)[m] = () => failed;
    const good = fakeClient([{ id: 'a1', name: 'Pets', sort_order: 0 }], [{ item_name: 'Oat milk', typical_price_cents: 777 }]);
    const from = vi.fn(() => failed);
    const getClient = () => (failing ? ({ from } as unknown as SupabaseClient) : good);
    const { result } = renderHook(() => useGroceryAux('g4', getClient));
    await waitFor(() => expect(result.current.customAisles).toHaveLength(1));
    failing = true;
    await act(async () => result.current.refresh());
    expect(from).toHaveBeenCalled();
    expect(result.current.customAisles).toHaveLength(1);
    expect(result.current.priceFor('Oat milk')).toBe(777);
  });

  it('fetches nothing without a group, and survives a client that throws', async () => {
    const getClient = vi.fn(() => {
      throw new Error('not bound');
    });
    const { result, rerender } = renderHook(({ g }) => useGroceryAux(g, getClient), { initialProps: { g: null as string | null } });
    expect(getClient).not.toHaveBeenCalled();
    // A household with no last answer (the test above read g1's).
    rerender({ g: 'g2' });
    await waitFor(() => expect(getClient).toHaveBeenCalled());
    expect(result.current.customAisles).toEqual([]);
  });
});

describe('useSuggestDismiss', () => {
  it('runs a stored choice without asking or saving', () => {
    const hide = vi.fn();
    const archive = vi.fn();
    const getClient = vi.fn();
    const { result } = renderHook(() => useSuggestDismiss({ hide, archive, stored: 'archive', refresh: vi.fn(), getClient }));
    expect(result.current.dismissAction).toBe('archive');
    act(() => result.current.dismiss(item(), 'archive'));
    expect(archive).toHaveBeenCalledTimes(1);
    expect(getClient).not.toHaveBeenCalled();
  });

  it('remembers the first pick at once and saves it', async () => {
    const hide = vi.fn();
    const upsert = vi.fn(() => Promise.resolve({ error: null }));
    const client = {
      auth: { getUser: () => Promise.resolve({ data: { user: { id: 'u1' } } }) },
      from: () => ({ upsert }),
    } as unknown as SupabaseClient;
    const refresh = vi.fn();
    const { result } = renderHook(() => useSuggestDismiss({ hide, archive: vi.fn(), stored: null, refresh, getClient: () => client }));
    expect(result.current.dismissAction).toBeNull();
    act(() => result.current.dismiss(item(), 'not_now'));
    expect(hide).toHaveBeenCalledTimes(1);
    expect(result.current.dismissAction).toBe('not_now');
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({ user_id: 'u1', grocery_suggest_dismiss: 'not_now' }),
      { onConflict: 'user_id' }
    );
  });

  it('keeps the pick when the client is not bound yet', () => {
    const refresh = vi.fn();
    const { result } = renderHook(() =>
      useSuggestDismiss({
        hide: vi.fn(),
        archive: vi.fn(),
        stored: null,
        refresh,
        getClient: () => {
          throw new Error('not bound');
        },
      })
    );
    expect(() => act(() => result.current.dismiss(item(), 'not_now'))).not.toThrow();
    expect(result.current.dismissAction).toBe('not_now');
  });
});

describe('useGrocerySearchCard', () => {
  const items = [item({ id: 'milk', status: 'have' }), item({ id: 'bread', name: 'Bread', aisle: 'bakery' })];

  it('shows the card and keeps the whole list under it', () => {
    const { result } = renderHook(() => useGrocerySearchCard({ items, library: [], search: 'mil', customAisles: [], off: false }));
    expect(result.current.show).toBe(true);
    expect(result.current.listSearching).toBe(false);
    expect(result.current.listItems).toBe(items);
  });

  it('leaves the search to the list when off (Select, reorder) or for a bare aisle name', () => {
    const off = renderHook(() => useGrocerySearchCard({ items, library: [], search: 'mil', customAisles: [], off: true }));
    expect(off.result.current.show).toBe(false);
    expect(off.result.current.listSearching).toBe(true);
    const aisle = renderHook(() => useGrocerySearchCard({ items, library: [], search: 'dairy', customAisles: [], off: false }));
    expect(aisle.result.current.show).toBe(false);
  });

  it('offers Add on an empty list (a new household typing its first item)', () => {
    const { result } = renderHook(() => useGrocerySearchCard({ items: [], library: [], search: 'milk', customAisles: [], off: false }));
    expect(result.current.show).toBe(true);
    expect(result.current.results.addName).toBe('milk');
  });
});
