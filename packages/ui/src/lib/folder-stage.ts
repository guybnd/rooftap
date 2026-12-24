// What the parts of a file's way into a folder share (HOUP-1129, HOUP-1130):
// the page's rows and folder cards, the layer that draws the carried cards
// and the dock over the whole app, and the tab bar that makes room. The
// moving numbers are shared values the UI thread writes; what React has to
// know (which row is held, which folder is open) is a small store that wakes
// only the row or folder it is about, so a page at rest pays one read per row.
import * as React from 'react';
import { makeMutable, type SharedValue } from 'react-native-reanimated';
import type { DragBox, FlightPlan, FlightPose, FolderFace, SectionHue } from '@homeup/core';
import type { LeadingTileIcon } from '../components/leading-tile';

/** A file as its card and its sheet of paper show it. */
export interface CarriedFile {
  key: string;
  title: string;
  Icon: LeadingTileIcon;
  hue: SectionHue;
  /** Its row in the window, or null while the row is off the screen. */
  box: DragBox | null;
}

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

/** A folder card on the page: the whole card to drop on, and its picture to fly into. */
export interface PageFolder {
  id: string;
  card: DragBox;
  picture: DragBox;
}

export interface FolderSession {
  id: number;
  files: CarriedFile[];
  sectionId: string | undefined;
  /** The dock on the screen, if there is one. */
  dock: FolderDock | null;
  page: PageFolder[];
}

/** A card's `paper` once its file is in the folder. */
export const IN_FOLDER = 2;

export const PHASE = { rest: 0, carry: 1, home: 2, fly: 3, back: 4 } as const;

function makeStage() {
  const value = <T,>(v: T) => makeMutable(v) as SharedValue<T>;
  return {
    phase: value<number>(PHASE.rest),
    /** ms in this phase. */
    clock: value(0),
    /** The finger, in the window. */
    x: value(0),
    y: value(0),
    lastX: value(0),
    speed: value(0),
    /** The furthest the finger has been from where it landed. */
    moved: value(0),
    /** 0 to 1 while the finger rests on a row before it lifts. */
    charge: value(0),
    lift: value(0),
    /** The cards, the lead first. `paper` runs 0 (a card) to 1 (a sheet of paper); IN_FOLDER hides it. */
    poses: value<FlightPose[]>([]),
    /** Where the cards were when they were let go. */
    from: value<FlightPose[]>([]),
    /** Where they go home to, or come back out to. */
    homes: value<FlightPose[]>([]),
    plans: value<(FlightPlan | null)[]>([]),
    /** 0 to 1: the paper in the folder's slot. */
    drops: value<number[]>([]),
    landed: value(0),
    /** The window, and how far the phone's bottom edge lifts the dock. */
    screen: value({ width: 0, height: 0, lift: 0 }),
    /** 0 to 1: the folder's gulp and the dust, started again by each file that lands. */
    gulp: value(1),
    /** The place under the finger: `p:<id>` on the page, `d:<id>` in the dock. */
    over: value<string | null>(null),
    /** The place that is taking the files. */
    taking: value<string | null>(null),
    rested: value(0),
    rolled: value(0),
    grown: value<number[]>([]),
    /** 0 the tab bar is in its place, 1 it is out of the dock's way. */
    barAway: value(0),
    /** 0 the dock is where its own slide puts it, 1 it is out below the screen. */
    dockAway: value(0),
    /** The hop of a row whose file just came back. */
    bump: value(1),
  };
}
export type FolderStage = ReturnType<typeof makeStage>;
let made: FolderStage | null = null;
/** The one stage, made the first time something needs it. */
export function folderStage(): FolderStage {
  return (made ??= makeStage());
}

// ── What React knows ────────────────────────────────────────────────────────

/** `held` trembles under the finger, `gone` is being carried, `out` is empty until its file is back. */
export type RowState = 'held' | 'gone' | 'out' | 'back';
/** `near`: it may open. `taking`: files are on their way in, so its count waits. */
export type FolderState = 'near' | 'taking';

const rows = new Map<string, RowState>();
const folders = new Map<string, FolderState>();
let session: FolderSession | null = null;
const listeners = new Set<() => void>();
const wake = () => listeners.forEach((l) => l());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export function setRowStates(keys: readonly string[], state: RowState | null): void {
  for (const key of keys) {
    if (state) rows.set(key, state);
    else rows.delete(key);
  }
  wake();
}
export function clearRowStates(): void {
  if (rows.size === 0) return;
  rows.clear();
  wake();
}
export function setFolderState(id: string, state: FolderState): void {
  if (folders.get(id) === state) return;
  folders.set(id, state);
  wake();
}
export function clearFolderStates(): void {
  if (folders.size === 0) return;
  folders.clear();
  wake();
}
export function setSession(next: FolderSession | null): void {
  session = next;
  wake();
}
export const folderSession = (): FolderSession | null => session;

export const useFolderSession = () => React.useSyncExternalStore(subscribe, folderSession);
export const useRowState = (key: string) => React.useSyncExternalStore(subscribe, () => rows.get(key));
export const useFolderState = (id: string) => React.useSyncExternalStore(subscribe, () => folders.get(id));
