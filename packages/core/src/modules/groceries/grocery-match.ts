// Which grocery item a name means: the one match for a recipe's ingredient, the
// meal plan, Home's quick add, the Assistant and offered groceries. "Egg" is
// "Eggs" (canonicalizeItemName), a name spelled the same way wins over its
// plural, and deleted or half-synced rows never match.
import type { GroceryItem } from '../../types';
import { canonicalizeItemName } from './shelf-life-defaults';

/** The key two names share when they mean the same item. */
export function groceryNameKey(name: string | null | undefined): string {
  return canonicalizeItemName(name ?? '');
}

const spelled = (name: string | null | undefined): string => (name ?? '').toLowerCase().trim().replace(/\s+/g, ' ');

export interface GroceryMatchIndex {
  /** The first live item per spelling, and per key. */
  exact: ReadonlyMap<string, GroceryItem>;
  folded: ReadonlyMap<string, GroceryItem>;
}

// Built once per list: a recipe screen matches every ingredient of every recipe
// against the same list. Keyed on the array: callers pass one they don't edit
// afterwards (useRows' array, a fetched list); a changed list is a new array.
const indexes = new WeakMap<readonly GroceryItem[], GroceryMatchIndex>();

export function groceryMatchIndex(items: readonly GroceryItem[]): GroceryMatchIndex {
  const kept = indexes.get(items);
  if (kept) return kept;
  const exact = new Map<string, GroceryItem>();
  const folded = new Map<string, GroceryItem>();
  for (const item of items) {
    if (!item || item.deleted) continue;
    const name = spelled(item.name);
    if (!name) continue;
    if (!exact.has(name)) exact.set(name, item);
    const key = groceryNameKey(name);
    if (!folded.has(key)) folded.set(key, item);
  }
  const index = { exact, folded };
  indexes.set(items, index);
  return index;
}

export function matchFromIndex(name: string | null | undefined, index: GroceryMatchIndex): GroceryItem | null {
  const text = spelled(name);
  if (!text) return null;
  return index.exact.get(text) ?? index.folded.get(groceryNameKey(text)) ?? null;
}

/** The live item `name` means on this list, or null. */
export function matchGrocery(name: string | null | undefined, items: readonly GroceryItem[]): GroceryItem | null {
  return matchFromIndex(name, groceryMatchIndex(items));
}
