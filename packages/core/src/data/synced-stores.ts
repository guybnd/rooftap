'use client';

// Every synced store, and what starts them when the app opens.
//
// A store runs from its first use, and its unsent changes go out only once it
// runs. A place added offline used to wait until somebody opened Places,
// because the start-up list was kept by hand and Places was never added to it.
// So the list is the stores folder itself: a new store joins by being exported
// there (synced-stores.test.ts holds it to the module manifests' tables).

import { useEffect } from 'react';
import { useModules } from '../modules-store';
import { isStoreSynced } from '../store-modules';
import { cacheScope } from './cache-person';
import type { GroupStore, SyncedRow } from './create-group-store';
import { getStoreEnvironment } from './store-environment';
import * as stores from './stores';

/** Every synced store by its table. */
export const GROUP_STORES: ReadonlyMap<string, GroupStore<SyncedRow>> = new Map(
  Object.values(stores).flatMap((s) =>
    typeof s === 'function' && 'collection' in s ? [[s.collection, s as unknown as GroupStore<SyncedRow>] as const] : [],
  ),
);

/** Whether the store's copy on this device holds changes the server never got. Reads the saved copy, without starting the store. */
export function hasUnsentWrites(store$: GroupStore<SyncedRow>, groupId: string): boolean {
  const config = getStoreEnvironment().getPersistConfig(store$.storageName, cacheScope(groupId)) as {
    name?: string;
    plugin?: { getMetadata?: (table: string, config: unknown) => { pending?: Record<string, unknown> } | null | undefined };
  };
  if (!config.name) return false;
  const pending = config.plugin?.getMetadata?.(config.name, config)?.pending;
  return !!pending && Object.keys(pending).length > 0;
}

/**
 * Starts the household's synced stores, for the modules that are on:
 * all of them, or (`unsentOnly`) just those with changes still to send.
 * Starting one loads its copy, pulls, and sends what waits. It goes through
 * the app's catch-up queue, after the page on screen. Returns the stop.
 */
export function startSyncedStores(groupId: string, enabled: ReadonlySet<string>, { unsentOnly = false }: { unsentOnly?: boolean } = {}): () => void {
  const env = getStoreEnvironment();
  const waiting = new Map<string, () => void>();
  const synced = [...GROUP_STORES].filter(([collection]) => isStoreSynced(collection, enabled));
  const queue = (name: string, run: () => void) => {
    waiting.set(name, () => {
      waiting.delete(name);
      run();
    });
  };
  if (unsentOnly) {
    // One turn for the check itself: it reads a small record per store.
    queue('', () => {
      for (const [, store$] of synced) if (hasUnsentWrites(store$, groupId)) store$(groupId).get();
    });
  } else {
    for (const [collection, store$] of synced) queue(collection, () => store$(groupId).get());
  }
  const go = () => {
    for (const [name, run] of [...waiting]) {
      if (env.staggerCatchUp) env.staggerCatchUp(run, name);
      else run();
    }
  };
  go();
  // Leaving the app empties the catch-up queue, so what had not started yet is queued again on return.
  const unsubscribe = env.subscribeForeground(go, () => {});
  return () => {
    unsubscribe();
    for (const run of waiting.values()) env.cancelCatchUp?.(run);
    waiting.clear();
  };
}

/** startSyncedStores for as long as the app is open, following the household and its modules. */
export function useStartSyncedStores(groupId: string | null | undefined, unsentOnly = false): void {
  const { enabled } = useModules();
  useEffect(() => {
    if (!groupId) return;
    return startSyncedStores(groupId, enabled, { unsentOnly });
  }, [groupId, enabled, unsentOnly]);
}
