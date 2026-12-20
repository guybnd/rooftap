// Draw the top of a long page first (HOUP-965). A page that mounts with many
// rows draws them all in one go before anything shows: on a cold start Home's
// feed was most of "Draw Home" (836 ms on Guy's phone). The first rows (what a
// phone shows above the fold) draw at once; the rest follow a few at a time,
// one step per frame, so the page shows sooner and the thread stays free for
// a tap between steps.

/** Rows drawn in the first frame, then rows added per later frame. */
export const DRAW_STEPS = { first: 4, step: 8 } as const;

/** Cuts groups of rows to `limit` rows in all, in order. A group with none left is dropped. */
export function takeRows<G, T>(groups: readonly G[], items: (group: G) => readonly T[], limit: number): { group: G; items: readonly T[] }[] {
  const out: { group: G; items: readonly T[] }[] = [];
  let left = limit;
  for (const group of groups) {
    if (left <= 0) break;
    const all = items(group);
    // A group with no rows (a day header that only offers "add") counts as one row.
    const take = all.length === 0 ? [] : all.slice(0, left);
    out.push({ group, items: take });
    left -= Math.max(1, take.length);
  }
  return out;
}

/** The count to draw next: the first step, then one more step each time, up to `total`. */
export function nextDrawCount(shown: number, total: number, steps: { first: number; step: number } = DRAW_STEPS): number {
  if (shown <= 0) return Math.min(total, steps.first);
  return Math.min(total, shown + steps.step);
}
