/** How a list closes the gap a row leaves, and opens one for a row that comes back (the Documents redesign's own numbers). */
export const LIST_REFLOW = { ms: 280, bezier: [0.45, 0, 0.55, 1] as const } as const;

/** A row that has left the list's data and still shows while the rows under it close up over it. */
export type LeavingRow<T> = T & { leaving: { height: number } };

export function isLeaving<T extends object>(row: T): row is LeavingRow<T> {
  return 'leaving' in row;
}

/**
 * The rows to draw after a change: `next`, with each row of `shown` that left
 * it kept behind the row it stood behind. `heightOf` says how tall a row was,
 * or null for a row that just goes (a label).
 */
export function rowsWithLeaving<T extends { id: string }>(shown: readonly T[], next: readonly T[], heightOf: (row: T) => number | null): T[] {
  const stay = new Set(next.map((row) => row.id));
  const behind = new Map<string | null, T[]>();
  let last: string | null = null;
  for (const row of shown) {
    if (stay.has(row.id)) {
      last = row.id;
      continue;
    }
    const height = isLeaving(row) ? row.leaving.height : heightOf(row);
    if (height === null) continue;
    const kept: T = isLeaving(row) ? row : { ...row, leaving: { height } };
    behind.set(last, [...(behind.get(last) ?? []), kept]);
  }
  if (behind.size === 0) return [...next];
  return withCardFoot([...(behind.get(null) ?? []), ...next.flatMap((row) => [row, ...(behind.get(row.id) ?? [])])]);
}

/** A row's place in its card, for a list that draws a card row by row. */
type Pos = 'only' | 'first' | 'middle' | 'last';

/** The foot of a card stays on its last row until that row is gone: its shadow would show between the two. */
function withCardFoot<T extends object>(rows: T[]): T[] {
  const posOf = (row: T | undefined) => (row as { pos?: Pos } | undefined)?.pos;
  return rows.map((row, i) => {
    const pos = posOf(row);
    const under = rows[i + 1];
    if ((pos !== 'last' && pos !== 'only') || isLeaving(row) || !under || !isLeaving(under)) return row;
    const underPos = posOf(under);
    return underPos === 'last' || underPos === 'middle' ? { ...row, pos: pos === 'only' ? 'first' : 'middle' } : row;
  });
}
