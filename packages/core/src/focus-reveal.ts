'use client';

// A link that opens a list at one item (`?focus=<id>`, core focusLink) must
// find its row, also one behind a list card's "Show more" cut (HOUP-1030).
// The page's focus flash (phone and web focus-flash.tsx) says a link is
// opening; while it does, every capped list card (ListGroup) shows all its
// rows, and keeps them once shown.
import { useSyncExternalStore } from 'react';

let opening: string | null = null;
const listeners = new Set<() => void>();

/** A focus link is opening at this item id; null once it has landed. */
export function setFocusReveal(id: string | null): void {
  if (opening === id) return;
  opening = id;
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
const read = () => opening !== null;

/** True while a focus link is opening: capped lists show every row so the linked one is there. */
export function useFocusReveal(): boolean {
  return useSyncExternalStore(subscribe, read, read);
}
