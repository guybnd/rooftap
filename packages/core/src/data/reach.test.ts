import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SLOW_ANSWER_MS, isReachable, onReachAgain, onServerBack, resetReachForTests, setDeviceOnline, watchedFetch } from './reach';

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

  it('the server is "back" after a failed request or no network, not after a slow answer', async () => {
    const back = vi.fn();
    const stop = onServerBack(back);
    let answer: (r: Response) => void = () => {};
    const read = watchedFetch(() => new Promise((r) => (answer = r)))('https://x.test');
    await vi.advanceTimersByTimeAsync(SLOW_ANSWER_MS + 1);
    expect(isReachable()).toBe(false);
    answer(new Response('ok'));
    await read;
    expect(isReachable()).toBe(true);
    expect(back).not.toHaveBeenCalled();
    await expect(failing('TypeError')('https://x.test')).rejects.toThrow();
    await answering('https://x.test');
    expect(back).toHaveBeenCalledTimes(1);
    // A weak signal comes and goes: said once more after the gap, not each time.
    for (let i = 0; i < 5; i++) {
      setDeviceOnline(false);
      setDeviceOnline(true);
    }
    expect(back).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(back).toHaveBeenCalledTimes(2);
    stop();
  });

  it('a read given up on after the wait counts as lost, one stopped at once does not', async () => {
    const back = vi.fn();
    const stop = onServerBack(back);
    let giveUp: (e: Error) => void = () => {};
    const read = watchedFetch(() => new Promise((_, no) => (giveUp = no)))('https://x.test');
    await vi.advanceTimersByTimeAsync(SLOW_ANSWER_MS + 1);
    giveUp(Object.assign(new Error('x'), { name: 'AbortError' }));
    await expect(read).rejects.toThrow();
    await answering('https://x.test');
    expect(back).toHaveBeenCalledTimes(1);
    stop();
  });
});
