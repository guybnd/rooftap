'use client';

import { useEffect, useState } from 'react';
import { use$ } from '@legendapp/state/react';
import { SKELETON } from '../skeleton';
import { copiesOpening } from './opening-copies';
import { offlineNoteText, type OfflineNoteAbout } from '../offline-copy';
import { deviceOnline$, reachable$ } from './reach';

/** A saved copy that has not opened after this long will not. */
const COPY_OPEN_MAX_MS = 3_000;

/** Whether the server can be reached right now (reach.ts). */
export function useReachable(): boolean {
  return use$(reachable$);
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
