'use client';

// The Groceries search box, shared by apps/web/src/app/groceries/page.tsx and
// apps/mobile's groceries tab. Fuzzy search on name and notes (FLUX-110), and
// naming an aisle ("dairy") also lists everything in it. "2 milk" searches
// for "milk"; the quantity rides along in `searchEntry` for the add panel.
// The To buy filter is not applied here: each screen cuts that per aisle, so
// "no items match" never reads like "everything matched is hidden".

import { useMemo } from 'react';
import type { GroceryCustomAisle, GroceryItem } from '../../types';
import Fuse from 'fuse.js';
import { fuzzySearchGetFn, useFuzzySearch } from '../../hooks/use-fuzzy-search';
import { getAisleMeta, groceryAislesMatching, grocerySearchResults, grocerySearchResultsEmpty, isAisleName, parseGroceryEntry } from './groceries';
import type { LibraryOverride } from './item-library';
import { formatMoney } from '../../money-format';
import { groceriesWithAisleMatches } from './grocery-list-view';

export function useGrocerySearch(items: GroceryItem[], search: string, customAisles: GroceryCustomAisle[]) {
  const searchEntry = useMemo(() => parseGroceryEntry(search), [search]);
  const fuzzyItems = useFuzzySearch(items, searchEntry.name, ['name', 'notes']);
  const searchedItems = useMemo(
    () => groceriesWithAisleMatches(fuzzyItems, items, groceryAislesMatching(searchEntry.name, customAisles)),
    [fuzzyItems, items, searchEntry.name, customAisles]
  );
  // Name-only fuzzy hits for the results card, so a typo ("chiken") still
  // offers the row you have ("Chicken") right under the bar. Not debounced
  // (unlike the list's search): the card must never show the last query's
  // rows, or every row while the first letter waits. Best match first.
  const nameFuse = useMemo(
    () => new Fuse(items, { keys: ['name'], threshold: 0.4, ignoreLocation: true, getFn: fuzzySearchGetFn }),
    [items]
  );
  const nameHits = useMemo(
    () => (searchEntry.name.trim() ? nameFuse.search(searchEntry.name).map((r) => r.item) : []),
    [nameFuse, searchEntry.name]
  );
  return { searchEntry, searchedItems, nameHits };
}

/**
 * The search results card both Groceries screens show under the search bar
 * (pick page option A, HOUP-939). `off` hides it (the phone's reorder mode,
 * Select mode on both). While the card shows, the list under it stays whole
 * (`listItems` is every item): filtering it on every key mounted and unmounted
 * dozens of rows, which froze the phone. Only a search the card leaves to the
 * list (an aisle name such as "dairy" with no row named like it) filters it.
 */
export function useGrocerySearchCard(opts: {
  items: GroceryItem[];
  library: LibraryOverride[];
  search: string;
  customAisles: GroceryCustomAisle[];
  off: boolean;
}) {
  const { items, library, search, customAisles, off } = opts;
  const { searchEntry, searchedItems, nameHits } = useGrocerySearch(items, search, customAisles);
  const results = useMemo(
    () => grocerySearchResults(items, library, search, customAisles, nameHits),
    [items, library, search, customAisles, nameHits]
  );
  const searching = search.trim().length > 0;
  const show =
    searching &&
    !off &&
    !grocerySearchResultsEmpty(results) &&
    !(results.items.length === 0 && isAisleName(searchEntry.name, customAisles));
  const listSearching = searching && !show;
  return { searchEntry, results, show, listSearching, listItems: listSearching ? searchedItems : items };
}

/** A card row's second line: the aisle and, when known, the price ("Pantry · ~$3"). */
export function grocerySearchRowSub(aisle: string, cents: number | null | undefined, customAisles?: GroceryCustomAisle[]): string {
  return `${getAisleMeta(aisle, customAisles).label}${cents != null ? ` · ~${formatMoney(cents)}` : ''}`;
}
