// Pop motion, round 2 "open" and "roof" (Guy picked A for both, 2026-12-07):
// a sheet grows out of what was tapped (a row, the big card, or the roof +
// button) instead of sliding up, and a drag down shrinks it back into it. A
// line-for-line port of the picked mock (design/stationery-look/motion/src/
// 30-phone.js, openSheet / closeSheet / sheetHold, `s.set`). Both apps read
// these numbers: the phone on the UI thread, the web from its own clock.
//
// Worklet helpers come before anything that calls them.

import { popSpring, type PopSpring } from './pop-motion';
import { popSstep } from './pop-header';

function lerp(a: number, b: number, t: number): number {
  'worklet';
  return a + (b - a) * t;
}

/** A box on screen, in px from the window's top left. */
export interface PopGrowRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const POP_GROW = {
  /** The grow and the shrink back run on Pop's Punchy spring. */
  spring: popSpring(1) as PopSpring,
  /** Closing never bounces past the source more than this damping allows (the mock's max(feel z, 0.74)). */
  closeDamping: 0.74,
  /** A row's corners start no rounder than this. */
  minRadius: 10,
  /** The box never gets smaller than this while it grows or shrinks. */
  minSize: 24,
  /** The source's colour blends into the sheet's over this part of the grow. */
  colourBlend: { from: 0, to: 0.45 },
  /** The sheet's insides fade in over this part (row or card; and from the + button). */
  inside: { row: { from: 0.1, to: 0.52 }, fab: { from: 0.22, to: 0.66 } },
  /** The copy of the tapped row inside the box fades out over this part. */
  clone: { from: 0.02, to: 0.36 },
  /** From the + button, the box itself fades in over this part. */
  fabBox: { from: 0, to: 0.1 },
  /** The Add sheet's tiles pop in one by one: tile i over [from + i * step, to + i * stepTo], from this scale. */
  tiles: { from: 0.4, step: 0.045, to: 0.84, stepTo: 0.03, scale: 0.74 },
  /** The page behind shrinks to this as the sheet opens. */
  stageScale: 0.96,
  /** A drag: the travel for the whole grow is at least this, or the distance from the source to the sheet's top. */
  minSpanPx: 280,
  /** A drag upward moves the sheet this much of the finger's travel. */
  upDrag: 0.25,
  /** How far a drag can push the grow past its ends. */
  dragClamp: { min: -0.03, max: 1.05 },
  /** Let go: it closes below this much open, or on a flick down faster than this (px/s). */
  closeBelow: 0.62,
  closeFlickPx: 700,
  /** The spring starts with at most this speed (grows per second) from a flick. */
  maxFlick: 9,
} as const;

/** What every layer looks like at grow `p` (0 the source, 1 the sheet). */
export interface PopGrowFrame {
  x: number;
  y: number;
  width: number;
  height: number;
  /** Top and bottom corner radii. */
  radiusTop: number;
  radiusBottom: number;
  /** How much of the source's colour is left in the box (1 all the source, 0 all the sheet). */
  sourceColour: number;
  /** The sheet's insides: scale (from the top left) and opacity. */
  insideScale: number;
  insideOpacity: number;
  /** The copy of the tapped row: scale (from the top left) and opacity. */
  cloneScale: number;
  cloneOpacity: number;
  /** The box's own opacity (fades in from the + button). */
  boxOpacity: number;
  scrim: number;
  stageScale: number;
}

export interface PopGrowShape {
  /** The tapped thing's box and corner radius. */
  from: PopGrowRect;
  fromRadius: number;
  /** The sheet's box at rest and its corner radii, and the width of its border. */
  to: PopGrowRect;
  toRadiusTop: number;
  toRadiusBottom: number;
  border: number;
  /** Grown out of the roof + button (round 2 "roof"), not a row. */
  fab: boolean;
}

/** The radius a source starts with: a circle for the + button, the row's own corners (at least 10) for a row. */
export function popGrowFromRadius(fab: boolean, width: number, radius: number): number {
  'worklet';
  return fab ? width / 2 : Math.max(radius, POP_GROW.minRadius);
}

/** The mock's `s.set(p)`. */
export function popGrowFrame(shape: PopGrowShape, p: number): PopGrowFrame {
  'worklet';
  const pc = Math.min(Math.max(p, 0), 1);
  const a = shape.from;
  const d = shape.to;
  const width = Math.max(POP_GROW.minSize, lerp(a.width, d.width, p));
  const height = Math.max(POP_GROW.minSize, lerp(a.height, d.height, p));
  const inside = shape.fab ? POP_GROW.inside.fab : POP_GROW.inside.row;
  return {
    x: lerp(a.x, d.x, p),
    y: lerp(a.y, d.y, p),
    width,
    height,
    radiusTop: lerp(shape.fromRadius, shape.toRadiusTop, pc),
    radiusBottom: lerp(shape.fromRadius, shape.toRadiusBottom, pc),
    sourceColour: shape.fab ? 0 : 1 - popSstep(POP_GROW.colourBlend.from, POP_GROW.colourBlend.to, pc),
    insideScale: (width - 2 * shape.border) / (d.width - 2 * shape.border),
    insideOpacity: popSstep(inside.from, inside.to, pc),
    cloneScale: width / a.width,
    cloneOpacity: 1 - popSstep(POP_GROW.clone.from, POP_GROW.clone.to, pc),
    boxOpacity: shape.fab ? popSstep(POP_GROW.fabBox.from, POP_GROW.fabBox.to, pc) : 1,
    scrim: pc,
    stageScale: lerp(1, POP_GROW.stageScale, pc),
  };
}

/** The roof + button's copy flies into the sheet's badge: its move at grow `p` (from its own top left). */
export function popGrowGhost(from: PopGrowRect, badge: PopGrowRect, p: number): { x: number; y: number; scale: number } {
  'worklet';
  return { x: lerp(0, badge.x - from.x, p), y: lerp(0, badge.y - from.y, p), scale: lerp(1, badge.width / from.width, p) };
}

/** Tile `i` of the Add sheet at grow `p`: its opacity and scale. */
export function popGrowTile(i: number, p: number): { opacity: number; scale: number } {
  'worklet';
  const t = POP_GROW.tiles;
  const lp = popSstep(t.from + i * t.step, t.to + i * t.stepTo, p);
  return { opacity: lp, scale: lerp(t.scale, 1, lp) };
}

/** The finger's travel for the whole grow. */
export function popGrowSpan(from: PopGrowRect, to: PopGrowRect): number {
  'worklet';
  return Math.max(POP_GROW.minSpanPx, from.y - to.y);
}

/** The grow while the sheet is dragged `dy` px down (negative: up) from grow `p0`. */
export function popGrowDrag(p0: number, dy: number, span: number): number {
  'worklet';
  const d = dy < 0 ? dy * POP_GROW.upDrag : dy;
  return Math.min(Math.max(p0 - d / span, POP_GROW.dragClamp.min), POP_GROW.dragClamp.max);
}

/** Let go of a drag at grow `p` with the finger moving `vy` px/s (down is positive): close it, and the spring's start speed. */
export function popGrowRelease(p: number, vy: number, span: number): { close: boolean; v0: number } {
  'worklet';
  const v0 = Math.min(Math.max(-vy / span, -POP_GROW.maxFlick), POP_GROW.maxFlick);
  return { close: p < POP_GROW.closeBelow || vy > POP_GROW.closeFlickPx, v0 };
}

/**
 * The Add sheet floats in Pop (HOUP-756, Guy: "Yes, in a follow-up PR", Dec 8): the mock's `.ph-pop .ph-sheet.cap`
 * is a card inset 10 px from the sides and the foot (left 10, width 392, foot at 770 of 780), round on all
 * corners, with a 2.5 px ink border and a hard 5 x 6 ink drop (night: the panel, ink border, pink drop).
 */
export const POP_SHEET_FLOAT = {
  inset: 10,
  radius: 26,
  border: 2.5,
  drop: { x: 5, y: 6 },
  night: { fill: '#300D55', drop: '#FF7FC0' },
} as const;

