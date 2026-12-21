'use client';

// The cook timers' clock: the shared one-second ticker (hooks/use-shared-clock).
// Each countdown (the cook card, each step chip) reads it itself, so a screen
// that shows a running cook does not redraw all of itself every second.
import { createTicker, secondTicker, useSharedClock, type ClockActive, type Ticker } from '../../hooks/use-shared-clock';

export type CookTicker = Ticker;
export const createCookTicker = createTicker;

/**
 * useCookClock(active), with one clock shared by every caller: the time,
 * ticking each second while `active`. Callers that are not active read the
 * last tick and do not redraw. Pass a test of the clock's `now`
 * (`(now) => cookHasRunningTimer(session, now)`) so a cook with only paused
 * or done timers does not tick.
 */
export function useSharedCookClock(active: ClockActive, ticker: CookTicker = secondTicker): number {
  return useSharedClock(active, ticker);
}
