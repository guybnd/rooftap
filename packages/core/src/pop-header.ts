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

import { POP_SKY_CHART } from './pop-sky-chart';
import { POP_SKY_BAND } from './pop-theme';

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
  num: { x: 20, y: 96, width: 56, px: 88, dx: 2, dy: -56, scale: 0.4 },
  label: { x: 20, y: 186, dx: 46, dy: -142, scale: 0.62, bend: 0.25, bendDx: 64, bendDy: -26 },
  sky: { x: 220, y: 131, dx: 69, dy: -93, scale: 0.6 },
  meter: { x: 20, y: 248, dx: 0, dy: -164, scale: 1 },
  chips: { x: 20, y: 270, dx: 0, dy: -40, scale: 1 },
} as const;

/**
 * `bandSky` and `bandText` are the sky band's parts (Guy's pick B with fold F1, Dec 11, HOUP-842): the weather
 * that travels to the bar's right end, and the condition and tips that fade first. See POP_HEADER_BAND.
 */
export type PopHeaderPart = 'num' | 'label' | 'sky' | 'meter' | 'chips' | 'fade' | 'bandSky' | 'bandText';

/** A part's move at one point of the fold. */
export interface PopHeaderMove {
  x: number;
  y: number;
  scale: number;
  opacity: number;
  /** Graphite: a further squash of the height only (the segments end 3 px tall). */
  scaleY?: number;
}

// ── Sky band (Guy's pick B + fold F1, Dec 11, HOUP-842) ─────────────────────
// The weather and the tips share one band in the colour of the sky under the
// date. As the header folds, the weather (icon and temperature) travels in a
// straight line to the bar's right end, where it becomes the bar's bare
// weather (PopSkyFold); the band closes around it and fades; the condition
// and tips fade first. The folded bar is the one the round 2 mock drew.
// Numbers: the pick page's fold mock (design/home-header-tight/src/fold.js).
// Declared before the fold's worklets: the worklets Babel plugin captures what
// a worklet reads where the worklet is declared, so a later const is undefined
// on the phone (vitest runs without the plugin and would not see it).

/** The band's fold numbers. */
export const POP_HEADER_BAND = {
  /**
   * The weather's scale at the end of the fold: its temperature lands at the bare one's size (POP_SKY_CHART.tempPx
   * over the band's POP_SKY_BAND.tempPx), so the two cross-fade with no jump. The mock drew 0.85 and a bare
   * face of its own; the bar keeps today's bare face (F1: "the folded bar is the same as today's").
   */
  skyScale: POP_SKY_CHART.tempPx / POP_SKY_BAND.tempPx,
  /** The condition and the tips fade over this part of the fold. */
  textOut: { from: 0, to: 0.25 },
  /** The band closes to a pill around the weather this far out from it (px), and fades over `out`. */
  wrap: { x: 10, y: 8 },
  out: { from: 0.35, to: 0.85 },
  /**
   * The weather stays in view the whole fold, as in the mock. Its band face hands over to the bar's bare one in one
   * quick cut (the two faces differ by a px or two, so a slow cross-fade reads as a doubled temperature), while the
   * band is still half there: at night the dark ink turns to the bar's light text before the band's colour has gone.
   */
  swap: { from: 0.6, to: 0.62 },
  /**
   * The F1 mock's label was "to do / today" on two lines (74 px wide at 24 px). Round 4 (HOUP-883) sets it on one
   * line with the date under it, so the folded label is wider: the bar's chart gives up that room (popBandLabelWiden).
   */
  mockLabelWidth: 74,
} as const;

/** How far the band's weather has handed over to the bar's bare one (0 band face, 1 bare) at fold `p`. */
export function popBandSkySwap(p: number): number {
  'worklet';
  return popSstep(POP_HEADER_BAND.swap.from, POP_HEADER_BAND.swap.to, p);
}

/** The middle of the folded bar's row, under the status bar's foot: the middle of the mock's folded count. */
export const POP_HEADER_ROW_MID = POP_HEADER.num.y + POP_HEADER.num.dy - POP_HEADER.statusPx + (POP_HEADER.num.px * POP_HEADER.num.scale) / 2;

/** Where the band's weather ends (top left, in the header's px): flush right, on the bar's row, at the sky part's end scale. */
export function popBandSkyEnd(place: { width: number; height?: number }, statusBottom: number, hostWidth: number): { x: number; y: number } {
  'worklet';
  const s = POP_HEADER_BAND.skyScale;
  return { x: hostWidth - place.width * s, y: statusBottom + POP_HEADER_ROW_MID - ((place.height ?? 0) * s) / 2 };
}

/** A box in the header's px. */
export interface PopHeaderRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * The band's own box at fold `p`, from its box at rest to a pill around the weather's end (`sky` at rest, `skyFix`
 * its correction), and how much of it shows.
 */
export function popBandChrome(p: number, rest: PopHeaderRect, sky: PopHeaderRect, skyFix: { x: number; y: number }): PopHeaderRect & { opacity: number } {
  'worklet';
  const s = POP_HEADER_BAND.skyScale;
  const W = POP_HEADER_BAND.wrap;
  const end = { x: sky.x + skyFix.x - W.x, y: sky.y + skyFix.y - W.y, width: sky.width * s + 2 * W.x, height: sky.height * s + 2 * W.y };
  return {
    x: lerp(rest.x, end.x, p),
    y: lerp(rest.y, end.y, p),
    width: lerp(rest.width, end.width, p),
    height: lerp(rest.height, end.height, p),
    opacity: 1 - popSstep(POP_HEADER_BAND.out.from, POP_HEADER_BAND.out.to, p),
  };
}

/** How far the header is folded (0 open, 1 a bar) after the page scrolled `scrollY`. */
export function popHeaderProgress(scrollY: number, rangePx: number): number {
  'worklet';
  if (rangePx <= 0) return 0;
  return Math.min(Math.max(scrollY / rangePx, 0), 1);
}

/**
 * How much of a part that leaves as the header folds is still shown at fold `p` (1 at rest, 0 from 30% folded):
 * the fade parts' own curve. The today bar's pointer to the card uses it too (HOUP-931): once the page scrolls,
 * the card it points at goes away under the bar.
 */
export function popHeaderFadeOut(p: number): number {
  'worklet';
  return 1 - popSstep(POP_HEADER.fade.from, POP_HEADER.fade.to, p);
}

/** The mock's own move of a part at fold `p` (its 20-skins.js `collapse`). */
export function popHeaderMockMove(part: PopHeaderPart, p: number): PopHeaderMove {
  'worklet';
  const fadeOut = popHeaderFadeOut(p);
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
  if (part === 'bandSky') {
    // A straight line to the bar's right end (popHeaderCorrection gives the whole way), at the sky part's end scale.
    return { x: 0, y: 0, scale: lerp(1, POP_HEADER_BAND.skyScale, p), opacity: 1 };
  }
  if (part === 'bandText') {
    return { x: 0, y: 0, scale: 1, opacity: 1 - popSstep(POP_HEADER_BAND.textOut.from, POP_HEADER_BAND.textOut.to, p) };
  }
  return { x: 0, y: 0, scale: 1, opacity: fadeOut };
}

/** Where a part sits in the app at rest, in the header's own px (top left of the part). */
export interface PopHeaderPlace {
  x: number;
  y: number;
  width: number;
  /** Only the sky band's weather needs it (its middle goes on the bar's row). */
  height?: number;
}

/**
 * The straight-line correction that lands a part where the mock's ends,
 * measured from the status bar (`statusBottom`, in the header's px). Across,
 * each part keeps its own edge as in the mock: the number, label and meter
 * start on the left margin and keep it, and the weather keeps its right edge
 * as it shrinks (the mock's 69 px move is 40% of its 172 px width).
 */
export function popHeaderCorrection(part: PopHeaderPart, place: PopHeaderPlace, statusBottom: number, hostWidth = 0): { x: number; y: number } {
  'worklet';
  if (part === 'fade' || part === 'chips' || part === 'bandText') return { x: 0, y: 0 };
  if (part === 'bandSky') {
    const end = popBandSkyEnd(place, statusBottom, hostWidth);
    return { x: end.x - place.x, y: end.y - place.y };
  }
  const m = POP_HEADER[part];
  const y = m.y + m.dy - POP_HEADER.statusPx + statusBottom - place.y - m.dy;
  if (part === 'sky') return { x: (1 - m.scale) * place.width - m.dx, y };
  return { x: 0, y };
}

/**
 * The count's size at rest against the mock's (1 when it is the mock's 88 px).
 * The Pop Home header draws it at 64 px beside "to do today", so the strip is
 * no taller than the weather pill (Guy, Dec 10, HOUP-824).
 */
export function popHeaderNumRest(numPx: number | undefined): number {
  'worklet';
  return numPx && numPx > 0 ? numPx / POP_HEADER.num.px : 1;
}

/** A part's move in the app at fold `p`: the mock's move plus `p` of its correction. */
export function popHeaderMove(part: PopHeaderPart, p: number, fix: { x: number; y: number }, numPx?: number): PopHeaderMove {
  'worklet';
  const m = popHeaderMockMove(part, p);
  // A count drawn smaller than the mock's (the strip beside the weather pill, HOUP-824) shrinks less, so it lands at the mock's size.
  const scale = part === 'num' ? lerp(1, POP_HEADER.num.scale / popHeaderNumRest(numPx), p) : m.scale;
  return { x: m.x + fix.x * p, y: m.y + fix.y * p, scale, opacity: m.opacity };
}

/**
 * The sky band header's fold (pick B, fold F1): each part goes in a straight line to where the round 2 mock ends
 * it, as the F1 mock drew it (the label beside the count has no bend). `follow` is the band's weather correction:
 * the condition and tips ride along with the weather while they fade, so the two never overlap.
 */
export function popHeaderBandMove(part: PopHeaderPart, p: number, fix: { x: number; y: number }, numPx?: number, follow?: { x: number; y: number }): PopHeaderMove {
  'worklet';
  if (part === 'bandText') {
    const m = popHeaderMockMove(part, p);
    return { x: (follow?.x ?? 0) * p, y: (follow?.y ?? 0) * p, scale: 1, opacity: m.opacity };
  }
  if (part === 'label') {
    const end = popHeaderMove(part, 1, fix, numPx);
    return { x: end.x * p, y: end.y * p, scale: lerp(1, end.scale, p), opacity: 1 };
  }
  return popHeaderMove(part, p, fix, numPx);
}

/** The count's size in the strip beside the weather pill: the hero-section step (packages/ui tailwind preset), 64 px. */
export const POP_STRIP_NUM_PX = 64;

/**
 * The label's extra move when it sits beside the count at rest instead of
 * under it: the fold's end was drawn for a label that starts where the count
 * starts, so it moves back by the gap between them.
 */
export function popHeaderLabelBeside(numX: number, labelX: number): number {
  'worklet';
  return numX - labelX;
}

/** How much narrower the folded bar's chart gets for a band header label wider than the F1 mock's (HOUP-883). */
export function popBandLabelWiden(labelWidth: number): number {
  'worklet';
  return Math.max(0, (labelWidth - POP_HEADER_BAND.mockLabelWidth) * POP_HEADER.label.scale);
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
 * Pop graffiti (HOUP-888/889): with doodles on the page ground, the header's
 * ground is clear at rest and fills in over the first quarter of the fold, so
 * the page under the folded bar never shows (it only reaches the bar at 1).
 */
export function popHeaderGroundFill(p: number): number {
  'worklet';
  return Math.min(1, Math.max(0, p * 4));
}

/**
 * The mock only drew a one-digit count (56 px wide). A wider count (10 or
 * more) would run into the label at the end of the fold, so the label keeps
 * the mock's gap to the shrunk number: it moves this much further right at
 * the end of the fold (0 for a count as wide as the mock's). A count drawn
 * smaller at rest (`numPx`) is measured at the mock's size.
 */
export function popHeaderLabelWiden(numWidth: number, numPx?: number): number {
  'worklet';
  return Math.max(0, POP_HEADER.num.scale * (numWidth / popHeaderNumRest(numPx) - POP_HEADER.num.width));
}

// ── Graphite (HOUP-760) ─────────────────────────────────────────────────────
// Under Graphite (theme kit head 'number') Home's head folds the same way:
// it follows the finger, the same parts fade over the same span, and each
// moving part goes in a straight line to its place on the folded bar. The
// bar is the Graphite mock Guy picked on Dec 8 (weather chart page, chart A,
// its Graphite frame): it drew only the folded end, so the way there is
// Pop's (the design did not cover it).

/** The Graphite mock's folded bar. Px, measured from the status bar's foot. */
export const GRAPHITE_HEADER = {
  /** The bar ends this far under the status bar, with a 1 px line in the border colour. */
  barPx: 92,
  line: { px: 1, from: POP_HEADER.line.from, to: POP_HEADER.line.to },
  fade: POP_HEADER.fade,
  /** The top row: it starts 10 px under the status bar and is 52 px tall. */
  rowTop: 10,
  rowPx: 52,
  /** The count is 44 px; the label 14 px, 8 px after the count, its box on the count's foot. */
  num: { px: 44 },
  label: { px: 14, gap: 8, lift: 0, muteFrom: 0.96 },
  /** The segments sit 12 px under the row and end 3 px tall. */
  meter: { gap: 12, px: 3 },
  /** The count the mock drew ("9" at 44 px) and how wide it was. */
  mockNumWidth: 25,
} as const;

/** Where a part sits at rest, in the header's px. */
export interface GraphiteHeaderPlace {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** What the fold of one part needs to know besides its own place. */
export interface GraphiteHeaderContext {
  /** The status bar's foot in the header's px. */
  statusBottom: number;
  /** The header's own width (its right edge is the bar's right margin). */
  hostWidth: number;
  /** The count at rest, and the font size it is drawn at (the label follows it). */
  num: GraphiteHeaderPlace;
  numPx: number;
  /** The label's font size at rest. */
  labelPx: number;
}

/** The scale of a part at the end of the fold. */
function graphiteEndScale(part: PopHeaderPart, ctx: GraphiteHeaderContext): number {
  'worklet';
  if (part === 'num') return ctx.numPx > 0 ? GRAPHITE_HEADER.num.px / ctx.numPx : 1;
  if (part === 'label') return ctx.labelPx > 0 ? GRAPHITE_HEADER.label.px / ctx.labelPx : 1;
  return 1;
}

/** A part's move under Graphite at fold `p`: a straight line to its place on the bar. */
export function graphiteHeaderMove(part: PopHeaderPart, p: number, place: GraphiteHeaderPlace, ctx: GraphiteHeaderContext): PopHeaderMove {
  'worklet';
  const G = GRAPHITE_HEADER;
  if (part === 'fade' || part === 'chips' || part === 'bandText') {
    return { x: 0, y: 0, scale: 1, opacity: 1 - popSstep(G.fade.from, G.fade.to, p) };
  }
  const s = graphiteEndScale(part, ctx);
  const rowMid = ctx.statusBottom + G.rowTop + G.rowPx / 2;
  let toX = place.x;
  let toY = place.y;
  if (part === 'num') {
    // Centred on the row, on its own left edge.
    toY = rowMid - (place.height * s) / 2;
  } else if (part === 'label') {
    // After the folded count, its foot on the count's foot.
    const sn = graphiteEndScale('num', ctx);
    const numTop = rowMid - (ctx.num.height * sn) / 2;
    toX = ctx.num.x + ctx.num.width * sn + G.label.gap;
    toY = numTop + ctx.num.height * sn - G.label.lift - place.height * s;
  } else if (part === 'sky' || part === 'bandSky') {
    // Flush right, as far in from the right as the count is from the left (the mock's 20 px either side), centred on the row.
    toX = ctx.hostWidth - Math.max(0, ctx.num.x) - place.width;
    toY = rowMid - place.height / 2;
  } else if (part === 'meter') {
    toY = ctx.statusBottom + G.rowTop + G.rowPx + G.meter.gap;
    const sy = place.height > 0 ? G.meter.px / place.height : 1;
    return { x: 0, y: (toY - place.y) * p, scale: 1, opacity: 1, scaleY: lerp(1, sy, p) };
  }
  return { x: (toX - place.x) * p, y: (toY - place.y) * p, scale: lerp(1, s, p), opacity: 1 };
}

/**
 * How far the folded label has turned into the mock's plain muted one (0 the open label, 1 the mock's). The two
 * faces differ in width, so they cross-fade only over the last 4% of the fold (at 10% a slow drag still showed both for 2 to 3 frames):
 * a longer cross-fade showed the words doubled mid-fold (HOUP-760 phone film).
 */
export function graphiteHeaderLabelMute(p: number): number {
  'worklet';
  return popSstep(GRAPHITE_HEADER.label.muteFrom, 1, p);
}

/** Where Graphite's bar ends, in the header's px. */
export function graphiteHeaderBarBottom(statusBottom: number): number {
  'worklet';
  return statusBottom + GRAPHITE_HEADER.barPx;
}

/** How much further right the folded label sits for a count wider than the mock's one digit (the chart gives up that room). */
export function graphiteHeaderLabelWiden(numWidth: number, numPx: number): number {
  'worklet';
  if (!(numPx > 0)) return 0;
  return Math.max(0, (numWidth * GRAPHITE_HEADER.num.px) / numPx - GRAPHITE_HEADER.mockNumWidth);
}
