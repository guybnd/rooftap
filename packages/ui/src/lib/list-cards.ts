// Which card each row of a flattened list belongs to (HOUP-783, ListSlice).
import type { RowPos } from './virtual-list';

/**
 * Each row's card, by row id: a card starts at a row placed 'first' or
 * 'only' and runs to its 'last'. A row with no place (a group's label)
 * joins the card under it. Rows are read in list order.
 */
export function listCards(rows: readonly { id: string; pos?: RowPos }[]): Map<string, string> {
  const out = new Map<string, string>();
  let card: string | null = null;
  let waiting: string[] = [];
  for (const row of rows) {
    if (row.pos == null) {
      waiting.push(row.id);
      card = null;
      continue;
    }
    if (row.pos === 'first' || row.pos === 'only' || card == null) card = row.id;
    out.set(row.id, card);
    waiting.forEach((id) => out.set(id, card as string));
    waiting = [];
    if (row.pos === 'last' || row.pos === 'only') card = null;
  }
  // A label with no rows under it moves on its own.
  waiting.forEach((id) => out.set(id, id));
  return out;
}
