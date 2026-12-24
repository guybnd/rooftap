'use client';

// What React has to know while things are carried to a target (HOUP-1129,
// HOUP-1131, HOUP-1196), once for both apps: which row is held, which target may
// open and what the layer over the app draws. The moving numbers are not here
// (carry-frames.ts). A change wakes every reader, and each one draws again only
// when its own row or target changed, so a page at rest pays one read per row.
import { useSyncExternalStore, type ReactNode } from 'react';
import type { DragBox } from './carry';
import type { DropStripSpot, DropTile } from './drop-strip';

/** A thing that can be carried, drawn by the page it is on. */
export interface CarryFace {
  key: string;
  title: string;
  /** What leads its card in the hand, 36 px: a tile or a picture. */
  lead: ReactNode;
  /** The thing as a small sheet, for its way into a target. */
  sheet: (size: { width: number; height: number }) => ReactNode;
}

/** A thing in hand. */
export type CarriedItem = CarryFace & {
  /** Its row or card in the window, or null while it is off the screen. */
  box: DragBox | null;
};

/** Something a thing can go into, drawn by its page. `place` names the drawing: `p:<id>` on the page, `d:<id>` in the dock, `k:<id>` in a look inside. */
export interface CarryTarget {
  id: string;
  /** `size` is its width. The dust and the room in the dock are cut for one that is 62 high for every 76 wide. */
  picture: (at: { place: string; size: number; /** Open, whatever is over it. */ open?: boolean }) => ReactNode;
}

export interface DockTarget extends CarryTarget {
  name: string;
}

export interface CarryDock {
  /** Changes with what the dock holds, so a new set slides in as a new dock. */
  key: string;
  targets: DockTarget[];
  /** The likely one, marked. */
  bestId: string | null;
  /** A target that was opened in the dock leads, its own targets after it. */
  inner: boolean;
}

/** A target on the page: all of it to drop on, and its picture to fly into. */
export interface PageTarget {
  id: string;
  card: DragBox;
  picture: DragBox;
}

/** `T` is a tile of the strip as that app draws it. */
export interface CarrySession<T extends DropTile = DropTile> {
  id: number;
  items: CarriedItem[];
  sectionId: string | undefined;
  /** The dock on the screen, if there is one. */
  dock: CarryDock | null;
  page: PageTarget[];
  /** The places at the top, for what is in hand. */
  strip: DropStripSpot<T> | null;
}

/** `held` trembles under the finger, `gone` is being carried, `out` is empty until its thing is back. */
export type CarriedRowState = 'held' | 'gone' | 'out' | 'back';
/** `near`: it may open. `taking`: things are on their way in, so its count waits. */
export type NearTargetState = 'near' | 'taking';

/** The target shuts and its count rolls before the still drawing takes its place again. */
const SHUT_MS = 420;

/** One app's store. `T` is a tile of the strip as that app draws it, `S` what a target of its page can be. */
export function createCarryStore<T extends DropTile = DropTile, S extends string = NearTargetState>() {
  const rows = new Map<string, CarriedRowState>();
  const targets = new Map<string, S>();
  let session: CarrySession<T> | null = null;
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
    setTargetStates(ids: readonly string[], state: S | null): void {
      const changed = ids.filter((id) => (targets.get(id) ?? null) !== state);
      if (changed.length === 0) return;
      for (const id of changed) {
        if (state) targets.set(id, state);
        else targets.delete(id);
      }
      wake();
    },
    /** Every row and target back to rest. */
    clearStates(): void {
      if (rows.size === 0 && targets.size === 0) return;
      rows.clear();
      targets.clear();
      wake();
    },
    setSession(next: CarrySession<T> | null): void {
      session = next;
      wake();
      if (!next) resting.splice(0).forEach((call) => call());
    },
    session: getSession,
    /** The things are let go: the strip goes back up. */
    putStripAway(): void {
      if (!session?.strip || session.strip.away) return;
      session = { ...session, strip: { ...session.strip, away: true } };
      wake();
    },
    /** Resolves once nothing is carried or flies and the last target has shut: at once when that is so now. */
    async untilRest(): Promise<void> {
      // Looks again: a new carry may have begun in the same breath.
      while (session) await new Promise<void>((resolve) => resting.push(resolve));
    },
    /** Resolves once every thing is in, whatever ends the flight. */
    untilLanded: () => new Promise<void>((resolve) => (landedCall = resolve)),
    callLanded(): void {
      const call = landedCall;
      landedCall = null;
      call?.();
    },
    /** Calls `end` once the target has shut. */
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
    useTargetState: (id: string) => useSyncExternalStore(subscribe, () => targets.get(id), () => undefined),
  };
}
