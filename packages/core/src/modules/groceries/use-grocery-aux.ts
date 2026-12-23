'use client';

// The extra data a grocery card needs beyond the item itself: the group's
// custom aisles (the card's aisle picker and accent colours) and the shared
// item library (learned prices and shelf lives). Neither is in a synced store;
// offline, cards use the last answer kept on the device, else code-default
// aisles and prices. Each app passes its own Supabase client getter.

import { useCallback, useMemo } from 'react';
import { useServerRead } from '../../data/use-server-read';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { GroceryCustomAisle, GroceryItem } from '../../types';
import { buildLibraryMap, readItemLibrary, resolveItemDefaults, type LibraryOverride } from './item-library';
import { fetchCustomAisles } from './custom-aisles';
import { missingNames } from '../../data/use-read-for-missing';
import { AISLE_ORDER } from './groceries';

export interface GroceryAux {
  /** Custom aisles for the group, in their sort order. */
  customAisles: GroceryCustomAisle[];
  /** The item library rows. */
  library: LibraryOverride[];
  /** Normalised name to library override. */
  libMap: Map<string, LibraryOverride>;
  /** Typical price (cents) for an item name, from the library or code defaults. */
  priceFor: (name: string) => number | null;
  /** Fetch both again, e.g. after the library learned a price. */
  refresh: () => void;
}

const NO_AUX: { aisles: GroceryCustomAisle[]; library: LibraryOverride[] } = { aisles: [], library: [] };

/** The aisles `items` sit in that are neither built in nor in `aisles`: another member just made them. */
export function unknownAisles(items: readonly GroceryItem[], aisles: readonly GroceryCustomAisle[]): string {
  return missingNames(items.map((i) => (i.deleted ? null : i.aisle)), new Set([...AISLE_ORDER, ...aisles.map((a) => a.name)]));
}

/**
 * `getClient` must be stable (a module function), or the read reruns each
 * render. A screen that stays open passes its live `items`, so an aisle
 * another member makes is read when their item lands in it.
 */
export function useGroceryAux(
  groupId: string | null | undefined,
  getClient: () => SupabaseClient,
  items?: readonly GroceryItem[]
): GroceryAux {
  // Through core useServerRead (HOUP-1042): a screen that mounts after another
  // reader (Groceries after Home's card) starts with the last aisles and
  // library, and an equal answer keeps the same lists, so its rows draw once
  // rather than again when the read lands (HOUP-966). Offline they start from
  // the answer kept on this device, or code-default aisles and prices.
  const read = useCallback(async () => {
    const supabase = getClient();
    const [aisles, library] = await Promise.all([fetchCustomAisles(supabase, groupId as string), readItemLibrary(supabase, groupId as string)]);
    return { aisles, library };
  }, [groupId, getClient]);
  const missing = useCallback((held: unknown) => (items ? unknownAisles(items, (held as typeof NO_AUX).aisles) : ''), [items]);
  const { data, refresh: reread } = useServerRead('groceries.aux', groupId, read, { empty: NO_AUX, keep: true, missing });
  const { aisles: customAisles, library } = data ?? NO_AUX;

  const libMap = useMemo(() => buildLibraryMap(library), [library]);
  const priceFor = useCallback((name: string) => resolveItemDefaults(name, libMap).priceCents, [libMap]);
  const refresh = useCallback(() => {
    reread().catch(() => {
      // Offline: the last aisles and library stay.
    });
  }, [reread]);

  return useMemo(
    () => ({ customAisles, library, libMap, priceFor, refresh }),
    [customAisles, library, libMap, priceFor, refresh]
  );
}
