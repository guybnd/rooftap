'use client';

import { useMemo } from 'react';
import type { Agent, ApartmentWithScore } from '../../types';
import type { ApartmentSort } from './homesearch-parts';
import { sortListings } from './listings';

/** The listings a grid draws: only the picked agents' ones, in the picked order. */
export function useSortedListings<T extends ApartmentWithScore>(
  listings: readonly T[],
  sortBy: ApartmentSort,
  agentFilter: readonly string[] | undefined,
  agentsOf: ReadonlyMap<string, readonly Agent[]>,
): T[] {
  return useMemo(() => {
    const shown = agentFilter?.length ? listings.filter((l) => agentsOf.get(l.id)?.some((a) => agentFilter.includes(a.id))) : listings;
    return sortListings(shown, sortBy);
  }, [listings, sortBy, agentFilter, agentsOf]);
}
