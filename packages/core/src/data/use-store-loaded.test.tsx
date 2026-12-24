// @vitest-environment jsdom
// HOUP-968: Legend's isLoaded turns true only when a store's first server
// pull ends, so a page gated on it showed a skeleton over rows already saved
// on the device until the network answered, and never drew them offline.
import { describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { observable, syncState } from '@legendapp/state';
import { ObservablePersistLocalStorageBase } from '@legendapp/state/persist-plugins/local-storage';
import { createGroupStore, type SyncedRow } from './create-group-store';
import { fakeCappedServer } from './fake-capped-server';
import { configureStoreEnvironment, type StoreEnvironment } from './store-environment';
import { useRows } from './use-rows';
import { useStoreDrawable, useStoreLoaded } from './use-store-loaded';

function store(rows: Record<string, { id: string; deleted?: boolean }>) {
  const s$ = observable(rows);
  const state = syncState(s$);
  state.isLoaded.set(false);
  state.isPersistLoaded.set(false);
  return { s$, state };
}

describe('useStoreDrawable', () => {
  it('draws saved rows once the device copy loads, before the server pull ends', () => {
    const { s$, state } = store({ a: { id: 'a' } });
    const { result } = renderHook(() => ({ drawable: useStoreDrawable(s$), loaded: useStoreLoaded(s$) }));
    expect(result.current).toEqual({ drawable: false, loaded: false });
    act(() => state.isPersistLoaded.set(true));
    expect(result.current).toEqual({ drawable: true, loaded: false });
  });

  it('waits for the server when the device copy holds no rows', () => {
    const { s$, state } = store({ a: { id: 'a', deleted: true } });
    const { result } = renderHook(() => useStoreDrawable(s$));
    act(() => state.isPersistLoaded.set(true));
    expect(result.current).toBe(false);
    act(() => state.isLoaded.set(true));
    expect(result.current).toBe(true);
  });
});

// HOUP-1176: on a cold start the household goes from none to known in one
// render. The page tracked the store's load state, then read its rows: the read
// opened the store, the saved copy loaded at once, and the page updated itself
// while it was drawing ("Cannot update a component while rendering").
describe('a store with a saved copy, opened while its page draws', () => {
  it('opens before the page listens to it', () => {
    const name = 'reward_schemes';
    const disk = new Map([[`${name}__g`, JSON.stringify({ a: { id: 'a', group_id: 'g', title: 'Passport', deleted: false, created_at: '2026-10-01T00:00:00Z', updated_at: '2026-10-01T00:00:00Z' } })]]);
    const storage = { getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => void disk.set(k, v), removeItem: (k: string) => void disk.delete(k) };
    const plugin = new ObservablePersistLocalStorageBase(storage as unknown as Storage);
    const channel = () => {
      const c = { on: () => c, subscribe: () => c, unsubscribe: () => {} };
      return c;
    };
    configureStoreEnvironment({
      supabase: { from: (t: string) => fakeCappedServer({ [name]: [] }).client.from(t), channel } as never,
      getPersistConfig: (table: string, scope: string) => ({ name: `${table}__${scope}`, plugin }),
      isOnline: () => true,
      isForeground: () => true,
      subscribeReconnect: () => () => {},
      subscribeForeground: () => () => {},
      keyValue: storage,
      randomUUID: () => 'id',
    } as unknown as StoreEnvironment);
    const list = createGroupStore<SyncedRow & { title: string }>({ collection: name as never, storageName: name });
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});

    const { result, rerender } = renderHook(
      ({ groupId }: { groupId: string | null }) => {
        const store$ = list(groupId);
        const ready = useStoreDrawable(store$ as never);
        return { ready, rows: useRows(store$) };
      },
      { initialProps: { groupId: null as string | null } },
    );
    rerender({ groupId: 'g' });
    const said = errors.mock.calls.map((c) => String(c[0]));
    errors.mockRestore();
    expect(result.current.rows.map((r) => r.title)).toEqual(['Passport']);
    expect(said).toEqual([]);
  });
});
