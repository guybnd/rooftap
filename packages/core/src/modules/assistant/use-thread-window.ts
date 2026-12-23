'use client';

import { useCallback, useState } from 'react';

/**
 * How many of a chat's latest messages show when it opens. Older ones wait
 * behind "Show earlier", so opening or swapping to a long chat (each answer
 * carries its rows) paints at once.
 */
export const THREAD_WINDOW = 16;

/**
 * The first message on show: the latest `shown`. A helper chat back after a
 * quiet spell (a brief slot) opens on today's brief instead: the brief and
 * what was asked after it always show, and older answers (last month's
 * Catch me up) wait behind Show earlier until asked for.
 */
export function threadWindowStart(length: number, shown: number, briefSlot: number | null, step = THREAD_WINDOW): number {
  if (briefSlot == null) return Math.max(0, length - shown);
  return Math.max(0, Math.min(briefSlot, length) - (shown - step));
}

/**
 * The chat's window of messages: where it starts, and the way to show older
 * ones. `earlier` is the part of a very long chat still on the server: it is
 * read as the window gets to the oldest message here.
 */
export function useThreadWindow(length: number, briefSlot: number | null, earlier?: { more: boolean; load: () => void }, step = THREAD_WINDOW) {
  const [shown, setShown] = useState(step);
  const start = threadWindowStart(length, shown, briefSlot, step);
  const page = step * 2;
  const load = earlier?.more && start <= page ? earlier.load : null;
  const showEarlier = useCallback(() => {
    setShown((n) => n + page);
    load?.();
  }, [page, load]);
  return { start, showEarlier, hasEarlier: start > 0 || !!earlier?.more };
}
