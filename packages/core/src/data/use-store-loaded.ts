'use client';

import { use$ } from '@legendapp/state/react';
import { syncState, type Observable } from '@legendapp/state';
import { readableRows } from './use-rows';
import { hasSavedCopy, storeRequiredFields, type GroupRecord, type SyncedRow } from './create-group-store';
import { noteOpening } from './opening-copies';
import { reachable$ } from './reach';

/**
 * Replaces the ~14 duplicated `cacheLoading || (!storeLoaded && items.length === 0)`
 * guards with one hook. Accepts every Legend store a page reads from — a page is
 * "loaded" only once all of them have resolved their initial sync.
 *
 * With the server out of reach that sync never resolves, so there a store
 * counts once its saved copy is open, empty or not. A store this device never
 * got an answer for still doesn't: the page then says so (SkeletonPage) and
 * never claims "nothing here yet".
 */
export function useStoreLoaded(...stores: Observable[]): boolean {
  return use$(() => stores.every(storeSettled));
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

/** One store's answer for useStoreLoaded. Tracked: call it in a Legend selector, or bare to read it once. */
export function storeSettled(store: Observable): boolean {
  // Opens the store before its load state is tracked. A store opens at its first read, and a saved copy that is
  // read at once then changes that state: the page that tracks it and reads its rows next updated itself while
  // it was drawing (HOUP-1176).
  store.peek();
  const state = syncState(store);
  if (state.isLoaded.get() || drawnFromCopy.has(store)) return true;
  noteOpening(store);
  if (reachable$.get()) return false;
  const saved = !!state.isPersistLoaded.get() && hasSavedCopy(store as unknown as Observable<GroupRecord<SyncedRow>>);
  if (saved) drawnFromCopy.add(store);
  return saved;
}

/**
 * Stores a page has drawn from their saved copy. They stay settled when the
 * connection returns: the pull then updates the page in place. Going back to
 * a loading shape would close whatever the person had open on it.
 */
const drawnFromCopy = new WeakSet<Observable>();

/**
 * Whether the server has answered for these stores since the app started. A
 * page about one record asks this before it says the record was not found: a
 * saved list can lack a record that was added elsewhere since. Until then the
 * page waits, or says it is not saved here (LoadingPage).
 */
export function useStoreAnswered(...stores: Observable[]): boolean {
  return use$(() => stores.every(storeAnswered));
}

function storeAnswered(store: Observable): boolean {
  if (syncState(store).isLoaded.get()) return true;
  noteOpening(store);
  return false;
}

/** Whether one store can draw its rows (see useStoreDrawable). Reads tracked, so `when()` can wait on it. */
export function storeDrawable(store: Observable): boolean {
  if (storeSettled(store)) return true;
  const state = syncState(store);
  if (!state.isPersistLoaded.get()) return false;
  // Read once: the saved copy loads in one go, and a later server pull flips isLoaded.
  // Same rule as useRows, so a row it would drop never counts as one to draw.
  const required = storeRequiredFields(store as unknown as Observable<GroupRecord<SyncedRow>>);
  return readableRows(store.peek() as Record<string, SyncedRow | undefined> | null, required).length > 0;
}
