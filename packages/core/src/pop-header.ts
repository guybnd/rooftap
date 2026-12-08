// Pop motion, round 2 "header" (Guy picked A, 2026-12-07): Home's big header
// shrinks into a slim bar as the page scrolls. A line-for-line port of the
// picked mock (design/stationery-look/motion/src/20-skins.js, SKINS.pop.collapse,
// and 30-phone.js onScroll). It follows the finger: no spring, no timer.
//
// The mock draws a 412 px wide phone with a 36 px status bar. Its header is
// 310 px tall and its bar 104 px, so the page scrolls 206 px to fold it. The
// app's header has its own height, so `range` is the app's header height less
// the bar: the header's ground then ends where the page under it starts, as in
// the mock. Each part keeps the mock's path; where the app put a part in a
// different place than the mock, the path takes a straight-line correction so
// the part still ends where the mock's does (measured from the status bar).
// With the app laid out like the mock, the correction is 0.
//
// Worklet helpers come before anything that calls them.

/** Smoothstep, as the mock's `sstep`. */
export function popSstep(a: number, b: number, x: number): number {
  'worklet';
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  'worklet';
  return a + (b - a) * t;
}

/** The mock's numbers. Positions are in the mock phone's px. */
export const POP_HEADER = {
  /** The mock's status bar, header and bar heights. */
  statusPx: 36,
  expandedPx: 310,
  barPx: 104,
  /** The mock's left margin and its phone's width. */
  marginPx: 20,
  phonePx: 412,
  /** The ink line under the bar: its height, and the part of the scroll it fades in over. */
  line: { px: 2.5, from: 0.75, to: 1 },
  /** Date, gear and the people line fade over the first 30% of the scroll. */
  fade: { from: 0, to: 0.3 },
  /** Each moving part: where it starts in the mock (x, y) and its move at the end (dx, dy, scale). */
  num: { x: 20, y: 96, width: 56, dx: 2, dy: -56, scale: 0.4 },
  label: { x: 20, y: 186, dx: 46, dy: -142, scale: 0.62, bend: 0.25, bendDx: 64, bendDy: -26 },
  sky: { x: 220, y: 131, dx: 69, dy: -93, scale: 0.6 },
  meter: { x: 20, y: 248, dx: 0, dy: -164, scale: 1 },
  chips: { x: 20, y: 270, dx: 0, dy: -40, scale: 1 },
} as const;

export type PopHeaderPart = 'num' | 'label' | 'sky' | 'meter' | 'chips' | 'fade';

/** A part's move at one point of the fold. */
export interface PopHeaderMove {
  x: number;
  y: number;
  scale: number;
  opacity: number;
}

/** How far the header is folded (0 open, 1 a bar) after the page scrolled `scrollY`. */
export function popHeaderProgress(scrollY: number, rangePx: number): number {
  'worklet';
  if (rangePx <= 0) return 0;
  return Math.min(Math.max(scrollY / rangePx, 0), 1);
}

/** The mock's own move of a part at fold `p` (its 20-skins.js `collapse`). */
export function popHeaderMockMove(part: PopHeaderPart, p: number): PopHeaderMove {
  'worklet';
  const fadeOut = 1 - popSstep(POP_HEADER.fade.from, POP_HEADER.fade.to, p);
  if (part === 'num') {
    const m = POP_HEADER.num;
    return { x: lerp(0, m.dx, p), y: lerp(0, m.dy, p), scale: lerp(1, m.scale, p), opacity: 1 };
  }
  if (part === 'label') {
    // The label first stays under the number, then swings to its right, clear of the meter that rises under it.
    const m = POP_HEADER.label;
    const x = p < m.bend ? m.bendDx * popSstep(0, m.bend, p) : lerp(m.bendDx, m.dx, popSstep(m.bend, 1, p));
    const y = p < m.bend ? (m.bendDy / m.bend) * p : lerp(m.bendDy, m.dy, (p - m.bend) / (1 - m.bend));
    return { x, y, scale: lerp(1, m.scale, p), opacity: 1 };
  }
  if (part === 'sky') {
    const m = POP_HEADER.sky;
    return { x: lerp(0, m.dx, p), y: lerp(0, m.dy, p), scale: lerp(1, m.scale, p), opacity: 1 };
  }
  if (part === 'meter') {
    return { x: 0, y: lerp(0, POP_HEADER.meter.dy, p), scale: 1, opacity: 1 };
  }
  if (part === 'chips') {
    return { x: 0, y: lerp(0, POP_HEADER.chips.dy, p), scale: 1, opacity: fadeOut };
  }
  return { x: 0, y: 0, scale: 1, opacity: fadeOut };
}

/** Where a part sits in the app at rest, in the header's own px (top left of the part). */
export interface PopHeaderPlace {
  x: number;
  y: number;
  width: number;
}

/**
 * The straight-line correction that lands a part where the mock's ends,
 * measured from the status bar (`statusBottom`, in the header's px). Across,
 * each part keeps its own edge as in the mock: the number, label and meter
 * start on the left margin and keep it, and the weather keeps its right edge
 * as it shrinks (the mock's 69 px move is 40% of its 172 px width).
 */
export function popHeaderCorrection(part: PopHeaderPart, place: PopHeaderPlace, statusBottom: number): { x: number; y: number } {
  'worklet';
  if (part === 'fade' || part === 'chips') return { x: 0, y: 0 };
  const m = POP_HEADER[part];
  const y = m.y + m.dy - POP_HEADER.statusPx + statusBottom - place.y - m.dy;
  if (part === 'sky') return { x: (1 - m.scale) * place.width - m.dx, y };
  return { x: 0, y };
}

/** A part's move in the app at fold `p`: the mock's move plus `p` of its correction. */
export function popHeaderMove(part: PopHeaderPart, p: number, fix: { x: number; y: number }): PopHeaderMove {
  'worklet';
  const m = popHeaderMockMove(part, p);
  return { x: m.x + fix.x * p, y: m.y + fix.y * p, scale: m.scale, opacity: m.opacity };
}

/** Where the bar ends in the app, in the header's px, from the status bar's foot (`statusBottom`). */
export function popHeaderBarBottom(statusBottom: number): number {
  'worklet';
  return statusBottom + POP_HEADER.barPx - POP_HEADER.statusPx;
}

/** The ink line under the bar fades in over the last quarter of the fold. */
export function popHeaderLineOpacity(p: number): number {
  'worklet';
  return popSstep(POP_HEADER.line.from, POP_HEADER.line.to, p);
}

/**
 * The mock only drew a one-digit count (56 px wide). A wider count (10 or
 * more) would run into the label at the end of the fold, so the label keeps
 * the mock's gap to the shrunk number: it moves this much further right at
 * the end of the fold (0 for a count as wide as the mock's).
 */
export function popHeaderLabelWiden(numWidth: number): number {
  'worklet';
  return Math.max(0, POP_HEADER.num.scale * (numWidth - POP_HEADER.num.width));
}
