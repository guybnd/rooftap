'use client';

// One store's live rows for a slot source: the store opened for the group
// (undefined opens the inert one), kept in sync, and read only while the
// surface is active, so a closed sheet doesn't subscribe.
//
// Read through useRows, so the array keeps its identity until a row changes
// and a slot's useMemo over it does not rerun on every render.

import type { GroupStore, SyncedRow } from '../data/create-group-store';
import { useReconnectSync } from '../data/create-group-store';
import { useRows } from '../data/use-rows';

export function useSlotRows<T extends SyncedRow>(
  store: GroupStore<T>,
  groupId: string | undefined,
  active = true,
): T[] {
  const store$ = store(groupId);
  useReconnectSync(store$ as never);
  return useRows(store$, undefined, { active });
}
