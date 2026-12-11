// The loading shape (HOUP-719, Guy's pick "skel" A, "Ghost stickers", Dec 8
// 2026): a page that has nothing saved on this device yet (a new install, a
// module just turned on) draws its real blocks in outline, with soft ink bars
// where the words go, and the bars breathe. It shows only after `showAfterMs`,
// so a quick load never flashes it. When the content comes, its blocks land the
// way a page arrives (pick "swap" A, ui arrive.tsx). Values are the pick
// page's own (design/first-visit/pick).

import { POP_SPRING } from './pop-motion';

export const SKELETON = {
  /** Nothing shows before this: a load quicker than it goes straight to the content. */
  showAfterMs: 150,
  /** One breath, out or in: opacity 1 to `breathTo`, ease-in-out, back and forth. */
  breathMs: 1200,
  breathTo: 0.45,
  /** Ink alphas: a word bar, a tile's fill, a tile's and a check box's outline. */
  barAlpha: 0.12,
  tileAlpha: 0.1,
  outlineAlpha: 0.35,
  /** Row: a title bar and a line under it, in px. */
  titleBarPx: 12,
  subBarPx: 9,
  barGapPx: 7,
  /** Row bar widths in % of the row's text column, row by row, then again from the top. */
  titleWidths: [76, 82, 76, 67],
  subWidths: [51, 36, 31, 45],
  /** The Hero lede: its number and its label. */
  heroNumber: { width: 64, height: 40, radius: 12 },
  heroLabel: { width: 90, height: 10, gapPx: 10 },
  /** Rows a page's list card shows while loading. */
  rows: 4,
} as const;

/** The title and line widths (%) of the skeleton's `index`th row. */
export function skeletonRowWidths(index: number): { title: number; sub: number } {
  const i = Math.max(0, Math.floor(index));
  return {
    title: SKELETON.titleWidths[i % SKELETON.titleWidths.length],
    sub: SKELETON.subWidths[i % SKELETON.subWidths.length],
  };
}

/** The ink colour at `alpha`, for a theme whose ink is `ink` (#rrggbb). */
export function skeletonInk(ink: string, alpha: number): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(ink.trim());
  if (!m) return `rgba(22, 22, 22, ${alpha})`;
  return `rgba(${parseInt(m[1], 16)}, ${parseInt(m[2], 16)}, ${parseInt(m[3], 16)}, ${alpha})`;
}

/**
 * The content that replaces the shape (pick "swap" A, the mock's own move):
 * each block drops in from `fromPx` above and fades in on the Punchy spring,
 * blocks `stepMs` apart, top first. Opacity rides the same spring.
 */
export const SKELETON_SWAP = { fromPx: -10, stepMs: 40, spring: POP_SPRING } as const;
