// The Pop card stack's maths (Home's big card, packages/ui now-card-stack.tsx), pure so it is tested
// here and runs on the UI thread as worklets.
//
// Every card of the queue is mounted, and one value, `pos`, says where the stack is: whole at rest,
// between two ranks while it moves. Ranks count along the queue for good (a flick adds one, a pull back
// takes one), and the card of queue place `q` has rank `origin + q`, give or take whole turns of the
// queue. So a flick, a pull back, a tap on Next and a drag along the today bar all just move `pos`,
// on the UI thread, and a card's place follows from `pos` alone (HOUP stack-swipe, Guy Dec 21 2026:
// "my next swipe is blocked until it settles").

/**
 * How far down the stack a card is while the stack is at `pos`: 0 on top, 1 just under it, and so on,
 * wrapped round the queue of `count` so it is always in [0, count). Past `count - 1` it is the card
 * before the top one, off the left edge: `place - count` runs from -1 (waiting) to 0 (on top).
 */
export function nowStackPlace(rank: number, pos: number, count: number): number {
  'worklet';
  if (count < 2) return rank - pos;
  const r = (rank - pos) % count;
  return r < 0 ? r + count : r;
}

/**
 * "No card": the value a stack's rank slot (held, coming back, leaving) holds when it is empty.
 * Never a real rank, and never the same card as one (see nowStackSameCard).
 */
export const NOW_STACK_NO_RANK = -1e9;

/**
 * True when two ranks are the same card of a queue of `count`. An empty slot (NOW_STACK_NO_RANK) is
 * no card at all. Round 12 on the Pixel: wrapped round the queue, -1e9 matched every card whose rank
 * left the same remainder (rank 2 of 6), so one card stood as "coming back" from the moment the app
 * opened, drawn over every other card for good.
 */
export function nowStackSameCard(a: number, b: number, count: number): boolean {
  'worklet';
  if (count < 1 || a === NOW_STACK_NO_RANK || b === NOW_STACK_NO_RANK) return false;
  return ((((a - b) % count) + count) % count) === 0;
}

/** The queue place of the card at `rank`. */
export function nowStackQueueAt(rank: number, origin: number, count: number): number {
  'worklet';
  if (count < 1) return 0;
  return ((((rank - origin) % count) + count) % count);
}

/**
 * The stack's own height at `pos`: between the heights of the two cards it is between. `heights` is
 * each queue place's card (0 while not measured), `leave` the height of a finished card that is
 * leaving at `leaveRank` (the queue starts on the rank after it). A card not measured yet borrows its
 * neighbour's height, so the stack never shrinks to nothing.
 */
export function nowStackHeight(pos: number, origin: number, heights: readonly number[], leaveRank: number, leave: number): number {
  'worklet';
  const n = heights.length;
  const at = (rank: number): number => {
    if (rank === leaveRank && leave > 0) return leave;
    if (n < 1) return leave;
    return heights[nowStackQueueAt(rank, origin, n)];
  };
  const i = Math.floor(pos);
  const f = pos - i;
  let a = at(i);
  let b = f > 0 ? at(i + 1) : a;
  if (a <= 0) a = b;
  if (b <= 0) b = a;
  return a + (b - a) * f;
}

/**
 * Where a drag along Home's today bar puts the stack (Guy: "i expect the cards to fly through as i
 * swipe"): the queue place, fractional, under bar place `place` (core todayBarScrubAt). `segs` is the
 * bar segment of each queue place's card (-1 for one the bar does not show). Between two cards the
 * stack is between them, so the cards fly through under the finger. A bar whose order is not the
 * queue's snaps to the nearest card instead. -1 when no card is on the bar.
 */
export function nowStackScrubQueue(place: number, segs: readonly number[]): number {
  'worklet';
  let first = -1;
  let last = -1;
  let ordered = true;
  for (let j = 0; j < segs.length; j++) {
    if (segs[j] < 0) continue;
    if (last >= 0 && segs[j] <= segs[last]) ordered = false;
    if (first < 0) first = j;
    last = j;
  }
  if (first < 0) return -1;
  if (!ordered) {
    let best = first;
    for (let j = 0; j < segs.length; j++) if (segs[j] >= 0 && Math.abs(segs[j] - place) < Math.abs(segs[best] - place)) best = j;
    return best;
  }
  if (place <= segs[first]) return first;
  if (place >= segs[last]) return last;
  let prev = first;
  for (let j = first + 1; j <= last; j++) {
    if (segs[j] < 0) continue;
    if (place <= segs[j]) return prev + ((j - prev) * (place - segs[prev])) / (segs[j] - segs[prev]);
    prev = j;
  }
  return last;
}

/**
 * The card at each rank for Home's today bar (core now-card-link, todayBarMarkPlace): a window of
 * whole turns round `origin`, so the mark rides `pos` through a run of flicks or a drag along the bar
 * before the stack has told React where it landed. A finished card leaving at `leaveRank` is on top
 * with the queue after it, in the shape todayBarRankSegs reads (`[null, leaving, ...]`).
 */
export function nowStackRankWindow(
  ids: readonly string[],
  origin: number,
  leaving: { id: string; rank: number } | null
): { rank0: number; ids: (string | null)[] } {
  const n = ids.length;
  const at = (rank: number) => ids[nowStackQueueAt(rank, origin, n)];
  if (leaving) {
    const after = Array.from({ length: n ? n + 1 : 0 }, (_, k) => at(leaving.rank + 1 + k));
    return { rank0: leaving.rank - 1, ids: [null, leaving.id, ...after] };
  }
  if (!n) return { rank0: origin, ids: [] };
  const rank0 = origin - n;
  return { rank0, ids: Array.from({ length: 4 * n + 1 }, (_, k) => at(rank0 + k)) };
}
