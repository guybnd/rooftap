// @vitest-environment jsdom
// HOUP-1042: a page's server read starts from its last answer and keeps the
// old object when the server answers the same, so a page draws once.
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearServerReads, clearServerReadsForTests, useServerRead } from './use-server-read';
import { resetReachForTests, setDeviceOnline } from './reach';
import { configureLocalPrefs, localPrefKey } from '../local-prefs';

const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

afterEach(() => {
  clearServerReadsForTests();
  configureLocalPrefs(null);
});

describe('useServerRead', () => {
  it('waits for a scope, then reads once', async () => {
    const read = vi.fn(async () => ({ n: 1 }));
    const { result, rerender } = renderHook(({ scope }) => useServerRead('t.wait', scope, read), { initialProps: { scope: null as string | null } });
    await flush();
    expect(read).not.toHaveBeenCalled();
    expect(result.current.loading).toBe(true);
    rerender({ scope: 'g1' });
    expect(result.current.loading).toBe(true);
    await flush();
    expect(read).toHaveBeenCalledTimes(1);
    expect(result.current.data).toEqual({ n: 1 });
    // A render with a fresh read closure does not read again.
    rerender({ scope: 'g1' });
    await flush();
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('a second page starts from the last answer, and an equal answer keeps the same object', async () => {
    const first = renderHook(() => useServerRead('t.last', 'g1', async () => ({ list: [1, 2] })));
    await flush();
    const answer = first.result.current.data;
    first.unmount();
    let resolve: (v: { list: number[] }) => void = () => {};
    const second = renderHook(() => useServerRead('t.last', 'g1', () => new Promise<{ list: number[] }>((r) => (resolve = r))));
    // Drawn from the last answer before the server says anything.
    expect(second.result.current.loading).toBe(false);
    expect(second.result.current.data).toBe(answer);
    await act(async () => resolve({ list: [1, 2] }));
    expect(second.result.current.data).toBe(answer);
  });

  it('a different answer replaces the last one', async () => {
    let n = 0;
    const { result } = renderHook(() => useServerRead('t.change', 'g1', async () => ({ n: ++n })));
    await flush();
    expect(result.current.data).toEqual({ n: 1 });
    await act(() => result.current.refresh());
    expect(result.current.data).toEqual({ n: 2 });
  });

  it('keeps the answer on this device with keep, for the first open after a cold start', async () => {
    const kept = new Map<string, string>();
    configureLocalPrefs({ getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v), removeItem: (k) => void kept.delete(k), keys: () => [...kept.keys()] });
    const first = renderHook(() => useServerRead('t.keep', 'g1.u1', async () => ({ folders: ['Tax'] }), { keep: true }));
    await flush();
    first.unmount();
    expect(kept.get(localPrefKey('reads.last', 't.keep:g1.u1'))).toBe('{"folders":["Tax"]}');
    clearServerReadsForTests(); // a cold start: nothing in memory
    const second = renderHook(() => useServerRead('t.keep', 'g1.u1', () => new Promise(() => {}), { keep: true }));
    expect(second.result.current.data).toEqual({ folders: ['Tax'] });
    // Another person's scope starts empty.
    const other = renderHook(() => useServerRead('t.keep', 'g1.u2', () => new Promise(() => {}), { keep: true }));
    expect(other.result.current.data).toBeNull();
  });

  it('update changes the answer here, and the next read replaces it', async () => {
    const { result } = renderHook(() => useServerRead('t.update', 'g1', async () => ({ n: 1 })));
    await flush();
    act(() => result.current.update((d) => ({ n: d.n + 10 })));
    expect(result.current.data).toEqual({ n: 11 });
    await act(() => result.current.refresh());
    expect(result.current.data).toEqual({ n: 1 });
  });

  it('a failed first read stops loading and keeps no answer', async () => {
    const onError = vi.fn();
    const { result } = renderHook(() => useServerRead('t.fail', 'g1', async () => { throw new Error('offline'); }, { onError }));
    await flush();
    expect(onError).toHaveBeenCalledTimes(1);
    expect(result.current.loading).toBe(false);
    expect(result.current.data).toBeNull();
  });

  it('an overtaken read drops its answer', async () => {
    const resolvers: ((v: { n: number }) => void)[] = [];
    const { result } = renderHook(() => useServerRead('t.race', 'g1', () => new Promise<{ n: number }>((r) => resolvers.push(r))));
    await flush();
    let second: Promise<void> = Promise.resolve();
    act(() => { second = result.current.refresh(); });
    await act(async () => { resolvers[1]({ n: 2 }); await second; });
    await act(async () => { resolvers[0]({ n: 1 }); });
    expect(result.current.data).toEqual({ n: 2 });
  });

  it('with empty, draws it at once and an equal answer draws nothing', async () => {
    const empty = { list: [] as number[] };
    let renders = 0;
    const { result } = renderHook(() => {
      renders++;
      return useServerRead('t.empty', 'g1', async () => ({ list: [] as number[] }), { empty });
    });
    expect(result.current.data).toBe(empty);
    expect(result.current.loading).toBe(false);
    const before = renders;
    await flush();
    expect(result.current.data).toBe(empty);
    expect(renders).toBe(before);
  });
});

describe('clearServerReads', () => {
  it('removes every kept answer from the device and memory on sign-out', async () => {
    const kept = new Map<string, string>();
    configureLocalPrefs({ getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v), removeItem: (k) => void kept.delete(k), keys: () => [...kept.keys()] });
    const a = renderHook(() => useServerRead('t.out', 'g1.u1', async () => ({ n: 1 }), { keep: true }));
    await flush();
    a.unmount();
    expect([...kept.keys()].some((k) => k.startsWith(localPrefKey('reads.last', 'x').slice(0, -1)))).toBe(true);
    clearServerReads();
    expect(kept.size).toBe(0);
    const b = renderHook(() => useServerRead('t.out', 'g1.u1', () => new Promise(() => {}), { keep: true }));
    expect(b.result.current.data).toBeNull();
  });

  it('a read that failed runs again when the server is back in reach (HOUP-1117)', async () => {
    let up = false;
    const read = vi.fn(async () => {
      if (!up) throw new Error('offline');
      return { n: 1 };
    });
    act(() => setDeviceOnline(false));
    const { result } = renderHook(() => useServerRead('t.again', 'g1', read));
    await flush();
    expect(result.current).toMatchObject({ data: null, loading: false });
    up = true;
    act(() => setDeviceOnline(true));
    await flush();
    expect(result.current.data).toEqual({ n: 1 });
    expect(read).toHaveBeenCalledTimes(2);
    resetReachForTests();
  });
});
