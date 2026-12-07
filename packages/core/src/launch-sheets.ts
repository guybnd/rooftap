'use client';

// Sheets that rise on Home at launch (What's new, the notifications ask) take
// turns: each says when it is up, and the next one waits until none is.
import { useSyncExternalStore } from 'react';

const open = new Set<string>();
const listeners = new Set<() => void>();
let snapshot = 0;

export function setLaunchSheetOpen(id: string, isOpen: boolean): void {
  const had = open.has(id);
  if (isOpen === had) return;
  if (isOpen) open.add(id);
  else open.delete(id);
  snapshot = open.size;
  listeners.forEach((l) => l());
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** True while any launch sheet is up. */
export function useLaunchSheetBusy(): boolean {
  return useSyncExternalStore(subscribe, () => snapshot > 0, () => false);
}
