'use client';

import { use$ } from '@legendapp/state/react';
import { syncState, type Observable } from '@legendapp/state';
import { readableRows } from './use-rows';
import { storeRequiredFields, type GroupRecord, type SyncedRow } from './create-group-store';

/**
 * Replaces the ~14 duplicated `cacheLoading || (!storeLoaded && items.length === 0)`
 * guards with one hook. Accepts every Legend store a page reads from — a page is
 * "loaded" only once all of them have resolved their initial sync.
 */
export function useStoreLoaded(...stores: Observable[]): boolean {
  return use$(() => stores.every((store) => syncState(store).isLoaded.get()));
}

/**
 * True once every store can draw its rows: its first server pull is done, or
 * the copy saved on this device has loaded and holds rows. `useStoreLoaded`
 * waits for the server pull (Legend's `isLoaded` turns true only then), so a
 * page that gates on it shows a skeleton over rows it already has until the
 * network answers, and with no network it never draws them (HOUP-968).
 *
 * A store whose saved copy is empty still waits for the server, so a page
 * never claims "nothing here yet" before it has asked.
 */
export function useStoreDrawable(...stores: Observable[]): boolean {
  return use$(() => stores.every(storeDrawable));
}

function storeDrawable(store: Observable): boolean {
  const state = syncState(store);
  if (state.isLoaded.get()) return true;
  if (!state.isPersistLoaded.get()) return false;
  // Read once: the saved copy loads in one go, and a later server pull flips isLoaded.
  // Same rule as useRows, so a row it would drop never counts as one to draw.
  const required = storeRequiredFields(store as unknown as Observable<GroupRecord<SyncedRow>>);
  return readableRows(store.peek() as Record<string, SyncedRow | undefined> | null, required).length > 0;
}
