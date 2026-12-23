import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SLOW_ANSWER_MS, isReachable, onReachAgain, resetReachForTests, setDeviceOnline, watchedFetch } from './reach';

beforeEach(() => {
  vi.useFakeTimers();
  resetReachForTests();
});
afterEach(() => vi.useRealTimers());

const failing = (name: string) => watchedFetch(async () => Promise.reject(Object.assign(new Error('x'), { name })));
const answering = watchedFetch(async () => new Response('ok'));

describe('reach', () => {
  it('follows the device network', () => {
    setDeviceOnline(false);
    expect(isReachable()).toBe(false);
    setDeviceOnline(true);
    expect(isReachable()).toBe(true);
  });

  it('a request that cannot get through puts the server out of reach, any answer brings it back', async () => {
    const again = vi.fn();
    const stop = onReachAgain(again);
    await expect(failing('TypeError')('https://x.test')).rejects.toThrow();
    expect(isReachable()).toBe(false);
    await answering('https://x.test');
    expect(isReachable()).toBe(true);
    expect(again).toHaveBeenCalledTimes(1);
    stop();
  });

  it('a call its own caller stopped says nothing', async () => {
    await expect(failing('AbortError')('https://x.test')).rejects.toThrow();
    expect(isReachable()).toBe(true);
  });

  it('a read with no answer counts as out of reach after the wait, a write does not', async () => {
    let answer: (r: Response) => void = () => {};
    const slow = watchedFetch(() => new Promise((r) => (answer = r)));
    const read = slow('https://x.test');
    vi.advanceTimersByTime(SLOW_ANSWER_MS);
    expect(isReachable()).toBe(false);
    answer(new Response('ok'));
    await read;
    expect(isReachable()).toBe(true);
    void slow('https://x.test', { method: 'POST' });
    vi.advanceTimersByTime(SLOW_ANSWER_MS * 3);
    expect(isReachable()).toBe(true);
  });
});
