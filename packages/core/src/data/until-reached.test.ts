// HOUP-1116: a pull asks again the moment the server is back, also when the
// sign-in ran out while the phone was offline.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { untilReached } from './create-group-store';
import { RESUME_FIRST_MS, RESUME_STEP_MS, createResumeStagger } from './resume-stagger';
import { configureStoreEnvironment, type StoreEnvironment } from './store-environment';
import { resetReachForTests, setDeviceOnline, watchedFetch } from './reach';

const failed = { error: { message: 'Failed to fetch' } };
const rows = { data: [], error: null };
const flush = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  resetReachForTests();
  vi.useRealTimers();
});

describe('untilReached', () => {
  it('hands an error back at once while the server is in reach', async () => {
    const ask = vi.fn(async () => failed);
    expect(await untilReached<typeof failed>(ask, () => true)).toBe(failed);
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('asks again the moment the server is back, not after the pause', async () => {
    setDeviceOnline(false);
    let online = false;
    const ask = vi.fn(async () => (online ? rows : failed));
    const done = vi.fn();
    void untilReached<typeof failed | typeof rows>(ask, () => true).then(done);
    await vi.advanceTimersByTimeAsync(40_000);
    const tries = ask.mock.calls.length;
    expect(tries).toBeLessThan(8);
    online = true;
    setDeviceOnline(true);
    await flush();
    expect(ask).toHaveBeenCalledTimes(tries + 1);
    expect(done).toHaveBeenCalledWith(rows);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('waits for a sign-in that ran out offline to renew after the server is back', async () => {
    setDeviceOnline(false);
    let renewed = false;
    const done = vi.fn();
    void untilReached(async () => {
      if (!renewed) throw new Error('nobody signed in');
      return rows;
    }, () => true).then(done);
    await vi.advanceTimersByTimeAsync(3_600_000);
    setDeviceOnline(true);
    await vi.advanceTimersByTimeAsync(55_000);
    expect(done).not.toHaveBeenCalled();
    renewed = true;
    await vi.advanceTimersByTimeAsync(5_000);
    expect(done).toHaveBeenCalledWith(rows);
  });

  it('gives up when nobody is signed in for longer than that, or someone else took over', async () => {
    setDeviceOnline(false);
    const nobody = async (): Promise<typeof rows> => {
      throw new Error('nobody signed in');
    };
    const signedOut = vi.fn();
    void untilReached(nobody, () => true).catch(signedOut);
    await vi.advanceTimersByTimeAsync(5_000);
    setDeviceOnline(true);
    await vi.advanceTimersByTimeAsync(85_000);
    expect(signedOut).toHaveBeenCalled();
    setDeviceOnline(false);
    await expect(untilReached(nobody, () => false)).rejects.toThrow('nobody signed in');
  });

  it('wakes the waiting pulls one at a time, the page on screen first', async () => {
    const queue = createResumeStagger();
    configureStoreEnvironment({
      staggerCatchUp: (run: () => void, collection: string) => queue.add(run, collection === 'on_screen' ? 0 : 3),
      cancelCatchUp: (run: () => void) => queue.remove(run),
      subscribeForeground: () => () => {},
    } as unknown as StoreEnvironment);
    setDeviceOnline(false);
    let online = false;
    const asked: string[] = [];
    const pull = (name: string) =>
      void untilReached<typeof failed | typeof rows>(async () => {
        if (online) asked.push(name);
        return online ? rows : failed;
      }, () => true, name);
    for (let i = 0; i < 25; i++) pull(`list_${i}`);
    pull('on_screen');
    await flush();
    online = true;
    setDeviceOnline(true);
    await flush();
    expect(asked).toEqual([]);
    await vi.advanceTimersByTimeAsync(RESUME_FIRST_MS);
    expect(asked).toEqual(['on_screen']);
    await vi.advanceTimersByTimeAsync(RESUME_STEP_MS);
    expect(asked).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(RESUME_STEP_MS * 24);
    expect(asked).toHaveLength(26);
  });

  it('spaces them out too when the server comes back and the network never left', async () => {
    const queue = createResumeStagger();
    configureStoreEnvironment({
      staggerCatchUp: (run: () => void) => queue.add(run),
      subscribeForeground: () => () => {},
    } as unknown as StoreEnvironment);
    let up = false;
    const inTick = new Map<number, number>();
    const ask = watchedFetch(async () => {
      if (!up) throw new TypeError('Network request failed');
      inTick.set(Date.now(), (inTick.get(Date.now()) ?? 0) + 1);
      return new Response('[]');
    });
    for (let i = 0; i < 25; i++) {
      void untilReached<typeof failed | typeof rows>(
        () => ask('https://server.test/rows').then(() => rows, () => failed),
        () => true,
        `list_${i}`,
      );
    }
    await vi.advanceTimersByTimeAsync(4_000);
    up = true;
    await vi.advanceTimersByTimeAsync(40_000);
    expect([...inTick.values()].reduce((a, b) => a + b, 0)).toBe(25);
    expect(Math.max(...inTick.values())).toBe(1);
  });

  it('takes its place again on the return to the app, which had dropped the queue', async () => {
    const queue = createResumeStagger();
    const foreground = new Set<() => void>();
    configureStoreEnvironment({
      staggerCatchUp: (run: () => void) => queue.add(run),
      subscribeForeground: (on: () => void) => {
        foreground.add(on);
        return () => foreground.delete(on);
      },
    } as unknown as StoreEnvironment);
    setDeviceOnline(false);
    let online = false;
    const done = vi.fn();
    void untilReached<typeof failed | typeof rows>(async () => (online ? rows : failed), () => true, 'tasks').then(done);
    await flush();
    online = true;
    setDeviceOnline(true);
    await flush();
    queue.clear();
    await vi.advanceTimersByTimeAsync(RESUME_FIRST_MS);
    expect(done).not.toHaveBeenCalled();
    for (const on of foreground) on();
    await vi.advanceTimersByTimeAsync(RESUME_FIRST_MS);
    expect(done).toHaveBeenCalledWith(rows);
    expect(foreground.size).toBe(0);
  });
});
