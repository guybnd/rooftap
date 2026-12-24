'use client';

// What React has to know while files are carried to a folder (HOUP-1129,
// HOUP-1131), once for both apps: which row is held, which folder may open and
// what the layer over the app draws. The moving numbers are not here
// (folder-drag-frames.ts). A change wakes every reader, and each one draws
// again only when its own row or folder changed, so a page at rest pays one
// read per row.
import { useSyncExternalStore } from 'react';
import type { DragBox } from './folder-drag';
import type { DropStripSpot } from './drop-strip';
import type { FolderFace } from './folder-look';

export interface DockFolder extends FolderFace {
  id: string;
  name: string;
  filled: boolean;
}

export interface FolderDock {
  /** Changes with what the dock holds, so a new set slides in as a new dock. */
  key: string;
  folders: DockFolder[];
  /** The likely folder, marked. */
  bestId: string | null;
  /** A folder that was opened in the dock leads, its own folders after it. */
  inner: boolean;
}

/** A folder on the page: all of it to drop on, and its picture to fly into. */
export interface PageFolder {
  id: string;
  card: DragBox;
  picture: DragBox;
}

export interface FolderSession<F> {
  id: number;
  files: F[];
  sectionId: string | undefined;
  /** The dock on the screen, if there is one. */
  dock: FolderDock | null;
  page: PageFolder[];
  /** Share, Remind me, Just me and Bin, for what is in hand. */
  strip: DropStripSpot | null;
}

/** `held` trembles under the finger, `gone` is being carried, `out` is empty until its file is back. */
export type CarriedRowState = 'held' | 'gone' | 'out' | 'back';
/** `near`: it may open. `taking`: files are on their way in, so its count waits. */
export type NearFolderState = 'near' | 'taking';

/** The folder shuts and its count rolls before the still drawing takes its place again. */
const SHUT_MS = 420;

/** One app's store. `F` is a file as that app draws it, `S` what a folder of its page can be. */
export function createFolderDragStore<F, S extends string = NearFolderState>() {
  const rows = new Map<string, CarriedRowState>();
  const folders = new Map<string, S>();
  let session: FolderSession<F> | null = null;
  const listeners = new Set<() => void>();
  const wake = () => listeners.forEach((l) => l());
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  };
  const getSession = () => session;
  const resting: (() => void)[] = [];
  let landedCall: (() => void) | null = null;
  let shutTimer: ReturnType<typeof setTimeout> | null = null;
  const nothing = () => null;
  return {
    setRowStates(keys: readonly string[], state: CarriedRowState | null): void {
      for (const key of keys) {
        if (state) rows.set(key, state);
        else rows.delete(key);
      }
      wake();
    },
    setFolderStates(ids: readonly string[], state: S | null): void {
      const changed = ids.filter((id) => (folders.get(id) ?? null) !== state);
      if (changed.length === 0) return;
      for (const id of changed) {
        if (state) folders.set(id, state);
        else folders.delete(id);
      }
      wake();
    },
    /** Every row and folder back to rest. */
    clearStates(): void {
      if (rows.size === 0 && folders.size === 0) return;
      rows.clear();
      folders.clear();
      wake();
    },
    setSession(next: FolderSession<F> | null): void {
      session = next;
      wake();
      if (!next) resting.splice(0).forEach((call) => call());
    },
    session: getSession,
    /** The files are let go: the strip goes back up. */
    putStripAway(): void {
      if (!session?.strip || session.strip.away) return;
      session = { ...session, strip: { ...session.strip, away: true } };
      wake();
    },
    /** Resolves once nothing is carried or flies and the last folder has shut: at once when that is so now. */
    async untilRest(): Promise<void> {
      // Looks again: a new carry may have begun in the same breath.
      while (session) await new Promise<void>((resolve) => resting.push(resolve));
    },
    /** Resolves once every file is in, whatever ends the flight. */
    untilLanded: () => new Promise<void>((resolve) => (landedCall = resolve)),
    callLanded(): void {
      const call = landedCall;
      landedCall = null;
      call?.();
    },
    /** Calls `end` once the folder has shut. */
    shutThen(end: () => void): void {
      if (shutTimer) clearTimeout(shutTimer);
      shutTimer = setTimeout(end, SHUT_MS);
    },
    stopShut(): void {
      if (shutTimer) clearTimeout(shutTimer);
      shutTimer = null;
    },
    useSession: () => useSyncExternalStore(subscribe, getSession, nothing),
    useRowState: (key: string) => useSyncExternalStore(subscribe, () => rows.get(key), () => undefined),
    useFolderState: (id: string) => useSyncExternalStore(subscribe, () => folders.get(id), () => undefined),
  };
}
