'use client';

// Files dropped on Bin (HOUP-1136) leave every list at once, and the server
// deletes them only when their Undo has gone. A delete removes the file from
// storage, so nothing could bring it back after that. The bin is outside the
// page, so a file stays hidden while the person looks at another page. When
// the app is closed before the time is up, the file is still there: nothing
// is lost by it.
import { useSyncExternalStore } from 'react';

const NONE: ReadonlySet<string> = new Set();
let binned = NONE;
const deleting = new Set<string>();
const listeners = new Set<() => void>();
const change = (edit: (keys: Set<string>) => void) => {
  const next = new Set(binned);
  edit(next);
  binned = next.size === 0 ? NONE : next;
  listeners.forEach((l) => l());
};

export interface BinnedFiles {
  /** Undo: they show again. False when it is too late. */
  takeBack: () => boolean;
  /** The Undo has gone: deletes them, once. They stay hidden until that is done; one that could not be deleted shows again. */
  empty: () => void;
}

/** Hides these files until they are taken back or deleted. */
export function binDocuments(keys: readonly string[], remove: () => Promise<unknown>): BinnedFiles {
  const show = () => change((all) => keys.forEach((k) => all.delete(k)));
  change((all) => keys.forEach((k) => all.add(k)));
  let waiting = true;
  const once = () => {
    const first = waiting;
    waiting = false;
    return first;
  };
  return {
    takeBack: () => {
      if (!once()) return false;
      show();
      return true;
    },
    empty: () => {
      if (!once()) return;
      keys.forEach((k) => deleting.add(k));
      void remove().finally(() => {
        keys.forEach((k) => deleting.delete(k));
        show();
      });
    },
  };
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const read = () => binned;
/** Is this file in the bin? For code that waited and looks again. */
export const isBinned = (key: string): boolean => binned.has(key);
/** Is the server deleting it right now? Its row must not be written any more: that could bring it back. */
export const isBeingDeleted = (key: string): boolean => deleting.has(key);
/** The keys of the files in the bin. */
export const useBinnedDocuments = (): ReadonlySet<string> => useSyncExternalStore(subscribe, read, read);
