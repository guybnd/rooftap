// The four places that come down at the top while files are carried
// (HOUP-1136): Share, Remind me, Just me and Bin. Guy's pick x4 of Dec 23
// 2026, with the pick page's own values. Only the ones that can do something
// for the files in hand show. Each app draws them (ui and web `DropStrip`);
// what a drop does is use-drop-strip.ts.
import { popSpring } from '../../pop-motion';
import type { DropPlace } from './folder-drag';
import type { FolderColour } from './folder-look';

export const DROP_STRIP = {
  /** From the page's sides, and from the top of what is free there. */
  inset: { left: 10, right: 14, top: 12 },
  height: 64,
  gap: 9,
  /** On a wide screen the strip stays as wide as on a phone, in the middle. */
  most: 420,
  corners: [16, 19, 15, 18] as const,
  icon: 21,
  text: 12,
  /** Between a tile's icon and its word. */
  inner: 4,
  from: -100,
  outBy: -110,
  in: popSpring(0.9, 0.6),
  out: popSpring(0.8, 1),
  /** The tile under the card grows by this. */
  grow: 0.09,
  open: popSpring(0.8, 0.5),
  shut: popSpring(0.8, 0.42),
} as const;

/** Into the bin: the card shrinks into the tile. */
export const DROP_BIN = { ms: 260, shrink: 0.85, fadeFrom: 0.7 } as const;

export type DropAction = 'share' | 'remind' | 'justMe' | 'bin';

/** The tiles, in their order. */
export const DROP_ACTIONS: Record<DropAction, { label: string; colour: FolderColour }> = {
  share: { label: 'Share', colour: 'cyan' },
  remind: { label: 'Remind me', colour: 'lemon' },
  justMe: { label: 'Just me', colour: 'lavender' },
  bin: { label: 'Bin', colour: 'pink' },
};

const PLACE = 's:';
export const dropActionPlace = (action: DropAction) => `${PLACE}${action}`;
/** What a place on the strip does, or null for a folder. */
export const dropActionOf = (place: string | null): DropAction | null => (place?.startsWith(PLACE) ? (place.slice(PLACE.length) as DropAction) : null);

/** The strip as the layer over the app draws it. `away`: it is on its way out, and nothing can be dropped on it. */
export interface DropStripSpot {
  places: DropPlace[];
  /** What is above it on the screen (the phone's own bar, the web's top bar), which it also clears on its way in and out. */
  top: number;
  away: boolean;
}

/** Where the tiles are inside the page's `left` to `left + width`, under `top`. One or two tiles stay as wide as a third. */
export function dropStrip(actions: readonly DropAction[], page: { left: number; width: number; top: number }): DropStripSpot | null {
  if (actions.length === 0) return null;
  const { inset, gap, height, most } = DROP_STRIP;
  const free = page.width - inset.left - inset.right;
  const wide = Math.min(free, most);
  const across = Math.max(3, actions.length);
  const w = (wide - gap * (across - 1)) / across;
  const used = actions.length * w + (actions.length - 1) * gap;
  const from = page.left + inset.left + (free - used) / 2;
  return { away: false, top: page.top, places: actions.map((action, i) => ({ id: dropActionPlace(action), x: from + i * (w + gap), y: page.top + inset.top, w, h: height })) };
}
