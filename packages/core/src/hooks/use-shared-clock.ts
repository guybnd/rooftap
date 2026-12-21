'use client';

// One shared clock per interval, for every component that shows a live time
// (a countdown, "2 min ago", a cook timer). A clock kept in a component's own
// state redraws that whole component on each tick, so a screen that keeps it
// at the top redraws all of itself every second. With a shared ticker each
// leaf that shows the time reads the clock itself, every leaf changes on the
// same tick, and one interval runs however many leaves listen.
//
// Screens never start their own clock: apps/mobile/src/lib/clock-guard.test.ts
// counts clocks in screen files against a baseline that only shrinks.
import { useSyncExternalStore } from 'react';

export interface Ticker {
  /** The time of the last tick, in ms. */
  get: () => number;
  /** Starts the ticks with the first listener and stops them with the last. */
  subscribe: (listener: () => void) => () => void;
}

export function createTicker(clock: () => number = Date.now, intervalMs = 1000): Ticker {
  let now = clock();
  const listeners = new Set<() => void>();
  let timer: ReturnType<typeof setInterval> | null = null;
  return {
    get: () => now,
    subscribe(listener) {
      listeners.add(listener);
      if (!timer) {
        // Read the time at once when the clock turns on, not a tick later.
        now = clock();
        timer = setInterval(() => {
          now = clock();
          for (const l of [...listeners]) l();
        }, intervalMs);
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0 && timer) {
          clearInterval(timer);
          timer = null;
        }
      };
    },
  };
}

/** The app's one-second ticker. */
export const secondTicker = createTicker();
const noSubscribe = () => () => {};

/**
 * Whether a clock ticks: `active` as given, or, as a test, asked with the
 * clock's own last tick (e.g. "a cook timer is still running at `now`"), so
 * the clock stops on the tick where the test turns false.
 */
export type ClockActive = boolean | ((now: number) => boolean);

export function clockIsActive(active: ClockActive, now: number): boolean {
  return typeof active === 'function' ? active(now) : active;
}

/**
 * The time from a shared ticker (one second by default), ticking while
 * `active`. A caller that is not active reads the last tick and does not
 * redraw. When a test turns true again, the ticker reads the time as it
 * starts, so the caller never shows a stale time.
 */
export function useSharedClock(active: ClockActive, ticker: Ticker = secondTicker): number {
  const on = clockIsActive(active, ticker.get());
  return useSyncExternalStore(on ? ticker.subscribe : noSubscribe, ticker.get, ticker.get);
}
