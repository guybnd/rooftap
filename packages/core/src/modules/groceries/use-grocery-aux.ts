'use client';

// The extra data a grocery card needs beyond the item itself: the group's
// custom aisles (the card's aisle picker and accent colours) and the shared
// item library (learned prices and shelf lives). Neither is offline-synced;
// offline, cards fall back to code-default aisles and prices. Each app passes
// its own Supabase client getter.

import { useCallback, useEffect, useMemo, useState } from 'react';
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

// The last aisles and library fetched per household, so a screen that mounts
// after another reader (Groceries after Home's card) starts with them instead
// of empty lists, and its rows draw once rather than again when the fetch
// lands (HOUP-966).
const lastAux = new Map<string, { aisles: GroceryCustomAisle[]; library: LibraryOverride[] }>();

/** The new list, or the old one when nothing in it changed, so readers keep a stable reference. */
function keepIfSame<T>(prev: T[], next: T[]): T[] {
  if (prev.length !== next.length) return next;
  return JSON.stringify(prev) === JSON.stringify(next) ? prev : next;
}

/** `getClient` must be stable (a module function), or the fetch reruns each render. */
export function useGroceryAux(groupId: string | null | undefined, getClient: () => SupabaseClient): GroceryAux {
  const [customAisles, setCustomAisles] = useState<GroceryCustomAisle[]>(() => (groupId && lastAux.get(groupId)?.aisles) || []);
  const [library, setLibrary] = useState<LibraryOverride[]>(() => (groupId && lastAux.get(groupId)?.library) || []);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!groupId) return;
    let cancelled = false;
    (async () => {
      try {
        const supabase = getClient();
        const [aisles, libraryRows] = await Promise.all([
          fetchCustomAisles(supabase, groupId),
          fetchItemLibrary(supabase, groupId),
        ]);
        if (cancelled) return;
        const prev = lastAux.get(groupId);
        const kept = {
          aisles: prev ? keepIfSame(prev.aisles, aisles) : aisles,
          library: prev ? keepIfSame(prev.library, libraryRows) : libraryRows,
        };
        lastAux.set(groupId, kept);
        setCustomAisles((cur) => keepIfSame(cur, kept.aisles));
        setLibrary((cur) => keepIfSame(cur, kept.library));
      } catch {
        // Offline, or the client isn't bound yet: the caller still renders
        // with code-default aisles and prices.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [groupId, nonce, getClient]);

  const libMap = useMemo(() => buildLibraryMap(library), [library]);
  const priceFor = useCallback((name: string) => resolveItemDefaults(name, libMap).priceCents, [libMap]);
  const refresh = useCallback(() => setNonce((n) => n + 1), []);

  return useMemo(
    () => ({ customAisles, library, libMap, priceFor, refresh }),
    [customAisles, library, libMap, priceFor, refresh]
  );
}
