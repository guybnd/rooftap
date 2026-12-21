import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createCookTicker } from './cook-ticker';

describe('createCookTicker', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('ticks each second only while someone listens, all listeners on the same tick', () => {
    let t = 1000;
    const ticker = createCookTicker(() => t);
    expect(ticker.get()).toBe(1000);

    t = 5000;
    const a = vi.fn();
    const b = vi.fn();
    const offA = ticker.subscribe(a);
    // Reads the time at once when it starts, as useCookClock does.
    expect(ticker.get()).toBe(5000);
    const offB = ticker.subscribe(b);

    t = 6000;
    vi.advanceTimersByTime(1000);
    expect(ticker.get()).toBe(6000);
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);

    offA();
    t = 7000;
    vi.advanceTimersByTime(1000);
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(2);

    offB();
    t = 8000;
    vi.advanceTimersByTime(5000);
    expect(b).toHaveBeenCalledTimes(2);
    expect(ticker.get()).toBe(7000);
    expect(vi.getTimerCount()).toBe(0);
  });
});
