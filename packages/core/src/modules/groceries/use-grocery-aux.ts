'use client';

// The extra data a grocery card needs beyond the item itself: the group's
// custom aisles (the card's aisle picker and accent colours) and the shared
// item library (learned prices and shelf lives). Neither is offline-synced;
// offline, cards fall back to code-default aisles and prices. Each app passes
// its own Supabase client getter.

import { useCallback, useMemo } from 'react';
import { useServerRead } from '../../data/use-server-read';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { GroceryCustomAisle } from '../../types';
import { buildLibraryMap, fetchItemLibrary, resolveItemDefaults, type LibraryOverride } from './item-library';
import { fetchCustomAisles } from './custom-aisles';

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

/** `getClient` must be stable (a module function), or the read reruns each render. */
export function useGroceryAux(groupId: string | null | undefined, getClient: () => SupabaseClient): GroceryAux {
  // Through core useServerRead (HOUP-1042): a screen that mounts after another
  // reader (Groceries after Home's card) starts with the last aisles and
  // library, and an equal answer keeps the same lists, so its rows draw once
  // rather than again when the read lands (HOUP-966). Offline, or before the
  // client is bound, cards use code-default aisles and prices.
  const read = useCallback(async () => {
    const supabase = getClient();
    const [aisles, library] = await Promise.all([fetchCustomAisles(supabase, groupId as string), fetchItemLibrary(supabase, groupId as string)]);
    return { aisles, library };
  }, [groupId, getClient]);
  const { data, refresh: reread } = useServerRead('groceries.aux', groupId, read, { empty: NO_AUX });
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
