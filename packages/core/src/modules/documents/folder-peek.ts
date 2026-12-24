'use client';

// Hold a folder to look inside (HOUP-1135, Guy's pick x3 of Dec 23 2026): the
// folder opens and up to four of its files fan out over the dimmed page while
// the finger is down. Let go and they fold back in. The numbers are the pick
// page's own. Each app only draws them (ui and web `FolderPeek`).
import { useSyncExternalStore, type ComponentType } from 'react';
import { popSpring } from '../../pop-motion';
import { folderDescendantIds, MY_FILES_VIEW } from './document-folders';
import type { UnifiedDocument } from './documents';
import type { DragBox } from './folder-drag';
import type { FolderFace } from './folder-look';
import type { SectionHue } from '../../section-hues';
import type { DocumentFolder } from '../../types';

export const FOLDER_PEEK = {
  shown: 4,
  card: { width: 196, height: 46 },
  /** From one card to the next, and from the folder to the first, above it or below it. */
  step: 52,
  above: 54,
  below: 18,
  /** Each card's lean in degrees, and how far it stands to the side for one degree. */
  leans: [-2.2, 1.6, -1.2, 2] as const,
  sidePerLean: 3,
  /** From the sides of the screen, and from the top of what is free. */
  inset: 10,
  staggerMs: 38,
  in: popSpring(0.85, 0.6),
  out: popSpring(0.6, 1),
  /** A card leaves the folder this small. */
  from: 0.2,
  scrim: { light: 'rgba(22,22,22,0.4)', dark: 'rgba(4,0,10,0.62)', opacity: 0.75, inMs: 160, outMs: 200 },
  /** All of it is gone this long after the finger lifts. */
  goneMs: 640,
  /** Move this far with the finger down and the folder itself is picked up. */
  leavePx: 14,
} as const;

/** The newest files in a folder and under it, or your own for "My files". */
export function peekDocuments(docs: readonly UnifiedDocument[], folders: DocumentFolder[], folderId: string, myFiles: readonly UnifiedDocument[]): UnifiedDocument[] {
  const under = folderDescendantIds(folders, folderId);
  const inside = folderId === MY_FILES_VIEW ? myFiles : docs.filter((d) => d.folderId === folderId || (!!d.folderId && under.has(d.folderId)));
  return [...inside].sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0)).slice(0, FOLDER_PEEK.shown);
}

/** Where the cards come out of, and where the middle of each one stands. */
export interface PeekFan {
  from: { x: number; y: number };
  to: { x: number; y: number; lean: number }[];
}

/** The fan over a folder's picture, or under it when there is no room above. `top` is where the screen is free from. */
export function peekFan(picture: DragBox, count: number, screen: { width: number; top: number }): PeekFan {
  const { card, inset, step, above, below, leans, sidePerLean } = FOLDER_PEEK;
  const x = picture.x + picture.w / 2;
  const half = card.width / 2 + inset;
  const middle = Math.min(screen.width - half, Math.max(half, x));
  const under = picture.y - above - (count - 1) * step < screen.top + inset;
  const to = Array.from({ length: count }, (_, i) => {
    const lean = leans[i % leans.length];
    const y = under ? picture.y + picture.h + below + i * step : picture.y - above - i * step;
    return { x: middle + lean * sidePerLean, y: y + card.height / 2, lean };
  });
  return { from: { x, y: picture.y + picture.h / 2 }, to };
}

/** One card on its way out of the folder: `v` is its spring, 0 in the folder and 1 in its place. */
export function peekPose(from: PeekFan['from'], to: PeekFan['to'][number], v: number): { x: number; y: number; lean: number; scale: number; opacity: number } {
  'worklet';
  const { from: small } = FOLDER_PEEK;
  return { x: from.x + (to.x - from.x) * v, y: from.y + (to.y - from.y) * v, lean: to.lean * v, scale: small + (1 - small) * v, opacity: Math.min(1, Math.max(0, v * 3)) };
}

/** A file as a card shows it, on a peek and in the hand. */
export interface FileFace {
  key: string;
  title: string;
  hue: SectionHue;
  /** The app's own icon component. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  Icon: ComponentType<any>;
  folder?: undefined;
}

/** What is shown now. */
export interface PeekSession {
  id: number;
  folder: FolderFace & { id: string; filled: boolean };
  picture: DragBox;
  files: FileFace[];
  /** What the one card says when there are no files: the folder's own line ("Empty", "2 folders"). */
  line: string;
  fan: PeekFan;
  /** `back`: the finger is up and everything goes back in. `taken`: the folder itself was picked up. */
  away: 'back' | 'taken' | null;
}

export function createFolderPeekStore() {
  let session: PeekSession | null = null;
  let run = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const listeners = new Set<() => void>();
  const set = (next: PeekSession | null) => {
    session = next;
    listeners.forEach((l) => l());
  };
  const stop = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  };
  const get = () => session;
  return {
    session: get,
    open(next: Omit<PeekSession, 'id' | 'away'>): void {
      stop();
      set({ ...next, id: ++run, away: null });
    },
    /** Folds it back in, or `now` with no motion. False when nothing is open. */
    close(how: 'back' | 'taken' | 'now' = 'back'): boolean {
      if (!session || session.away) return false;
      stop();
      if (how === 'now') set(null);
      else {
        set({ ...session, away: how });
        timer = setTimeout(() => set(null), FOLDER_PEEK.goneMs);
      }
      return true;
    },
    useSession: () => useSyncExternalStore(subscribe, get, () => null),
  };
}

/** The folder that is held open now. A page shows one at a time. */
export const folderPeek = createFolderPeekStore();
