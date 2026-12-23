'use client';

// The household's Scout searches, for the Shopper list and the archived page
// on both apps.

import { useMemo } from 'react';
import { scoutRunLists, useScoutOverrides } from '../../archive-undo';
import { syncStoreNow, useReconnectSync } from '../../data/create-group-store';
import { shopperSearches$ } from '../../data/stores';
import { useRows } from '../../data/use-rows';

export function useScoutRuns(groupId: string | null | undefined) {
  const searches$ = shopperSearches$(groupId ?? undefined);
  useReconnectSync(searches$);
  // An archive, a delete or its Undo shows at once, before sync brings it. A
  // deleted search stays in `runs` so that Undo can bring it back that way.
  const overrides = useScoutOverrides();
  const runs = useRows(searches$, undefined, { includeDeleted: true });
  const lists = useMemo(
    () => scoutRunLists(runs),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `overrides` counts the changes scoutRunLists reads
    [runs, overrides],
  );
  /** Asks the server for them again, after a row's archive or delete. */
  return { ...lists, refresh: () => syncStoreNow(searches$) };
}
