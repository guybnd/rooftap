// Pop Home's today bar (round 4 pick G, HOUP-884): one segment per item the
// count counts today, coloured by its state, with the Now card's item marked.
// Values: the pick page's live mock (design/home-top-tidy/src/live.html).
import type { HeroItem } from './hero';
import { heroItemEnded } from './feed';
import { VAPOR } from './pop-theme';

export type TodayBarState = 'done' | 'late' | 'today';

export interface TodayBarSegment {
  id: string;
  state: TodayBarState;
}

/** The bar's look, from the mock. */
export const POP_TODAY_BAR = {
  height: 16,
  line: 2.5,
  /** Space between the count row and the bar. */
  topGap: 12,
  /** Space between the bar and the Now card under it. */
  cardGap: 14,
  fill: {
    day: { done: '#CDF24A', late: '#FF8FA0', today: '#8CC4FF', current: '#C9BEFF' },
    // The mock drew day only: night takes the Vapor colours of the same roles.
    night: { done: VAPOR.mint, late: VAPOR.pink, today: VAPOR.cyan, current: VAPOR.lavender },
  },
  /** A hold this long on the bar shows the key under it, for `keyShowMs`. There is no key otherwise. */
  keyHoldMs: 450,
  keyShowMs: 2500,
  key: { gap: 6, px: 11.5, swatch: { w: 12, h: 9, line: 2, radius: 3 }, pad: { x: 9, y: 6 }, radius: 10, line: 2, drop: 's' as const },
  /** The row under the card: Back, "n of N left", Next card. */
  nav: { gap: 8, px: 12.5, ink: '#555555' },
  /**
   * The current card's mark (Guy's pick B, HOUP-916): a box over its segment with a thick
   * outline and a pointer down to the card, in the card's colour. It slides along the bar
   * on POP_STACK.step (pick M1). Segments under it keep their own colour (Guy's comment).
   * Values: pick page today-bar-tie, mock.css `.mkB`.
   */
  mark: {
    /** It stands this far above and below the bar (26 high on a 16 bar). */
    rise: 5,
    /** It reaches this far past each side of its segment. */
    overhang: 3,
    line: 4,
    radius: 8,
    /** At night the ink is the dark Vapor ink, so the outline and pointer are white. */
    nightLine: '#FFFFFF',
    /** A triangle under the mark, its top `overlap` above the mark's bottom edge; the tip meets the card. */
    pointer: { w: 18, h: 11, overlap: 2 },
  },
  /** The card shows in the current segment's colour, so the two read as one. */
  cardFill: { day: '#C9BEFF', night: VAPOR.lavender },
  /** A day with nothing left: one full segment, and the next item on a white card with no slider. */
  emptyCard: { day: '#FFFFFF' },
} as const;

/**
 * The bar's segments: done first, then the Now card's queue in its order, then
 * any other open item (one the card does not show: no "now", or past its cap).
 * With `now`, an event that is already over counts as done, as the count does.
 */
export function todayBarSegments(todayItems: HeroItem[], queueIds: readonly string[], now?: Date): TodayBarSegment[] {
  const isDone = (i: HeroItem) => i.done || (!!now && heroItemEnded(i, now));
  const byId = new Map(todayItems.map((i) => [i.id, i]));
  const stateOf = (i: HeroItem): TodayBarState => (isDone(i) ? 'done' : i.overdue ? 'late' : 'today');
  const out: TodayBarSegment[] = todayItems.filter(isDone).map((i) => ({ id: i.id, state: 'done' }));
  const taken = new Set(out.map((s) => s.id));
  for (const id of queueIds) {
    const item = byId.get(id);
    if (!item || taken.has(id)) continue;
    taken.add(id);
    out.push({ id, state: stateOf(item) });
  }
  for (const item of todayItems) {
    if (taken.has(item.id)) continue;
    taken.add(item.id);
    out.push({ id: item.id, state: stateOf(item) });
  }
  return out;
}

/** "3 of 8 left": where the card is in the queue, for the row under it. */
export function todayBarPlace(index: number, count: number, doneToday = 0): string {
  if (count > 0) return `${index + 1} of ${count} left`;
  return doneToday > 0 ? 'All done today' : 'Nothing due today';
}

/** The bar's spoken label: "2 of 5 done, 1 late", or "All clear today" for the empty day's one full segment. */
export function todayBarWords(segments: readonly TodayBarSegment[], done: number, late: number): string {
  if (segments.length === 1 && segments[0].id === TODAY_BAR_ALL_CLEAR) return 'All clear today';
  return `${done} of ${segments.length} done${late ? `, ${late} late` : ''}`;
}

/**
 * How long a tapped segment keeps the mark while the stack travels to it
 * (HOUP-913). The card's own report takes over once it lands; this only lets
 * go of a tap the stack could not take. A move along the bar can be many
 * cards long, so it waits for every step, then `keyShowMs` more.
 */
export function todayBarPickHoldMs(from: number, to: number): number {
  return Math.abs(to - from) * TODAY_BAR_STEP_MS + POP_TODAY_BAR.keyShowMs;
}
/** The longest one card step takes: a pull back lands in 300 ms on phone and web. */
const TODAY_BAR_STEP_MS = 320;

/**
 * The Next button's words under the card (Guy's pick E1, HOUP-917): the deck still wraps,
 * so on the last card it says where Next goes, and the bar's mark slides back to the start.
 */
export function todayBarNextLabel(index: number, count: number): string {
  return count > 1 && index === count - 1 ? 'Back to first' : 'Next card';
}

/** The id of the empty day's one full segment. */
export const TODAY_BAR_ALL_CLEAR = 'all-clear';

/** The empty day's "Next up": the soonest open item after today, by day then time (items come unsorted). */
export function nextUpAfter(items: readonly HeroItem[], todayISO: string): HeroItem | null {
  let best: HeroItem | null = null;
  for (const i of items) {
    if (i.done || !i.dueDate || i.dueDate <= todayISO) continue;
    if (!best || i.dueDate < best.dueDate! || (i.dueDate === best.dueDate && (i.dueTime ?? '99') < (best.dueTime ?? '99'))) best = i;
  }
  return best;
}

/** Where the mark's box sits over a bar `width` wide (outline included) with `count` segments, at `place` (a segment index, fractional while it slides): centred on that segment's fill, 3 px past its divider lines. */
export function todayBarMarkBox(width: number, count: number, place: number): { left: number; width: number } {
  'worklet';
  const B = POP_TODAY_BAR;
  if (count < 1 || width <= 0) return { left: 0, width: 0 };
  // Every segment but the last carries a divider line on its right, so a fill is `share` wide and starts a `share + line` step after the one before.
  const share = (width - 2 * B.line - B.line * (count - 1)) / count;
  const w = share + B.line + 2 * B.mark.overhang;
  const centre = B.line + place * (share + B.line) + share / 2;
  return { left: centre - w / 2, width: w };
}

/**
 * Where the mark sits on the bar while the card stack is at `pos` (HOUP-932): the mark moves with
 * the stack's own value, so it is never a step ahead or behind the cards. `segs` is the bar segment
 * of the card at each rank from `rank0` (-1 for a card the bar does not show). Between two ranks
 * the mark is between their segments; -1 when neither card is on the bar.
 */
export function todayBarMarkPlace(pos: number, rank0: number, segs: readonly number[]): number {
  'worklet';
  const r = pos - rank0;
  const i = Math.floor(r);
  const f = r - i;
  const a = i >= 0 && i < segs.length ? segs[i] : -1;
  const b = i + 1 >= 0 && i + 1 < segs.length ? segs[i + 1] : -1;
  // At rest on a card the bar does not show: the bar keeps its own place for the mark.
  if (f === 0 || (a < 0 && b < 0)) return a;
  if (a < 0) return b;
  if (b < 0) return a;
  return a + (b - a) * f;
}

/** The leaving card's segment, kept from when it began to leave (todayBarRankSegs). */
export interface TodayBarHeldSeg {
  id: string;
  seg: number;
}

/**
 * The bar segment of the card at each rank (core nowStackRankIds), for todayBarMarkPlace (HOUP-932).
 * A finished card that peels off keeps the segment it had when it began to leave (`held`): once its
 * done write lands it moves in among the done segments, and the mark must not jump back there.
 */
export function todayBarRankSegs(
  ids: readonly (string | null)[],
  segments: readonly TodayBarSegment[],
  held: TodayBarHeldSeg | null
): { segs: number[]; held: TodayBarHeldSeg | null } {
  const find = (id: string | null) => (id ? segments.findIndex((s) => s.id === id) : -1);
  const leavingId = ids[0] === null && ids.length > 1 ? ids[1] : null;
  if (!leavingId) return { segs: ids.map(find), held: null };
  const keep = held && held.id === leavingId ? held : { id: leavingId, seg: find(leavingId) };
  return { segs: ids.map((id, i) => (i === 1 ? keep.seg : find(id))), held: keep };
}

/**
 * The segment under a finger `x` px from the bar's left edge while it drags along the bar (HOUP-933),
 * fractional so the mark follows the finger: the inverse of todayBarMarkBox's centre, kept on the bar.
 */
export function todayBarScrubAt(x: number, width: number, count: number): number {
  'worklet';
  const B = POP_TODAY_BAR;
  if (count < 1 || width <= 0) return 0;
  const share = (width - 2 * B.line - B.line * (count - 1)) / count;
  const place = (x - B.line - share / 2) / (share + B.line);
  return Math.min(Math.max(place, 0), count - 1);
}

/** Where a drag along the bar lets go: the open segment the card can show nearest `place`, or -1 (HOUP-933). */
export function todayBarSnap(place: number, pickable: readonly boolean[]): number {
  'worklet';
  let best = -1;
  for (let i = 0; i < pickable.length; i++) {
    if (pickable[i] && (best < 0 || Math.abs(i - place) < Math.abs(best - place))) best = i;
  }
  return best;
}

