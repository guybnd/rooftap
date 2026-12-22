// @vitest-environment jsdom
import * as React from 'react';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ScreenActiveProvider, setAppAwakeSource, useAwakeInterval } from './use-awake-interval';

function fakeApp() {
  let awake = true;
  const listeners = new Set<() => void>();
  return {
    source: { read: () => awake, subscribe: (l: () => void) => (listeners.add(l), () => listeners.delete(l)) },
    set(next: boolean) {
      awake = next;
      listeners.forEach((l) => l());
    },
  };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  setAppAwakeSource(null);
});

describe('useAwakeInterval', () => {
  it('ticks while the app is in front, holds in the back, and runs once on return', () => {
    const app = fakeApp();
    setAppAwakeSource(app.source);
    const tick = vi.fn();
    renderHook(() => useAwakeInterval(tick, 1000));
    act(() => vi.advanceTimersByTime(3000));
    expect(tick).toHaveBeenCalledTimes(3);
    act(() => app.set(false));
    act(() => vi.advanceTimersByTime(5000));
    expect(tick).toHaveBeenCalledTimes(3);
    act(() => app.set(true));
    expect(tick).toHaveBeenCalledTimes(4);
    act(() => vi.advanceTimersByTime(1000));
    expect(tick).toHaveBeenCalledTimes(5);
  });

  it('holds while its screen is off screen', () => {
    const tick = vi.fn();
    renderHook(() => useAwakeInterval(tick, 1000), {
      wrapper: ({ children }: { children: React.ReactNode }) => ScreenActiveProvider({ active: false, children }),
    });
    act(() => vi.advanceTimersByTime(3000));
    expect(tick).not.toHaveBeenCalled();
  });

  it('does nothing while not enabled, and ticks with no source set (always in front)', () => {
    const tick = vi.fn();
    const { rerender } = renderHook(({ on }) => useAwakeInterval(tick, 500, on), { initialProps: { on: false } });
    act(() => vi.advanceTimersByTime(2000));
    expect(tick).not.toHaveBeenCalled();
    rerender({ on: true });
    act(() => vi.advanceTimersByTime(1000));
    expect(tick).toHaveBeenCalledTimes(2);
  });

  it('calls the latest callback', () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = renderHook(({ cb }) => useAwakeInterval(cb, 1000), { initialProps: { cb: first } });
    rerender({ cb: second });
    act(() => vi.advanceTimersByTime(1000));
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('whileHidden keeps ticking with the app in the back', () => {
    const app = fakeApp();
    setAppAwakeSource(app.source);
    const tick = vi.fn();
    renderHook(() => useAwakeInterval(tick, 1000, true, { whileHidden: true }));
    act(() => app.set(false));
    act(() => vi.advanceTimersByTime(2000));
    expect(tick).toHaveBeenCalledTimes(2);
  });

  it('a pause from before it was switched off does not fire at once later', () => {
    const app = fakeApp();
    setAppAwakeSource(app.source);
    const tick = vi.fn();
    const { rerender } = renderHook(({ on }) => useAwakeInterval(tick, 1000, on), { initialProps: { on: true } });
    act(() => app.set(false));
    rerender({ on: false });
    act(() => app.set(true));
    rerender({ on: true });
    expect(tick).not.toHaveBeenCalled();
  });
});
