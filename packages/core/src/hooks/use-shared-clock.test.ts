import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clockIsActive, createTicker } from './use-shared-clock';

describe('createTicker', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('runs one interval of its own length for every listener', () => {
    let t = 0;
    const ticker = createTicker(() => t, 60_000);
    const a = vi.fn();
    const b = vi.fn();
    const offA = ticker.subscribe(a);
    const offB = ticker.subscribe(b);
    expect(vi.getTimerCount()).toBe(1);

    t = 30_000;
    vi.advanceTimersByTime(30_000);
    expect(a).not.toHaveBeenCalled();

    t = 60_000;
    vi.advanceTimersByTime(30_000);
    expect(ticker.get()).toBe(60_000);
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);

    offA();
    offB();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('clockIsActive', () => {
  it('takes a flag as given and asks a test with the last tick', () => {
    expect(clockIsActive(true, 0)).toBe(true);
    expect(clockIsActive(false, 0)).toBe(false);
    const endsAt = 5000;
    const running = (now: number) => now < endsAt;
    expect(clockIsActive(running, 4000)).toBe(true);
    // The tick that passes the end stops the clock.
    expect(clockIsActive(running, 5000)).toBe(false);
  });
});
