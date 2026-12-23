'use client';

import { useEffect, useState } from 'react';
import { use$ } from '@legendapp/state/react';
import { SKELETON } from '../skeleton';
import { copiesOpening } from './opening-copies';
import { offlineNoteText, type OfflineNoteAbout } from '../offline-copy';
import { onKeptRefresh } from './kept-reads';
import { deviceOnline$, onServerBack, reachable$ } from './reach';

/** A saved copy that has not opened after this long will not. */
const COPY_OPEN_MAX_MS = 3_000;

/** Whether the server can be reached right now (reach.ts). */
export function useReachable(): boolean {
  return use$(reachable$);
}

/**
 * For an effect that reads from the server: a number to put in its deps. It
 * goes up when the server is back after it was out of reach, and when a newer
 * answer replaced the kept one this reader was handed. `keys`: the start of each
 * of the reader's own keptRead keys.
 */
export function useReadAgain(...keys: (string | undefined)[]): number {
  const joined = keys.filter(Boolean).join('\n');
  const [again, setAgain] = useState(0);
  useEffect(() => {
    const more = () => setAgain((n) => n + 1);
    const offBack = onServerBack(more);
    const starts = joined ? joined.split('\n') : [];
    const offKept = onKeptRefresh((k) => {
      if (starts.some((start) => k.startsWith(start))) more();
    });
    return () => {
      offBack();
      offKept();
    };
  }, [joined]);
  return again;
}

/** What the offline note says right now, or null while it has nothing to say (OfflineNote, phone and web). */
export function useOfflineNote(about: OfflineNoteAbout): string | null {
  return use$(() => offlineNoteText(about, { reachable: reachable$.get(), device: deviceOnline$.get() }));
}

/**
 * For a page still loading: true when it has nothing saved here and no way to
 * get it. Never before the saved copies are open.
 */
export function useNothingSaved(): boolean {
  const reachable = useReachable();
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const from = Date.now();
    let timer: ReturnType<typeof setTimeout>;
    const look = () => {
      if (copiesOpening() && Date.now() - from < COPY_OPEN_MAX_MS) timer = setTimeout(look, SKELETON.showAfterMs);
      else setWaited(true);
    };
    timer = setTimeout(look, SKELETON.showAfterMs);
    return () => clearTimeout(timer);
  }, []);
  return waited && !reachable;
}
