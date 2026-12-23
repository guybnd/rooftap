// @vitest-environment jsdom
// The shared day clock: one timer for every listener, set to the next local
// midnight, plus a check when the app comes back to the foreground.
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDayClock, msToNextMidnight, useDayTurn, usePickedPeriod, useToday } from './use-today';

describe('createDayClock', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 20, 23, 59, 0));
  });
  afterEach(() => vi.useRealTimers());

  it('runs one timer for many listeners and fires at local midnight', () => {
    const clock = createDayClock({ subscribeForeground: () => () => {} });
    const a = vi.fn();
    const b = vi.fn();
    const offA = clock.subscribe(a);
    const offB = clock.subscribe(b);
    expect(vi.getTimerCount()).toBe(1);
    expect(clock.get()).toBe('2026-12-20');

    vi.advanceTimersByTime(30_000);
    expect(a).not.toHaveBeenCalled();

    vi.advanceTimersByTime(31_000);
    expect(clock.get()).toBe('2026-12-21');
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
    // The next midnight is booked, still as one timer.
    expect(vi.getTimerCount()).toBe(1);

    offA();
    offB();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('checks the day on a return to the foreground, and tells listeners only if it changed', () => {
    let foreground: (() => void) | null = null;
    const off = vi.fn();
    const clock = createDayClock({
      subscribeForeground: (cb) => {
        foreground = cb;
        return off;
      },
    });
    const listener = vi.fn();
    const unsubscribe = clock.subscribe(listener);

    foreground!();
    expect(listener).not.toHaveBeenCalled();

    // The phone slept through midnight: the timer has not run yet.
    vi.setSystemTime(new Date(2026, 11, 21, 7, 0, 0));
    foreground!();
    expect(clock.get()).toBe('2026-12-21');
    expect(listener).toHaveBeenCalledTimes(1);

    unsubscribe();
    expect(off).toHaveBeenCalledTimes(1);
  });

  it('waits to the next midnight, never less than a second', () => {
    expect(msToNextMidnight(new Date(2026, 0, 1, 12, 0, 0))).toBe(12 * 3600_000 + 500);
    expect(msToNextMidnight(new Date(2026, 0, 1, 23, 59, 59, 999))).toBe(1000);
  });
});

describe('useToday', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 20, 23, 59, 0));
  });
  afterEach(() => vi.useRealTimers());

  it('redraws its caller when the day turns', () => {
    const clock = createDayClock({ subscribeForeground: () => () => {} });
    let renders = 0;
    const { result } = renderHook(() => {
      renders++;
      return useToday(clock);
    });
    expect(result.current).toBe('2026-12-20');
    const before = renders;
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(renders).toBe(before);
    act(() => {
      vi.advanceTimersByTime(31_000);
    });
    expect(result.current).toBe('2026-12-21');
  });
});

describe('usePickedPeriod', () => {
  it('follows the current one until another is picked, and again once picked back', () => {
    const { result, rerender } = renderHook(({ current }) => usePickedPeriod(current), { initialProps: { current: '2026-12' } });
    expect(result.current[0]).toBe('2026-12');
    rerender({ current: '2027-01' });
    expect(result.current[0]).toBe('2027-01');
    act(() => result.current[1]('2026-11'));
    rerender({ current: '2027-02' });
    expect(result.current[0]).toBe('2026-11');
    act(() => result.current[1]('2027-02'));
    rerender({ current: '2027-03' });
    expect(result.current[0]).toBe('2027-03');
  });
});

describe('useDayTurn', () => {
  afterEach(() => vi.useRealTimers());

  it('runs once per turn with the old and the new day', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 20, 23, 59, 0));
    const clock = createDayClock({ subscribeForeground: () => () => {} });
    const onTurn = vi.fn();
    const { rerender } = renderHook(() => useDayTurn(onTurn, clock));
    rerender();
    expect(onTurn).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(61_000);
    });
    rerender();
    expect(onTurn.mock.calls).toEqual([['2026-12-20', '2026-12-21']]);
  });
});
