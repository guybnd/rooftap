'use client';

// One shared day clock for everything that prints a day relative to today
// ("Today", "Tomorrow", "Overdue", "3d ago"). A memoised row (ui memoRow)
// draws again only when its props change, so a row that reads todayISO()
// in render keeps yesterday's label after midnight. A row reads the day with
// useToday() instead: it then draws again exactly when the local day turns.
//
// One timer serves every listener: it waits for the next local midnight,
// and a return to the app (the store environment's foreground signal) checks
// the day too, since a phone that slept through midnight may skip the timer.
//
// Nothing reads the day in render any other way, and nothing keeps the day it
// opened on: day-clock-guard.test.ts (apps/mobile/src/lib) counts both against
// baselines that only shrink.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { toISODate as toISO } from '../date-utils';
import { getStoreEnvironment, storeEnvironmentReady } from '../data/store-environment';

export interface DayClock {
  /** Today's local date as YYYY-MM-DD, as of the last check. */
  get: () => string;
  /** Starts the timer with the first listener and stops it with the last. */
  subscribe: (listener: () => void) => () => void;
  /** Reads the day now and tells the listeners when it changed. */
  check: () => void;
}

export interface DayClockOptions {
  /** The current instant (tests pass a fake). */
  now?: () => Date;
  /** Calls `onForeground` each time the app comes back; returns an unsubscribe. */
  subscribeForeground?: (onForeground: () => void) => () => void;
}

/** Milliseconds from `now` to the next local midnight, plus a little slack. */
export function msToNextMidnight(now: Date): number {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
  return Math.max(1000, next.getTime() - now.getTime() + 500);
}

function defaultForeground(onForeground: () => void): () => void {
  if (!storeEnvironmentReady()) return () => {};
  return getStoreEnvironment().subscribeForeground(onForeground, () => {});
}

export function createDayClock(options: DayClockOptions = {}): DayClock {
  const now = options.now ?? (() => new Date());
  const subscribeForeground = options.subscribeForeground ?? defaultForeground;
  let today = toISO(now());
  const listeners = new Set<() => void>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  let offForeground: (() => void) | null = null;

  function schedule() {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      check();
    }, msToNextMidnight(now()));
  }

  function check() {
    const next = toISO(now());
    if (listeners.size > 0) schedule();
    if (next === today) return;
    today = next;
    for (const l of [...listeners]) l();
  }

  return {
    get: () => {
      // With no listener no timer keeps the day, so a first render reads it fresh.
      if (listeners.size === 0) today = toISO(now());
      return today;
    },
    check,
    subscribe(listener) {
      listeners.add(listener);
      if (listeners.size === 1) {
        // Read the day at once when the clock turns on: it may have turned while nobody listened.
        today = toISO(now());
        schedule();
        offForeground = subscribeForeground(check);
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size > 0) return;
        if (timer) clearTimeout(timer);
        timer = null;
        offForeground?.();
        offForeground = null;
      };
    },
  };
}

/** The app's one day clock. */
export const dayClock = createDayClock();

/**
 * Today's local date (YYYY-MM-DD, same as todayISO()), and a redraw of the
 * caller when the day turns. Pass it to the helpers that take a "today"
 * (dueDayLabel, feedRowWhen, daysBetweenISO) so the label follows it.
 */
export function useToday(clock: DayClock = dayClock): string {
  return useSyncExternalStore(clock.subscribe, clock.get, clock.get);
}

/**
 * A picked day, week or month (its first day or YYYY-MM key) that starts on the
 * current one. Left on the current one it moves on with it, so a screen open
 * over midnight or New Year follows the calendar; a pick of another one stays.
 */
export function usePickedPeriod(current: string): [string, (next: string) => void] {
  const [picked, setPicked] = useState<string | null>(null);
  const pick = useCallback((next: string) => setPicked(next === current ? null : next), [current]);
  return [picked ?? current, pick];
}

/** Runs `onTurn` with the old and new day when the local day turns while the caller is mounted. */
export function useDayTurn(onTurn: (was: string, is: string) => void, clock: DayClock = dayClock): void {
  const today = useToday(clock);
  const last = useRef(today);
  useEffect(() => {
    const was = last.current;
    if (was === today) return;
    last.current = today;
    onTurn(was, today);
  });
}
