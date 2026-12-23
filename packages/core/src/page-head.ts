// The page head (Guy picked A, 2026-12-23, HOUP-808): every page's header
// shrinks into a slim bar as the page scrolls, like Home's. It follows the
// finger: no spring, no timer. The numbers are the picked mock's own.
//
// The head sits still over the page. As the page scrolls under it, the number
// shrinks into the bar, its label slides up beside it, the buttons go to the
// bar's middle, and the page's name and the caption fade. Everything here is
// in the head's px, from the top of the screen; `status` is the status bar's
// foot (0 on the web, where the head starts at the scroller's top).
//
// Worklet helpers come before anything that calls them.

function mix(a: number, b: number, t: number): number {
  'worklet';
  return a + (b - a) * t;
}

/** The mock's numbers. */
export const PAGE_HEAD = {
  /** The folded bar, under the status bar. */
  barPx: 56,
  /** The fold is done once the page has scrolled past the number's foot and this much more. */
  rangePadPx: 4,
  /** At rest the ground ends this far under the number, or where the page's first block starts if that is closer. */
  footGapPx: 24,
  /** The number: its size on the bar, and how far it moves in from the margin. */
  num: { scale: 0.44, insetPx: 10 },
  /** The label keeps its size and sits this far after the number, its top this far down the bar. */
  label: { gapPx: 8, topPx: 16 },
  /** A label taller than one line stands in the bar's middle, this clear of its edges. */
  tall: { fromPx: 44, edgePx: 4 },
  /**
   * The mock drew one word beside the number. A longer label shrinks to the room left before the buttons, down to
   * this scale; one that still does not fit fades out with the caption.
   */
  fit: { minScale: 0.65, endGapPx: 8 },
  /** The caption, the page's name and anything else that leaves fade over the first part of the fold. */
  fadeTo: 0.3,
  /**
   * A label or buttons that stand on a row under the number (a narrow page) would slide across it. They fade with the
   * caption and come back on the bar over this much of the fold.
   */
  back: { from: 0.7, to: 1 },
  /** The line under the bar fades in over the last quarter. */
  line: { px: 2.5, from: 0.75, to: 1 },
  /** Past this much of the fold a press on the bar takes the page back to its top. */
  pressFrom: 0.5,
} as const;

/** `num` the count, `label` its words, `actions` the buttons, `fade` anything that leaves as the head folds. */
export type PageHeadPart = 'num' | 'label' | 'actions' | 'fade';

/** A part's box at rest, in the head's px. */
export interface PageHeadPlace {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Before its first layout. */
export const NO_HEAD_PLACE: PageHeadPlace = { x: 0, y: 0, width: 0, height: 0 };

/** What a part's move needs to know besides its own place. */
export interface PageHeadContext {
  status: number;
  num: PageHeadPlace;
  /** Where the buttons start on the bar, or the page's right margin when there are none. */
  actionsX: number;
}

export interface PageHeadMove {
  x: number;
  y: number;
  scale: number;
  opacity: number;
}

/** How far the page scrolls to fold the head. 0 (it never folds) without a number. */
export function pageHeadRange(num: PageHeadPlace, status: number): number {
  'worklet';
  return num.height > 0 ? num.y - status + num.height + PAGE_HEAD.rangePadPx : 0;
}

/** How far the head is folded (0 open, 1 a bar) after the page scrolled `scrollY`. */
export function pageHeadProgress(scrollY: number, range: number): number {
  'worklet';
  return range > 0 ? Math.min(1, Math.max(0, scrollY / range)) : 0;
}

/**
 * Where the ground ends at fold `p`. `pageTop` is where the page's first block starts at rest: the ground never starts
 * lower, or the first pixel of a scroll would hide the top of that block (Costs' bar sits 8 px under its number).
 */
export function pageHeadFoot(p: number, num: PageHeadPlace, status: number, pageTop: number): number {
  'worklet';
  return mix(Math.min(num.y + num.height + PAGE_HEAD.footGapPx, pageTop), status + PAGE_HEAD.barPx, p);
}

/** What still shows of a part that leaves as the head folds. */
export function pageHeadFade(p: number): number {
  'worklet';
  return Math.max(0, 1 - p / PAGE_HEAD.fadeTo);
}

/** Whether a label or a row of buttons under the number would slide across it on the way to the bar. Buttons that already stand at the right only go up. */
export function pageHeadCrosses(part: PageHeadPart, place: PageHeadPlace, ctx: PageHeadContext): boolean {
  'worklet';
  if (part !== 'label' && part !== 'actions') return false;
  if (part === 'actions' && place.x >= ctx.actionsX - 1) return false;
  return ctx.num.height > 0 && place.y > ctx.num.y + ctx.num.height * 0.75;
}

/** A part from a row under the number: gone from its place, then back on the bar. */
function changeRow(p: number, end: { x: number; y: number; scale: number }): PageHeadMove {
  'worklet';
  const { from, to } = PAGE_HEAD.back;
  if (p < from) return { x: 0, y: 0, scale: 1, opacity: Math.max(0, 1 - p / PAGE_HEAD.fadeTo) };
  return { ...end, opacity: Math.min(1, (p - from) / (to - from)) };
}

/** The line under the bar. */
export function pageHeadLine(p: number): number {
  'worklet';
  const { from, to } = PAGE_HEAD.line;
  return Math.min(1, Math.max(0, (p - from) / (to - from)));
}

/** Where the label ends on the bar, how far it shrinks to fit there, and whether it fits at all. */
export function pageHeadLabelEnd(label: PageHeadPlace, ctx: PageHeadContext): { x: number; y: number; scale: number; fits: boolean } {
  'worklet';
  const { num, label: L, fit, barPx, tall } = PAGE_HEAD;
  const x = ctx.num.x + num.insetPx + ctx.num.width * num.scale + L.gapPx;
  const room = ctx.actionsX - fit.endGapPx - x;
  const wide = label.width > room ? Math.max(0, room) / label.width : 1;
  if (label.height > tall.fromPx) {
    const scale = Math.min(wide, (barPx - 2 * tall.edgePx) / label.height);
    return { x, y: ctx.status + (barPx - label.height * scale) / 2, scale, fits: scale >= fit.minScale };
  }
  const scale = wide;
  // A smaller label keeps its middle on the bar's middle.
  return { x, y: ctx.status + barPx / 2 - (barPx / 2 - L.topPx) * scale, scale, fits: scale >= fit.minScale };
}

/** Whether the buttons leave the number its room on the bar. A row of buttons as wide as the page does not, and fades out. */
export function pageHeadActionsFit(ctx: PageHeadContext): boolean {
  'worklet';
  const { num, fit } = PAGE_HEAD;
  return ctx.num.height === 0 || ctx.num.x + num.insetPx + ctx.num.width * num.scale + fit.endGapPx <= ctx.actionsX;
}

/** A part's move at fold `p`: a straight line from its place to the bar. */
export function pageHeadMove(part: PageHeadPart, p: number, place: PageHeadPlace, ctx: PageHeadContext): PageHeadMove {
  'worklet';
  const { barPx, num } = PAGE_HEAD;
  if (part === 'num') {
    const end = ctx.status + (barPx - place.height * num.scale) / 2;
    return { x: num.insetPx * p, y: (end - place.y) * p, scale: mix(1, num.scale, p), opacity: 1 };
  }
  if (part === 'label') {
    const end = pageHeadLabelEnd(place, ctx);
    if (!end.fits) return { x: 0, y: 0, scale: 1, opacity: pageHeadFade(p) };
    if (pageHeadCrosses(part, place, ctx)) return changeRow(p, { x: end.x - place.x, y: end.y - place.y, scale: end.scale });
    return { x: (end.x - place.x) * p, y: (end.y - place.y) * p, scale: mix(1, end.scale, p), opacity: 1 };
  }
  if (part === 'actions') {
    if (!pageHeadActionsFit(ctx)) return { x: 0, y: 0, scale: 1, opacity: pageHeadFade(p) };
    const x = ctx.actionsX - place.x;
    const y = ctx.status + (barPx - place.height) / 2 - place.y;
    if (pageHeadCrosses(part, place, ctx)) return changeRow(p, { x, y, scale: 1 });
    return { x: x * p, y: y * p, scale: 1, opacity: 1 };
  }
  return { x: 0, y: 0, scale: 1, opacity: pageHeadFade(p) };
}

/** True once a part has faded out: it takes no touches and leaves the screen reader. */
export function pageHeadGone(part: PageHeadPart, p: number, place: PageHeadPlace, ctx: PageHeadContext): boolean {
  'worklet';
  if (p < PAGE_HEAD.fadeTo) return false;
  if (p <= PAGE_HEAD.back.from && pageHeadCrosses(part, place, ctx)) return true;
  return part === 'fade' || (part === 'actions' && !pageHeadActionsFit(ctx)) || (part === 'label' && !pageHeadLabelEnd(place, ctx).fits);
}
