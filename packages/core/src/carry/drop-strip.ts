// The places that come down at the top while things are carried (HOUP-1136,
// HOUP-1196). Guy's pick x4 of Dec 23 2026, with the pick page's own values.
// The page says which tiles there are for what is in hand, and what a drop on
// one does (Documents: Share, Remind me, Just me and Bin). Each app draws them
// (ui and web `DropStrip`).
import { popSpring } from '../pop-motion';
import type { DropPlace } from './carry';
import type { TileColour } from '../tile-colours';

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

/** Into a tile that keeps it (a bin): the card shrinks into it. */
export const INTO_TILE = { ms: 260, shrink: 0.85, fadeFrom: 0.7 } as const;

/** One tile. The page passes it in and does what it says. */
export interface DropTile<Id extends string = string> {
  id: Id;
  label: string;
  colour: TileColour;
  /** Where the cards go after a drop: back to their rows, or into the tile (a bin). Rows by default. */
  end?: 'rows' | 'tile';
}

const PLACE = 's:';
export const dropTilePlace = (id: string) => `${PLACE}${id}`;
/** The tile a place on the strip is, or null for a target. */
export const dropTileOf = (place: string | null): string | null => (place?.startsWith(PLACE) ? place.slice(PLACE.length) : null);

/** The strip as the layer over the app draws it. `away`: it is on its way out, and nothing can be dropped on it. */
export interface DropStripSpot<T extends DropTile = DropTile> {
  /** The tiles, one for each place. */
  tiles: readonly T[];
  places: DropPlace[];
  /** What is above it on the screen (the phone's own bar, the web's top bar), which it also clears on its way in and out. */
  top: number;
  away: boolean;
}

/** Where the tiles are inside the page's `left` to `left + width`, under `top`. One or two tiles stay as wide as a third. */
export function dropStrip<T extends DropTile>(tiles: readonly T[], page: { left: number; width: number; top: number }): DropStripSpot<T> | null {
  if (tiles.length === 0) return null;
  const { inset, gap, height, most } = DROP_STRIP;
  const free = page.width - inset.left - inset.right;
  const wide = Math.min(free, most);
  const across = Math.max(3, tiles.length);
  const w = (wide - gap * (across - 1)) / across;
  const used = tiles.length * w + (tiles.length - 1) * gap;
  const from = page.left + inset.left + (free - used) / 2;
  return { away: false, top: page.top, tiles, places: tiles.map(({ id }, i) => ({ id: dropTilePlace(id), x: from + i * (w + gap), y: page.top + inset.top, w, h: height })) };
}
