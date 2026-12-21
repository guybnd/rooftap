// @vitest-environment jsdom
// HOUP-968: Legend's isLoaded turns true only when a store's first server
// pull ends, so a page gated on it showed a skeleton over rows already saved
// on the device until the network answered, and never drew them offline.
import { describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { observable, syncState } from '@legendapp/state';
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
