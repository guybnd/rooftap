// @vitest-environment jsdom
// The one hook behind settings panels: a change shows at once, saves in order,
// and a refused one takes back only itself.
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAppToast } from '../app-toast';
import { useServerSetting } from './use-server-setting';

interface Prefs {
  a: boolean;
  b: boolean;
}

const said = { message: vi.fn(), success: vi.fn(), error: vi.fn() };
beforeEach(() => setAppToast(said));
afterEach(() => {
  setAppToast(null);
  vi.clearAllMocks();
});

const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

/** A promise the test answers by hand. */
function later<T>() {
  let answer!: (value: T) => void;
  let refuse!: (err: Error) => void;
  const promise = new Promise<T>((res, rej) => {
    answer = res;
    refuse = rej;
  });
  return { promise, answer, refuse };
}

async function open(start: Prefs = { a: false, b: false }) {
  const hook = renderHook(() => useServerSetting<Prefs>(async () => start));
  await flush();
  return hook.result;
}

describe('useServerSetting', () => {
  it('shows a change at once and keeps the server answer', async () => {
    const setting = await open();
    const save = later<Prefs>();
    act(() => void setting.current.change((s) => ({ ...s, a: true }), () => save.promise));
    expect(setting.current.value).toEqual({ a: true, b: false });
    save.answer({ a: true, b: true });
    await flush();
    expect(setting.current.value).toEqual({ a: true, b: true });
  });

  it('a refused change takes back only itself and says why', async () => {
    const setting = await open();
    const first = later<Prefs>();
    const second = later<Prefs>();
    act(() => void setting.current.change((s) => ({ ...s, a: true }), () => first.promise));
    act(() => void setting.current.change((s) => ({ ...s, b: true }), () => second.promise));
    first.refuse(new Error('Only an owner can do that.'));
    await flush();
    expect(setting.current.value).toEqual({ a: false, b: true });
    expect(said.error.mock.calls[0][0]).toBe('Only an owner can do that.');
    second.answer({ a: false, b: true });
    await flush();
    expect(setting.current.value).toEqual({ a: false, b: true });
  });

  it('sends saves one after another, each with the changes before it', async () => {
    const setting = await open();
    const first = later<void>();
    const sent: Prefs[] = [];
    act(() => void setting.current.change((s) => ({ ...s, a: true }), (next) => { sent.push(next); return first.promise; }));
    act(() => void setting.current.change((s) => ({ ...s, b: true }), async (next) => { sent.push(next); }));
    await flush();
    expect(sent).toEqual([{ a: true, b: false }]);
    first.answer();
    await flush();
    expect(sent).toEqual([{ a: true, b: false }, { a: true, b: true }]);
    expect(setting.current.value).toEqual({ a: true, b: true });
  });

  it('drops a load that left before a save landed, and asks again', async () => {
    const loads: ReturnType<typeof later<Prefs>>[] = [];
    const { result } = renderHook(() => useServerSetting<Prefs>(() => { const l = later<Prefs>(); loads.push(l); return l.promise; }));
    loads[0].answer({ a: false, b: false });
    await flush();
    act(() => void result.current.reload());
    await act(async () => void (await result.current.change((s) => ({ ...s, a: true }), async (next) => next)));
    loads[1].answer({ a: false, b: false });
    await flush();
    expect(result.current.value).toEqual({ a: true, b: false });
    loads[2].answer({ a: true, b: true });
    await flush();
    expect(result.current.value).toEqual({ a: true, b: true });
    expect(loads).toHaveLength(3);
  });

  it.each(['the save', 'the load'])('a save made for last month never lands on this one, when %s answers first', async (first) => {
    const limits = { april: 1, may: 1 };
    const loads: (() => void)[] = [];
    const save = later<void>();
    const { result, rerender } = renderHook(
      ({ month }: { month: 'april' | 'may' }) =>
        useServerSetting(() => new Promise<{ month: string; limit: number }>((r) => void loads.push(() => r({ month, limit: limits[month] }))), { key: month }),
      { initialProps: { month: 'april' as 'april' | 'may' } },
    );
    loads[0]();
    await flush();
    act(() => void result.current.change((u) => ({ ...u, limit: 5 }), () => save.promise));
    rerender({ month: 'may' });
    const saveLands = async () => {
      limits.may = 5;
      save.answer();
      await flush();
    };
    if (first === 'the save') await saveLands();
    loads[1]();
    await flush();
    if (first === 'the load') await saveLands();
    loads.slice(2).forEach((answer) => answer());
    await flush();
    expect(result.current.value).toEqual({ month: 'may', limit: 5 });
  });

  it('takes a slow answer even when a newer load has started, but never after that one is in', async () => {
    const loads: ReturnType<typeof later<string>>[] = [];
    const { result } = renderHook(() => useServerSetting<string>(() => { const l = later<string>(); loads.push(l); return l.promise; }));
    act(() => void result.current.reload());
    act(() => void result.current.reload());
    loads[0].answer('first');
    await flush();
    expect(result.current.value).toBe('first');
    loads[2].answer('third');
    await flush();
    loads[1].answer('second');
    await flush();
    expect(result.current.value).toBe('third');
  });

  it('asks the server when an answer comes with no value to put it on', async () => {
    let online = false;
    const { result } = renderHook(() => useServerSetting<string[]>(async () => { if (!online) throw new Error('offline'); return ['a', 'b']; }));
    await flush();
    online = true;
    act(() => result.current.replace((list) => [...list, 'b']));
    await flush();
    expect(result.current.value).toEqual(['a', 'b']);
  });

  it('hides a setting the server refuses to show, and clears another month that fails', async () => {
    const refused = renderHook(() => useServerSetting<Prefs>(() => Promise.reject(Object.assign(new Error('no'), { status: 403 }))));
    await flush();
    expect(refused.result.current).toMatchObject({ hidden: true, failed: true, value: null });

    const { result, rerender } = renderHook(
      ({ month }) => useServerSetting<string>(() => (month === 'may' ? Promise.reject(new Error('offline')) : Promise.resolve(month)), { key: month, onLoadError: 'clear' }),
      { initialProps: { month: 'april' } },
    );
    await flush();
    expect(result.current.value).toBe('april');
    rerender({ month: 'may' });
    await flush();
    expect(result.current).toMatchObject({ value: null, hidden: false });
  });

  it("clears last month's value when this month fails, also after a change made in between", async () => {
    const may = later<{ month: string; limit: number }>();
    const { result, rerender } = renderHook(
      ({ month }) => useServerSetting(() => (month === 'may' ? may.promise : Promise.resolve({ month, limit: 1 })), { key: month, onLoadError: 'clear' }),
      { initialProps: { month: 'april' } },
    );
    await flush();
    rerender({ month: 'may' });
    await act(async () => void (await result.current.change((v) => ({ ...v, limit: 5 }), async () => {})));
    may.refuse(new Error('offline'));
    await flush();
    expect(result.current).toMatchObject({ value: null, failed: true });
  });

  it('loads nothing until it is enabled', async () => {
    const load = vi.fn(async () => ({ a: false, b: false }));
    const { rerender } = renderHook(({ enabled }) => useServerSetting<Prefs>(load, { enabled }), { initialProps: { enabled: false } });
    await flush();
    expect(load).not.toHaveBeenCalled();
    rerender({ enabled: true });
    await flush();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('runs other work after the changes before it, and names a failure inline', async () => {
    const setting = await open();
    const save = later<Prefs>();
    const order: string[] = [];
    act(() => void setting.current.change((s) => ({ ...s, a: true }), async () => { const v = await save.promise; order.push('save'); return v; }));
    act(() => void setting.current.run(async () => { order.push('disconnect'); throw new Error('Not now.'); }, { failed: 'x', show: 'inline' }));
    expect(setting.current.busy).toBe('work');
    save.answer({ a: true, b: false });
    await flush();
    expect(order).toEqual(['save', 'disconnect']);
    expect(setting.current).toMatchObject({ busy: null, error: 'Not now.' });
    expect(said.error).not.toHaveBeenCalled();
  });
});
