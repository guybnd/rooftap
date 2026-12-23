// A long list shows its first rows and a "Show N more" row (HOUP-1025, from
// What's new's history in HOUP-1010). Guy, Dec 21: "should upcoming also stay
// maybe minimized past 10 items and allow to press to see more?" One rule for
// every capped list, phone and web: the cut, the count behind it, the label.
import { takeRows } from './draw-steps';

/** Rows Home's Upcoming feed shows before "Show more". */
export const HOME_FEED_ROWS = 10;

/**
 * Rows any list card (ListGroup, phone and web) shows before "Show more", unless
 * the list sets its own cap (HOUP-1030, speed rule 3). Every
 * row is native views and hooks; a list past a screen or two of rows paid for
 * rows nobody had scrolled to. A list that must show everything is a virtual
 * list (FlashList) instead.
 */
export const LIST_ROWS = 25;

/** The label of the "Show more" row under a capped list card. */
export function listShowMoreLabel(hidden: number): string {
  return showMoreLabel(hidden, 'item', 'items');
}

/**
 * Whether a list card's child is one of the rows in `keep`, by the key it was given.
 * React.Children.toArray wraps that key (".$id", ".1:$id").
 */
export function keptChild(child: unknown, keep: ReadonlySet<string>): boolean {
  const key = (child as { key?: string | null } | null)?.key;
  return key != null && keep.has(key.replace(/^[^$]*\$/, ''));
}

/**
 * The first `cap` rows, or all of them once "Show more" is pressed; and how many wait behind the cut.
 * A row that `keep` picks shows wherever it falls: one the person just added never lands out of sight.
 */
export function capRows<T>(rows: readonly T[], cap: number, showAll: boolean, keep?: (row: T) => boolean): { shown: readonly T[]; hidden: number } {
  if (showAll || rows.length <= cap) return { shown: rows, hidden: 0 };
  const shown = keep ? rows.filter((row, i) => i < cap || keep(row)) : rows.slice(0, cap);
  return { shown, hidden: rows.length - shown.length };
}

/**
 * Grouped rows (day groups) cut to `cap` rows in all, in order, as core
 * takeRows counts them (a group with no rows counts as one). `atLeast` rows
 * are kept however far down (a place something lands on), and a group that
 * `whole` picks is never cut through: once it shows, it shows all its rows.
 * `hidden` counts only real rows behind the cut.
 */
export function capGroups<G, T>(
  groups: readonly G[],
  items: (group: G) => readonly T[],
  cap: number,
  showAll: boolean,
  opts: { atLeast?: number; whole?: (group: G) => boolean } = {},
): { groups: { group: G; items: readonly T[] }[]; hidden: number } {
  const all = groups.map((group) => ({ group, items: items(group) }));
  const total = all.reduce((n, g) => n + Math.max(1, g.items.length), 0);
  const limit = Math.max(cap, opts.atLeast ?? 0);
  if (showAll || total <= limit) return { groups: all, hidden: 0 };
  const shown = takeRows(groups, items, limit);
  const last = shown[shown.length - 1];
  if (last && opts.whole?.(last.group)) shown[shown.length - 1] = { group: last.group, items: items(last.group) };
  // A cut that only drops empty groups hides nothing: show them all, as there would be no Show more to reach them.
  if (rowsIn(all) === rowsIn(shown)) return { groups: all, hidden: 0 };
  return { groups: shown, hidden: rowsIn(all) - rowsIn(shown) };
}

function rowsIn<T>(list: readonly { items: readonly T[] }[]): number {
  return list.reduce((n, g) => n + g.items.length, 0);
}

/**
 * Home's Upcoming feed, cut (phone and web): its first HOME_FEED_ROWS rows,
 * then Show more. Overdue and today's rows always show (today is never behind
 * the cut, so a long overdue list cannot hide it), the cut falls only between
 * days, and a group holding a row that must show (one just added, or one
 * carried to Tomorrow) is drawn through.
 */
export function capHomeFeed<G extends { key: string; items: readonly I[] }, I>(
  groups: readonly G[],
  opts: { today: string; tomorrow: string; open: boolean; keepThrough?: (group: G) => boolean },
): { groups: G[]; hidden: number } {
  const items = (g: G) => g.items;
  const keep = (g: G) => g.key === 'earlier' || g.key === opts.today || (opts.keepThrough?.(g) ?? false);
  const { groups: cut, hidden } = capGroups(groups, items, HOME_FEED_ROWS, opts.open, {
    atLeast: rowsThrough(groups, items, keep),
    whole: (g) => g.key === opts.tomorrow || g.key === opts.today,
  });
  // The cut falls between days, never inside one (a day showing 1 of its 2 rows gave no hint that more
  // waited): a later day the cap would cut goes behind Show more whole, unless it is the only later day left.
  let shown = cut;
  let behind = hidden;
  const last = shown[shown.length - 1];
  const laterDays = shown.filter(({ group }) => !keep(group)).length;
  if (last && hidden > 0 && last.items.length < last.group.items.length && !keep(last.group) && laterDays > 1) {
    shown = shown.slice(0, -1);
    behind += last.items.length;
  } else if (last && last.items.length < last.group.items.length) {
    shown = [...shown.slice(0, -1), { group: last.group, items: last.group.items }];
    behind -= last.group.items.length - last.items.length;
  }
  return { groups: shown.map(({ group, items: rows }) => (rows === group.items ? group : { ...group, items: rows as G['items'] })), hidden: behind };
}

/** Rows through the last group that `keep` picks, as capGroups counts them: its `atLeast`. */
export function rowsThrough<G, T>(groups: readonly G[], items: (group: G) => readonly T[], keep: (group: G) => boolean): number {
  let n = 0;
  let through = 0;
  for (const g of groups) {
    n += Math.max(1, items(g).length);
    if (keep(g)) through = n;
  }
  return through;
}

/** The row under a cut list: "Show 1 more change", "Show 12 more items". */
export function showMoreLabel(hidden: number, one: string, many: string): string {
  return hidden === 1 ? `Show 1 more ${one}` : `Show ${hidden} more ${many}`;
}
