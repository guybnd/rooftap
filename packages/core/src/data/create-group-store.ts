'use client';

// ── FLUX-150 / HOUP-73: shared Legend-State factory for group-scoped Supabase tables ──
//
// All seven FLUX-149 integration gotchas are baked in here so section stores
// never re-discover them:
//
//  1. persist.plugin passed explicitly — configureSyncedSupabase's global plugin
//     is NOT inherited by per-store persist, so it must be threaded through.
//  2. retry.maxDelay in MILLISECONDS — the default is 30_000; writing `30` caps
//     at 30ms and causes a ~33 req/s offline request storm.
//  3. onError ignores offline failures — a push that fails while offline is
//     expected (retrySync will replay it); only warn when genuinely online.
//  4. One Observable per groupId, memoised in a module-level Map — creating a
//     new observable on every render loses the IndexedDB-seeded state.
//
// Write-path gotchas (INSERT vs UPDATE classification, 409 on swipe) live in
// useStoreHelpers() below.
//
// REACTIVITY NOTE: read rows with useRows (data/use-rows.ts):
//   const rows = useRows(store$, (r) => r.status === 'needed')
// NOT:  const rows = use$(store$)
// NOR:  const rows = use$(() => Object.values(store$.get() ?? {}).filter(...))
// The reference form returns a stable Proxy, so downstream useMemo/effects
// never see child-level changes. The hand-written selector builds a new array
// every render (effects that depend on it loop) and lets unreadable rows
// through. useRows fixes both.
//
// HOUP-73: all platform coupling (IndexedDB/expo-sqlite persistence, online/
// visibility detection, the Supabase client) goes through getStoreEnvironment()
// instead of a browser/RN global — see store-environment.ts.

import { observable, syncState, when, type Observable } from '@legendapp/state';
import { onChangeRemote } from '@legendapp/state/sync';
import { syncedSupabase, configureSyncedSupabase } from '@legendapp/state/sync-plugins/supabase';
import { useCallback, useEffect, useMemo } from 'react';
import { getStoreEnvironment, envRandomUUID, type StoreEnvironment } from './store-environment';
import { readAllRows } from './read-all-rows';
import { createRowWriter, WRONG_PERSON } from './row-writes';
import { keepNewerRows, rowVersions, sameVersion, underWaiting } from './newer-rows';
import { reachedAgain, isReachable } from './reach';
import { reportWriteFailure } from './write-failures';
import { cachePerson, cacheScope, onCachePersonChange, sessionIsFor } from './cache-person';

export { isDerivedId, MAX_SERVER_ERROR_ATTEMPTS, writeErrorAction, type WriteErrorAction } from './row-writes';

// Minimum shape every synced row must have.
export interface SyncedRow {
  id: string;
  group_id: string;
  deleted: boolean;
}

export type GroupRecord<T> = Record<string, T>;

/**
 * A table's `store$(groupId)` accessor. `collection` names the Supabase table,
 * which store-modules.ts maps to the modules whose data it holds.
 */
export type GroupStore<T> = ((groupId: string | undefined | null) => Observable<GroupRecord<T>>) & {
  readonly collection: string;
  /** The name of the store's local copy, for StoreEnvironment.getPersistConfig. */
  readonly storageName: string;
  /**
   * Reads the whole list and saves it on this device without starting the
   * store: no live connection, and no rows held in memory. The store, when a
   * page opens it, starts from that copy. `wanted` is asked again before each
   * write. False when nothing was saved: the store runs already (it saves its
   * own copy), it has unsent changes, or the platform can't. Throws when the
   * read fails.
   */
  saveCopy(groupId: string, wanted: () => boolean): Promise<boolean>;
};

let configured = false;

/**
 * Configure the Supabase-plugin defaults exactly once. Safe (and cheap) to
 * call from any store factory before first use.
 */
export function ensureLegendConfigured(): void {
  if (configured) return;
  configured = true;

  configureSyncedSupabase({
    // Local optimistic primary key so an offline create is stable before it ever
    // reaches Supabase (reconciled by id on sync — no temp-id swap needed).
    generateId: () => envRandomUUID(),
    // Incremental sync: pull only rows changed since our last sync, and learn
    // about deletions via the `deleted` tombstone (schema added in FLUX-148).
    changesSince: 'last-sync',
    fieldCreatedAt: 'created_at',
    fieldUpdatedAt: 'updated_at',
    fieldDeleted: 'deleted',
  });
}

// FLUX-1545: (collection, groupId) for each memoised store observable, so
// useReconnectSync can mount a table/group-scoped realtime watchdog and
// fallback-sync scheduler without changing its call signature at every
// consumer (11 stores across the app already call `useReconnectSync(store$)`).
const storeMeta = new WeakMap<
  Observable<GroupRecord<SyncedRow>>,
  { collection: string; groupId: string; scope: string; requiredFields: readonly string[]; privateRows: boolean; mine: () => Promise<boolean>; onSaved: Set<() => void> }
>();

/** Whether this store's person is the one signed in now. Another's answers must not touch it. */
async function isMine(store$: unknown): Promise<boolean> {
  return (await storeMeta.get(store$ as Observable<GroupRecord<SyncedRow>>)?.mine()) ?? true;
}

/**
 * The fields a store's rows must carry to be read (see `requiredFields` on
 * createGroupStore). useRows skips a row that lacks one.
 */
export function storeRequiredFields(store$: Observable<GroupRecord<SyncedRow>>): readonly string[] {
  return storeMeta.get(store$)?.requiredFields ?? [];
}

// What the server last answered for a table on this device: when, and whether
// the list was empty. Legend's own `lastSync` can't tell: it comes from the
// newest row, so a list that is simply empty never gets one and looked the
// same as a list never read. A list with rows goes by `lastSync` alone, which
// is written after its rows: this mark is on the device before they are, so
// an app closed in between would claim an empty list.
const SAVED_COPY_PREFIX = 'legend:saved:';

/** When the server last answered for this list on this device (epoch ms), 0 for never. */
export function savedCopyAt(collection: string, groupId: string): number {
  try {
    return Number.parseInt(getStoreEnvironment().keyValue.getItem(`${SAVED_COPY_PREFIX}${collection}:${cacheScope(groupId)}`) ?? '', 10) || 0;
  } catch {
    return 0;
  }
}

/** False for the empty stand-in a page gets before its household is known: it has no saved copy to open. */
export function isHouseholdStore(store: Observable): boolean {
  return storeMeta.has(store as Observable<GroupRecord<SyncedRow>>);
}

/** Whether this device holds what the server last said for this store, an empty list included. */
export function hasSavedCopy(store$: Observable<GroupRecord<SyncedRow>>): boolean {
  const meta = storeMeta.get(store$);
  if (!meta) return false;
  if (syncState(store$ as Observable).lastSync.peek()) return true;
  try {
    return getStoreEnvironment().keyValue.getItem(`${SAVED_COPY_PREFIX}${meta.collection}:${meta.scope}`)?.endsWith(':empty') ?? false;
  } catch {
    return false;
  }
}

/** `scope`: the person's own copy (cacheScope), so one person's saved list never counts as another's. */
function markSavedCopy(collection: string, scope: string, rows: GroupRecord<SyncedRow> | null | undefined): void {
  const empty = !Object.values(rows ?? {}).some((r) => r && !r.deleted);
  try {
    getStoreEnvironment().keyValue.setItem(`${SAVED_COPY_PREFIX}${collection}:${scope}`, `${Date.now()}:${empty ? 'empty' : 'rows'}`);
  } catch {
    // Storage off: nothing is saved here either.
  }
}

// Fast delta cadence: caps worst-case staleness while the realtime channel is
// down. Delta-only (changesSince: 'last-sync'), so each pull is small — but by
// construction it cannot backfill a row that already sits below the advanced
// `lastSync` watermark.
export const FALLBACK_SYNC_INTERVAL_MS = 20_000;
// Safety-net cadence while the realtime channel reports SUBSCRIBED: realtime
// already delivers every change, so this only catches a silently dropped event.
// Polling every store every 20s regardless of channel health was the likely
// main source of hosted Supabase log ingestion: about 20 mounted stores times two
// requests (delta pull + delete reconcile) per tick is ~7,000 requests an hour
// for each visible tab or open phone.
export const HEALTHY_SYNC_INTERVAL_MS = 5 * 60_000;
// Slow reset cadence (absorbs FLUX-266): the only thing that repairs a
// permanent hole left by a dropped realtime event advancing `lastSync` past a
// missed row. Group tables are small, so a daily full re-pull is trivial.
const RESET_SYNC_THROTTLE_MS = 24 * 60 * 60 * 1000;
// Kept per person (cacheScope). The name changed with that (HOUP-1084), so each
// device pulls everything once more and drops rows another person left there.
const RESET_SYNC_STORAGE_PREFIX = 'legend:fullPull:';

function dueForResetSync(collection: string, groupId: string): boolean {
  try {
    const raw = getStoreEnvironment().keyValue.getItem(`${RESET_SYNC_STORAGE_PREFIX}${collection}:${cacheScope(groupId)}`);
    const last = raw ? Number(raw) : 0;
    return !Number.isFinite(last) || Date.now() - last >= RESET_SYNC_THROTTLE_MS;
  } catch {
    return true;
  }
}

/**
 * Runs `run` once the store has loaded and no pull is in flight. Legend applies
 * only the latest pull to finish (sync.js: a get that resolves after a later
 * one is dropped), so the daily full re-pull started next to the opening delta
 * pull lost to it every time: the delta answers first, the full pull's rows
 * (tombstones included) are thrown away, and a row deleted while this device
 * wasn't listening stayed on screen for days (rent counted twice in Costs).
 */
export function whenPullsSettled(state$: Observable<{ isLoaded?: boolean; isGetting?: boolean }>, run: () => void): void {
  void when(() => !!state$.isLoaded.get() && !state$.isGetting.get(), run);
}

// Pulls asked for closer together than this share one pull (see createCatchUp).
export const CATCH_UP_MIN_GAP_MS = 1_000;

/**
 * One store's catch-up pull, coalesced. Coming back to the app fires several
 * triggers at once (the app turning active, the network waking, each realtime
 * channel dropping and rejoining), and each used to start its own pull and
 * delete check. Here a request that lands while a pull is still running (or
 * within CATCH_UP_MIN_GAP_MS of the last one) waits for it, and all such
 * requests share one trailing pull, so nothing that changed meanwhile is
 * missed.
 */
export function createCatchUp(
  state$: Observable<{ isLoaded?: boolean; isGetting?: boolean }>,
  pull: () => void,
  minGapMs: number = CATCH_UP_MIN_GAP_MS,
): () => void {
  let lastPullAt = -Infinity;
  let queued = false;
  const run = () => {
    lastPullAt = Date.now();
    pull();
  };
  return () => {
    if (queued) return;
    const busy = !!state$.isGetting.peek() || Date.now() - lastPullAt < minGapMs;
    if (!busy) {
      run();
      return;
    }
    queued = true;
    // Legend's sync() is async, so isGetting may not be set yet right after
    // a pull starts: wait out the gap first, then for every pull in flight.
    setTimeout(
      () =>
        whenPullsSettled(state$, () => {
          queued = false;
          run();
        }),
      Math.max(0, minGapMs - (Date.now() - lastPullAt)),
    );
  };
}

function markResetSyncDone(collection: string, groupId: string): void {
  try {
    getStoreEnvironment().keyValue.setItem(`${RESET_SYNC_STORAGE_PREFIX}${collection}:${cacheScope(groupId)}`, String(Date.now()));
  } catch { /* noop — worst case the reset cadence just fires again next visit */ }
}

/** The rows with a change the server has not answered yet. That change finds out by itself what became of its row. */
export const waitingRows = (store$: unknown): Set<string> =>
  new Set(Object.keys(syncState(store$ as Observable).getPendingChanges?.() ?? {}).map((name) => name.split('/')[0]));

/**
 * Once the server has answered every change made here so far (at once when none
 * waits), so that what is read from it next holds them. Offline that is later;
 * it goes on waiting when the screen that asked is gone.
 */
export function whenSaved(store$: unknown): Promise<void> {
  const onSaved = storeMeta.get(store$ as Observable<GroupRecord<SyncedRow>>)?.onSaved;
  return new Promise((resolve) => {
    // Legend puts a change on the waiting list a few microtasks after it is made.
    setTimeout(() => {
      if (!onSaved || !waitingRows(store$).size) resolve();
      else onSaved.add(resolve);
    }, 0);
  });
}

// HOUP-243: reconcile soft-deletes independent of the `lastSync` watermark.
// The Supabase plugin's realtime subscribe handler advances `lastSync` to the
// `updated_at` of ANY delivered row on this collection (legend-state's
// syncedCrud `subscribe` wrapper calls `computeLastSync` over every incoming
// row and sets it unconditionally — sync-plugins/crud.js). So a delete event
// missed while the channel briefly drops (reconnect, backgrounded tab) can be
// stranded forever: once a LATER event for any other row is delivered, the
// fallback delta pull's `.gt(updated_at, lastSync)` permanently skips the
// missed tombstone — only the 24h `resetLastSync` full re-pull used to catch
// it. This asks the server directly "which of the rows I hold are deleted?"
// (no watermark involved) and removes them locally.
//
// It asks only about the ids this device holds, in batches of
// RECONCILE_ID_BATCH, never for every tombstone the group ever made: deletes
// are soft, so that list only grows (every checked-off grocery, every done
// task), and each store sent all of it on every catch-up and fallback tick.
// Only a held row can be removed, so the result is the same set the old
// group-wide query gave after its local filter. It does not rely on
// `updated_at` or any watermark, so the stranding above cannot come back.
// A store with no rows sends no request. Batches go one after another, so a
// resume never fires them all at once. A batch that fails removes nothing
// from its own ids; ids other batches proved deleted are still removed.
//
// HOUP-267: the removal below runs inside onChangeRemote() so it doesn't
// echo back to the server. This store runs in soft-delete mode
// (fieldDeleted: 'deleted'), so the Supabase plugin's `deleteFn` is
// `undefined` (sync-plugins/supabase.js: `deleteFn = !fieldDeleted && …`),
// and a plain `.delete()` on the local key gets routed through the crud
// plugin's `set` → deletes handler's `fieldDeleted && updateFn` branch
// (sync-plugins/crud.js:614-654), pushing a redundant `{ id, deleted: true }`
// UPDATE for a row that is already `deleted: true` server-side. `onChangeRemote`
// (from '@legendapp/state/sync') tags the mutation `isFromSync`, which the
// crud plugin reads to skip the outbound push (`saveRemote = !inRemoteChange
// && …` in sync.js) while still updating local persistence — the same seam
// the plugin itself uses to apply an incoming tombstone without re-pushing it.
export async function reconcileDeletedRows<T extends SyncedRow>(
  env: Pick<StoreEnvironment, 'supabase'>,
  collection: string,
  groupId: string,
  store$: Observable<GroupRecord<T>>,
): Promise<void> {
  try {
    // Every synced table keys rows by a uuid, so a key of any other shape
    // matches no server row, and naming it would make Postgres refuse its
    // whole batch.
    const held = Object.keys(store$.peek() ?? {}).filter((id) => UUID_SHAPE.test(id));
    const then = rowVersions(store$.peek());
    if (!held.length || !(await isMine(store$))) return;
    // One batch at a time, like reconcileHiddenRows: every store runs this on
    // each catch-up, so parallel batches made a burst of requests on resume.
    const deleted: string[] = [];
    for (const batch of idBatches(held)) {
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any, no-await-in-loop
        const res = await (env.supabase.from(collection) as any)
          .select('id')
          .eq('group_id', groupId)
          .eq('deleted', true)
          .in('id', batch);
        if (res?.error || !Array.isArray(res?.data)) continue;
        for (const row of res.data as { id: string }[]) deleted.push(row.id);
      } catch {
        // This batch proves nothing: its ids stay for the next pass.
      }
    }
    const current = store$.peek() ?? {};
    // A change waiting for one of them may be the Undo of that delete, and the
    // answer to it says whether the row is still deleted.
    const waiting = waitingRows(store$);
    // One that changed since it was asked about may have been brought back.
    const staleIds = deleted.filter((id) => sameVersion(id, then, current) && !waiting.has(id));
    if (!staleIds.length || !(await isMine(store$))) return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const at = (id: string): any => (store$ as unknown as Record<string, Observable<T>>)[id];
    onChangeRemote(() => {
      for (const id of staleIds) {
        at(id).delete();
      }
    });
  } catch {
    // Best-effort — the 24h resetLastSync pull remains the backstop.
  }
}

/**
 * How many ids one reconcile request names in its `id=in.(...)` filter. The
 * ids travel in the URL, and 100 uuids stay well inside the request-line
 * limit of the API gateway in front of PostgREST.
 */
export const RECONCILE_ID_BATCH = 100;

const UUID_SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function idBatches(ids: readonly string[]): string[][] {
  const batches: string[][] = [];
  for (let i = 0; i < ids.length; i += RECONCILE_ID_BATCH) batches.push(ids.slice(i, i + RECONCILE_ID_BATCH));
  return batches;
}

// Private rows: when someone makes a row "Just me" (or private), row-level
// security hides it from everyone else at once. Their devices never hear about
// it: realtime and the delta pull only send rows the person can still read, so
// the shared copy they already hold stays on screen until the 24h full re-pull.
// This finds such rows and drops them locally. It first compares how many live
// rows the server lets this person see with how many server-known rows the
// device holds (one cheap count). Only when the device holds more does it ask
// which of its ids the server still returns, in small batches, and removes the
// rest. Rows created on this device and not pushed yet (no created_at) are
// never touched.
/** The hidden-row check asks in batches of the same size as the delete check. */
export const HIDDEN_ROW_ID_BATCH = RECONCILE_ID_BATCH;

export async function reconcileHiddenRows<T extends SyncedRow>(
  env: Pick<StoreEnvironment, 'supabase'>,
  collection: string,
  groupId: string,
  store$: Observable<GroupRecord<T>>,
): Promise<void> {
  try {
    const current = store$.peek() ?? {};
    const known = Object.values(current)
      .filter((row): row is T => !!row && typeof row === 'object' && !!(row as T).id && !(row as T).deleted)
      .filter((row) => (row as unknown as { created_at?: string | null }).created_at != null)
      .map((row) => row.id);
    const then = rowVersions(current);
    if (!known.length || !(await isMine(store$))) return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const counted = await (env.supabase.from(collection) as any)
      .select('id', { count: 'exact', head: true })
      .eq('group_id', groupId)
      .eq('deleted', false);
    if (counted?.error || typeof counted?.count !== 'number' || counted.count >= known.length) return;

    const hidden: string[] = [];
    for (const batch of idBatches(known)) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const res = await (env.supabase.from(collection) as any).select('id').eq('group_id', groupId).in('id', batch);
      // A failed batch proves nothing, so stop without removing anything.
      if (res?.error || !Array.isArray(res?.data)) return;
      const seen = new Set((res.data as { id: string }[]).map((row) => row.id));
      const waiting = waitingRows(store$);
      for (const id of batch) if (!seen.has(id) && !waiting.has(id) && sameVersion(id, then, store$.peek())) hidden.push(id);
    }
    if (!hidden.length || !(await isMine(store$))) return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const at = (id: string): any => (store$ as unknown as Record<string, Observable<T>>)[id];
    onChangeRemote(() => {
      for (const id of hidden) at(id).delete();
    });
  } catch {
    // Best-effort, like reconcileDeletedRows: the 24h full re-pull is the backstop.
  }
}

/** Whether a list's copy on this device holds changes the server never got. Reads the saved copy, without starting the store. */
export function pendingOnDevice(storageName: string, scope: string): boolean {
  const config = getStoreEnvironment().getPersistConfig(storageName, scope) as {
    name?: string;
    plugin?: { getMetadata?: (table: string, config: unknown) => { pending?: Record<string, unknown> } | null | undefined };
  };
  if (!config.name) return false;
  const pending = config.plugin?.getMetadata?.(config.name, config)?.pending;
  return !!pending && Object.keys(pending).length > 0;
}

/** Writes a store's waiting changes to its local copy, as Legend does after each write. */
function savePending(config: unknown, pending: Record<string, unknown>): void {
  const { name, plugin } = config as {
    name?: string;
    plugin?: { getMetadata: (table: string, config: unknown) => object | undefined; setMetadata: (table: string, metadata: object, config: unknown) => unknown };
  };
  if (name && plugin) void plugin.setMetadata(name, { ...plugin.getMetadata(name, config), pending }, config);
}

/**
 * Returns a `store$(groupId)` function backed by a memoised synced observable.
 * Call once at module level per table:
 *
 *   export const groceryItems$ = createGroupStore<GroceryItem>({
 *     collection: 'grocery_items',
 *     storageName: 'grocery_items',
 *   });
 */
export function createGroupStore<T extends SyncedRow>(config: {
  collection: string;
  /** Must match one of the platform env's declared persistence table names. */
  storageName: string;
  logTag?: string;
  /**
   * HOUP-333: optional per-row normaliser applied to every row that arrives from
   * Supabase — the initial list, each realtime event, and the row echoed back by
   * a create/update — before it enters the store (Legend `transform.load`, which
   * syncedCrud runs per row and skips for tombstoned rows). Use it to backfill a
   * field consumers iterate unguarded (recipes.cuisines) so one malformed row can
   * never crash a whole section. Rows already sitting in the persisted local
   * cache are NOT passed through it — render sites keep their own guard.
   */
  normalizeRow?: (row: T) => T;
  /**
   * Fields a row must hold before a screen sees it. A local cache can keep a
   * row that synced before its name, or a partial row from an old build, and
   * one such row crashed whole screens (#386, #483, #547). useRows skips rows
   * where any of these is null or missing. `id` is always checked.
   */
  requiredFields?: readonly (keyof T & string)[];
  /**
   * The table has a `private` flag that row-level security enforces, so a row
   * can vanish from this person's view without any event (reconcileHiddenRows).
   */
  privateRows?: boolean;
}): GroupStore<T> {
  const { collection, storageName, normalizeRow } = config;
  const requiredFields: readonly string[] = config.requiredFields ?? [];
  const logTag = config.logTag ?? `[legend ${collection}]`;

  // One store per household and person (cacheScope).
  const stores = new Map<string, Observable<GroupRecord<T>>>();
  // Someone else signed in on this device: they start from their own copy, and
  // the old stores stop listening and sending under the new session.
  let turn = 0;
  const clients = new Set<StoreEnvironment['supabase']>();
  onCachePersonChange(() => {
    turn += 1;
    stores.clear();
    for (const client of clients) dropStoreChannels(client);
    clients.clear();
  });
  const empty$ = observable<GroupRecord<T>>({});

  /** Every row of the household's list, or only what changed after `since`. `asking` runs right before the question goes out. */
  async function readRows(env: StoreEnvironment, groupId: string, mine: () => Promise<boolean>, since?: number, asking?: () => void) {
    if (!(await mine())) throw new Error(WRONG_PERSON);
    asking?.();
    const read = await readAllRows<T>(
      () => {
        const rows = env.supabase.from(collection).select().eq('group_id', groupId);
        return since ? rows.gt('updated_at', new Date(since).toISOString()) : rows.eq('deleted', false);
      },
      { by: 'updated_at' },
    );
    if (!(await mine())) throw new Error(WRONG_PERSON);
    return read;
  }

  async function saveCopy(groupId: string, wanted: () => boolean): Promise<boolean> {
    const env = getStoreEnvironment();
    const scope = cacheScope(groupId);
    const who = cachePerson();
    const madeIn = turn;
    const free = () => madeIn === turn && !stores.has(scope) && wanted();
    if (!env.saveCopy || !free() || pendingOnDevice(storageName, scope)) return false;
    const { data, error } = await readRows(env, groupId, async () => madeIn === turn && (await sessionIsFor(env.supabase, who)));
    if (error) throw Object.assign(new Error(error.message), error);
    // As the store would have saved them: by id, and marked with the newest change it holds.
    const rows: GroupRecord<T> = Object.fromEntries((data ?? []).map((row) => [row.id, normalizeRow ? normalizeRow(row) : row]));
    const lastSync = (data ?? []).reduce((newest, row) => Math.max(newest, Date.parse((row as { updated_at?: string }).updated_at ?? '') || 0), 0);
    if (!(await env.saveCopy(storageName, scope, rows, lastSync, free))) return false;
    // Only now that the rows are on the device.
    markSavedCopy(collection, scope, rows as unknown as GroupRecord<SyncedRow>);
    markResetSyncDone(collection, groupId);
    return true;
  }

  function store$(groupId: string | undefined | null): Observable<GroupRecord<T>> {
    if (!groupId) return empty$;
    ensureLegendConfigured();
    const env = getStoreEnvironment();

    const scope = cacheScope(groupId);
    let store = stores.get(scope);
    if (!store) {
      const madeIn = turn;
      let owner = cachePerson();
      /** False once someone else took over, or while someone else or nobody is signed in. */
      const mine = async () => madeIn === turn && (await sessionIsFor(env.supabase, (owner ??= cachePerson())));
      const onSaved = new Set<() => void>();
      clients.add(env.supabase);
      const persistConfig = env.getPersistConfig(storageName, scope);
      const pending = () => syncState(store as unknown as Observable).getPendingChanges();
      const writer = createRowWriter({
        store: () => store,
        table: () => env.supabase.from(collection),
        pending,
        savePending: () => savePending(persistConfig, pending() ?? {}),
        mine,
        active: () => madeIn === turn,
        isOnline: () => env.isOnline(),
        normalizeRow: normalizeRow as ((row: Record<string, unknown>) => Record<string, unknown>) | undefined,
        onRefused: (id, error) => {
          console.warn(logTag, error);
          reportWriteFailure(collection, id, error);
        },
      });

      store = observable(
        syncedSupabase({
          supabase: watched(env.supabase, () => when(syncState(store as unknown as Observable).isLoaded), pending, writer.cameIn),
          collection,
          // Paged (readAllRows), oldest change first: the API answers with at
          // most 1000 rows, and one plain read lost the rest without a word.
          // A row that changes while the pages load only moves to a later
          // page, so none is skipped.
          //
          // A full pull (first load, or the daily resetLastSync re-pull) skips
          // tombstones. Legend applies a full pull in 'set' mode, which writes
          // a deleted row in as a bare Symbol(delete) value instead of removing
          // it, so every deleted row showed up as a blank, untitled row until
          // the app reloaded from its cache. A delta pull (lastSync set) still
          // asks for them: it runs in 'assign' mode, where a tombstone removes
          // the local row.
          //
          // Async, which the plugin allows (it awaits what comes back): another
          // person's rows must not land in this copy, so the session is checked
          // before the pull and again when its answer is here.
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          filter: (async (_select: any, params?: { lastSync?: number }) => {
            let then = rowVersions(undefined);
            const answer = await untilReached(
              () => readRows(env, groupId, mine, params?.lastSync, () => (then = rowVersions(store!.peek()))),
              () => madeIn === turn,
              collection,
            );
            answer.data?.forEach((row) => writer.cameIn(row as unknown as Record<string, unknown>));
            // Nothing may wait between this and Legend taking the rows.
            return answer.data ? { ...answer, data: keepNewerRows(answer.data, { then, rows: store!.peek(), pending: pending(), full: !params?.lastSync }) } : answer;
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
          }) as any,
          // No hard deletes — the `deleted` tombstone (configured globally in
          // ensureLegendConfigured) is how we signal a removal to Supabase.
          actions: ['read', 'create', 'update'],
          realtime: { filter: `group_id=eq.${groupId}` },
          // HOUP-333: per-row normaliser (see `normalizeRow` on the config type).
          // Only when the store has one: it makes every load async, and a page then draws once more.
          ...(normalizeRow ? { transform: { load: (row: T) => normalizeRow(row) } } : {}),
          // A new row is only ever added and an edit only goes onto the row it was made on: see row-writes.ts.
          create: writer.push as never,
          update: writer.push as never,
          onAfterSet: () => {
            writer.clearPending();
            if (!onSaved.size || waitingRows(store).size) return;
            const told = [...onSaved];
            onSaved.clear();
            told.forEach((tell) => tell());
          },
          // Gotcha 1: plugin must be passed explicitly — it is NOT inherited.
          // HOUP-70: also where the group-scoping fix lives — the env's
          // getPersistConfig keys the local cache by groupId, not just
          // storageName, so two groups' stores can't share one local table.
          persist: { ...persistConfig, transform: { load: withListsMended } },
          // Gotcha 2: delay + maxDelay are MILLISECONDS (not seconds).
          // 1s → 2s → 4s … capped at 30s: at most ~2 retries/min while offline.
          retry: { infinite: true, backoff: 'exponential', delay: 1000, maxDelay: 30_000 },
          // Gotcha 3: a push that fails while offline is expected — retrySync
          // persists and replays it. Only log genuine online failures.
          onError: (error: unknown) => {
            if (!env.isOnline() || madeIn !== turn || (error as Error | undefined)?.message === WRONG_PERSON) return;
            console.warn(logTag, error);
          },
        }),
      ) as unknown as Observable<GroupRecord<T>>;
      stores.set(scope, store);
      storeMeta.set(store as unknown as Observable<GroupRecord<SyncedRow>>, { collection, groupId, scope, requiredFields, privateRows: !!config.privateRows, mine, onSaved });
      const made$ = store;
      const state$ = syncState(made$ as unknown as Observable);
      void when(state$.isLoaded, () => markSavedCopy(collection, scope, made$.peek() as GroupRecord<SyncedRow>));
    }
    return store;
  }
  return Object.assign(store$, { collection, storageName, saveCopy });
}

/** Every column of a synced table that holds a list: the array columns (list-columns.test.ts), then the lists kept as jsonb. */
export const LIST_COLUMNS = [
  'tags', 'hidden_from', 'shared_with', 'assignees', 'reminder_days', 'covered_user_ids', 'cuisines', 'rotation',
  'quotes', 'done_log', 'price_changes', 'steps', 'timers', 'sources',
];

/**
 * A copy saved on the device before the Legend patch (patches/, layOver) can
 * hold an emptied list as {}, and every screen that reads the list crashed on
 * it, also after a restart. It is a list again before anything draws.
 */
function withListsMended<R>(saved: R): R {
  for (const row of Object.values((saved ?? {}) as Record<string, Record<string, unknown> | null>)) {
    if (!row || typeof row !== 'object') continue;
    for (const column of LIST_COLUMNS) {
      const list = row[column];
      if (list && typeof list === 'object' && !Array.isArray(list)) row[column] = Object.values(list);
    }
  }
  return saved;
}

/**
 * The client as Legend uses it. Its realtime rows pass `underWaiting`, and they
 * come in one by one, from the moment the store has loaded: Legend keeps
 * earlier ones back and takes them all at once, and a change and a delete of
 * one row in one go end its queue with an error. Nothing syncs after that.
 */
function watched(client: StoreEnvironment['supabase'], loaded: () => Promise<unknown>, pending: () => Parameters<typeof underWaiting>[1], cameIn: (row: Record<string, unknown>) => void): StoreEnvironment['supabase'] {
  type Payload = { new?: Record<string, unknown> };
  let last: Promise<unknown> = Promise.resolve();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const channel = (topic: string): any => ({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    on: (event: any, filter: any, tell: (payload: any) => void) =>
      client.channel(topic).on(event, filter, (payload: Payload) => {
        last = last
          .then(loaded)
          .then(() => {
            if (!payload.new?.id) return tell(payload);
            cameIn(payload.new);
            tell({ ...payload, new: underWaiting(payload.new, pending()) });
          })
          .catch((error: unknown) => console.warn('[sync] a realtime row was not taken', error));
      }),
  });
  return { from: (table: string) => client.from(table), channel } as unknown as StoreEnvironment['supabase'];
}

/** After the server is back, a sign-in that ran out offline may take this long to renew (auth-js waits 60 s after a failed try). */
const SESSION_BACK_MS = 75_000;

/**
 * A pull that could not reach the server asks again the moment the server is
 * back. Left to Legend, the next try waits out its own pause, up to 30 s after
 * the connection returned. The pauses here (1 s, 2 s, 4 s … 30 s) are the same;
 * they only end early. With the server in reach an error goes back to Legend.
 *
 * A sign-in that ran out while offline can't be renewed there, so `ask` throws
 * as if nobody were signed in. That counts as out of reach too, and for
 * SESSION_BACK_MS after the server is back. `current`: false once another
 * person took over, which ends it.
 *
 * Every waiting pull is woken by the same return, so they go through the app's one catch-up queue
 * (`collection` gives the place in it: the page on screen first). All at once, their answers would
 * be read and drawn in one go, and the phone answers no tap until that is done.
 */
export async function untilReached<A extends { error?: unknown }>(ask: () => Promise<A>, current: () => boolean, collection?: string): Promise<A> {
  let lastOut = -Infinity;
  for (let pause = 1000; ; pause = Math.min(pause * 2, 30_000)) {
    let answer: A | null = null;
    let thrown: unknown = null;
    try {
      answer = await ask();
      if (!answer.error) return answer;
    } catch (error) {
      thrown = error;
    }
    const out = !isReachable();
    const renewing = !answer && !out && Date.now() - lastOut < SESSION_BACK_MS;
    if (!current() || !(out || renewing)) {
      if (answer) return answer;
      throw thrown;
    }
    await reachedAgain(out ? pause : Math.min(pause, 5000));
    if (out) lastOut = Date.now();
    // Also when the pause ran out with no news: only an answer shows that a server is back, and stores
    // that started together end their pauses together.
    if (out && collection) await myTurn(collection);
  }
}

/** A pull with no turn yet joins the queue again after this long. */
const TURN_AGAIN_MS = 10_000;

function myTurn(collection: string): Promise<void> {
  const env = getStoreEnvironment();
  const { staggerCatchUp } = env;
  if (!staggerCatchUp) return Promise.resolve();
  return new Promise((resolve) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let leave: (() => void) | undefined;
    const go = () => {
      clearTimeout(timer);
      leave?.();
      resolve();
    };
    // Joining twice is safe: a run that still waits is not added again.
    const join = () => {
      clearTimeout(timer);
      timer = setTimeout(join, TURN_AGAIN_MS);
      staggerCatchUp(go, collection);
    };
    // The queue drops who still waits when the app goes to the back, so join again on the return.
    leave = env.subscribeForeground(join, () => {});
    join();
  });
}

/** Closes the channels Legend opened for its stores (topic "LS_..."); they would go on under the next person's session. */
function dropStoreChannels(client: StoreEnvironment['supabase']): void {
  for (const channel of client.getChannels?.() ?? []) {
    if (channel.topic.includes('LS_')) void client.removeChannel(channel);
  }
}

export interface FallbackScheduler {
  /** Foregrounded: run the fallback timer at the cadence the channel health calls for. */
  start(): void;
  /** Backgrounded or unmounted: no timer at all. */
  stop(): void;
  /** Feed the watchdog channel's subscribe status in. */
  onChannelStatus(status: string): void;
}

/**
 * The fallback pull timer for one store, paced by realtime health: every 20s
 * while the watchdog channel is down (or not yet joined), every 5 minutes
 * while it is SUBSCRIBED. A channel failure pulls at once; a channel that
 * rejoins after a failure pulls once more to catch up on what it missed.
 */
export function createFallbackScheduler(
  sync: () => void,
  intervals: { fast: number; healthy: number } = { fast: FALLBACK_SYNC_INTERVAL_MS, healthy: HEALTHY_SYNC_INTERVAL_MS },
): FallbackScheduler {
  let timer: ReturnType<typeof setInterval> | null = null;
  let running = false;
  let healthy = false;
  let everFailed = false;

  const clear = () => {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  };
  const schedule = () => {
    clear();
    if (running) timer = setInterval(sync, healthy ? intervals.healthy : intervals.fast);
  };

  return {
    start() {
      if (running) return;
      running = true;
      schedule();
    },
    stop() {
      running = false;
      clear();
    },
    onChannelStatus(status) {
      if (status === 'SUBSCRIBED') {
        if (healthy) return;
        healthy = true;
        if (everFailed) sync();
        schedule();
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        everFailed = true;
        sync();
        if (!healthy) return;
        healthy = false;
        schedule();
      }
    },
  };
}

/**
 * The watchdog's postgres_changes binding for one table. It joins the same
 * table on the same `group_id` column as Legend's own channel, so the server
 * checks the join the same way and reports the same SUBSCRIBED, CHANNEL_ERROR
 * or TIMED_OUT for it (a table missing from the publication still fails it).
 * Its filter names the nil uuid, which no group has, so the server sends it no
 * rows. It used to filter on the real group, and then every row change in the
 * group reached the device twice (once here, once on Legend's channel), and
 * the server ran its row-level security check for both. The handler ignores
 * rows, so nothing read them.
 */
export const WATCHDOG_GROUP_ID = '00000000-0000-0000-0000-000000000000';

export function watchdogBinding(collection: string) {
  return { event: '*', schema: 'public', table: collection, filter: `group_id=eq.${WATCHDOG_GROUP_ID}` } as const;
}

interface SyncCoordinator {
  refCount: number;
  stop: () => void;
}

// FLUX-1545: one channel-health watchdog + one fallback scheduler per
// `collection:groupId`, ref-counted across every mounted
// `useReconnectSync(store$)` consumer that shares the same store (e.g. the
// home page, the groceries widget, and the always-mounted capture sheet all
// call `useReconnectSync(groceries$(groupId))` for the same group).
//
// Review fix (was a Blocker): an earlier version of this mounted the
// watchdog via `useGroupTableRealtime` on the bare `rt:${table}:${groupId}`
// topic — the SAME topic a feature channel may already hold (e.g. the
// FLUX-107 ping-pong guard on the groceries page). Supabase's
// `RealtimeClient.channel(topic)` returns the SAME object for a shared
// topic, and `removeChannel()` fully tears it down — so any one consumer
// unmounting killed realtime for every other holder of that topic. This
// coordinator instead (a) subscribes on its own `rt:watchdog:...` topic,
// which can never collide with a feature channel, and (b) is ref-counted so
// only the LAST consumer's unmount tears it down — earlier consumers
// unmounting (e.g. hiding the groceries widget) leave it running for the
// survivors.
//
// Review fix (was a Major): this also collapses what used to be one 20s
// `setInterval` per mounted component into one per store — N co-mounted
// consumers of the same store now cost one fallback timer, not N.
const syncCoordinators = new Map<string, SyncCoordinator>();

function acquireSyncCoordinator(
  store$: Observable<GroupRecord<SyncedRow>>,
  collection: string,
  groupId: string,
  privateRows: boolean,
): () => void {
  const key = `${collection}:${cacheScope(groupId)}`;
  let coord = syncCoordinators.get(key);
  if (!coord) {
    const env = getStoreEnvironment();
    // Every pull for this store goes through one coalesced catch-up: the
    // fallback timer, channel failures and rejoins, and coming back to the
    // app or back online. These used to run once per mounted consumer, so
    // returning to the app fired a pull and a delete check for every screen,
    // row and sheet that read the store (often a few hundred requests), all
    // queued behind the token refresh, and pages waited on them.
    const sync = createCatchUp(syncState(store$ as Observable), () => {
      void syncState(store$ as Observable).sync();
      // HOUP-243: watermark-independent delete reconciliation — see
      // reconcileDeletedRows above. Runs on the same cadence as the delta
      // pull and on channel-error recovery, so a missed delete is caught
      // within one fallback tick instead of waiting for the 24h full reset.
      void reconcileDeletedRows(env, collection, groupId, store$);
      if (privateRows) void reconcileHiddenRows(env, collection, groupId, store$);
    });
    const runResetIfDue = () => {
      if (!dueForResetSync(collection, groupId)) return;
      markResetSyncDone(collection, groupId);
      const state$ = syncState(store$ as Observable);
      whenPullsSettled(state$, () => void state$.sync({ resetLastSync: true }));
    };

    const scheduler = createFallbackScheduler(sync);
    // A delete this device missed would otherwise stay on screen until the
    // first fallback tick (5 minutes while realtime is healthy), so check for
    // one as soon as the store is first used in this app session.
    //
    // These start-up checks (and the daily full re-pull) go through the app's
    // one catch-up queue, not straight out: on a cold start every store Home
    // reads starts in the same frame, and their checks all at once queued the
    // first pulls behind them (Android sends 5 requests per host at a time) and
    // landed their replies on the JS thread right as the first page drew. The
    // queue runs them one store at a time, the page on screen first.
    let reconciledOnStart = false;
    const startChecks = () => {
      runResetIfDue();
      if (reconciledOnStart) return;
      reconciledOnStart = true;
      void reconcileDeletedRows(env, collection, groupId, store$);
      if (privateRows) void reconcileHiddenRows(env, collection, groupId, store$);
    };
    const startTimer = () => {
      scheduler.start();
      if (env.staggerCatchUp) env.staggerCatchUp(startChecks, collection);
      else startChecks();
    };
    const stopTimer = () => scheduler.stop();

    // Distinct "watchdog:" topic namespace — never the bare
    // `rt:${collection}:${groupId}` topic a feature channel might hold.
    // `onChange` is a no-op: row delivery stays with Legend's own realtime
    // channel, this one exists solely to observe connection health.
    const channel = env.supabase
      .channel(`rt:watchdog:${collection}:${groupId}`)
      .on('postgres_changes', watchdogBinding(collection), () => {})
      .subscribe((status: string) => scheduler.onChannelStatus(status));

    const unsubscribeForeground = env.subscribeForeground(startTimer, stopTimer);
    // Back online or back in the app: catch up on what realtime missed.
    const unsubscribeReconnect = env.subscribeReconnect(sync, collection);
    if (env.isForeground()) startTimer();

    coord = {
      refCount: 0,
      stop: () => {
        stopTimer();
        env.cancelCatchUp?.(startChecks);
        unsubscribeForeground();
        unsubscribeReconnect();
        void env.supabase.removeChannel(channel);
      },
    };
    syncCoordinators.set(key, coord);
  }

  coord.refCount += 1;
  const activeCoord = coord;
  return () => {
    activeCoord.refCount -= 1;
    if (activeCoord.refCount > 0) return;
    syncCoordinators.delete(key);
    activeCoord.stop();
  };
}

/**
 * Pushes pending offline writes on reconnect, pulls any missed rows when the
 * tab comes back into focus, and — FLUX-1545 — keeps a foregrounded, nominally
 * "online" tab converged even when Legend's realtime channel silently dies
 * (e.g. a flaky supermarket connection) and neither reconnect trigger fires:
 *
 *  - "back online": flushed writes that were queued while offline.
 *  - "returned to foreground": catches realtime events missed while the tab
 *    was backgrounded (the channel only fires when the observable is subscribed).
 *  - **Channel-health watchdog + fallback scheduler**: see
 *    `acquireSyncCoordinator` above — a singleton per (collection, groupId),
 *    ref-counted across every mounted consumer of the same store.
 *
 * All three run once per store, not once per caller: the coordinator owns
 * them, so a screen with many rows that each call this costs nothing extra.
 */
export function useReconnectSync(store$: Observable<GroupRecord<SyncedRow>>) {
  const meta = storeMeta.get(store$);

  // Deliberately inert when this store has no meta, i.e. the `empty$`
  // fallback returned for a not-yet-known groupId.
  useEffect(() => {
    if (!meta) return;
    return acquireSyncCoordinator(store$, meta.collection, meta.groupId, meta.privateRows);
  }, [store$, meta]);
}

/**
 * Pulls a store's latest rows now, for a table the server writes (a Scout
 * run archived through the API) when the screen shouldn't wait on realtime.
 */
export function syncStoreNow(store$: Observable<GroupRecord<SyncedRow>>): void {
  void syncState(store$ as Observable).sync();
}

/**
 * Safe write helpers for a group Legend store.
 *
 * Bakes in the two write-path gotchas from FLUX-149:
 *
 *  5. New rows MUST carry null created_at / updated_at so Legend classifies
 *     the write as INSERT. Legend uses `isCreate = !value[fieldCreatedAt]`; a
 *     real timestamp makes it a PATCH of a non-existent row → silent no-op.
 *     The DB handle_times() trigger fills real timestamps on insert.
 *
 *  6. Update path uses assign() without server timestamps, never set().
 *     set({...row, created_at: null}) overwrites a real timestamp back to null,
 *     re-classifying the next write as INSERT → duplicate POST → 409 conflict.
 */
export function useStoreHelpers<T extends SyncedRow>(
  store$: Observable<GroupRecord<T>>,
  currentUserId: string | null | undefined,
) {
  // Internal helper: keyed access into the observable (Legend uses Proxy at runtime).
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const at = (id: string): any =>
    (store$ as unknown as Record<string, Observable<T>>)[id];

  const writeRow = useCallback(
    (row: T) => {
      const existing = at(row.id).peek();
      // A row is new (INSERT) only when it's absent from the store AND has no
      // real created_at. A Supabase-returned item (real created_at) must always
      // go through the UPDATE path even if the store hasn't hydrated yet —
      // otherwise peek()===undefined misclassifies it as INSERT → 409 conflict.
      const isNew = existing === undefined && !(row as Record<string, unknown>).created_at;
      if (isNew) {
        // Gotcha 5: null timestamps signal INSERT to Legend's CRUD plugin.
        const stamped = { ...row, created_at: null, updated_at: null } as unknown as T;
        if ('created_by' in stamped) {
          (stamped as Record<string, unknown>).created_by =
            (row as Record<string, unknown>).created_by ?? currentUserId ?? null;
        }
        at(row.id).set(stamped);
      } else {
        // Gotcha 6: exclude server timestamps so we never null them out.
        const { created_at: _ct, updated_at: _ut, ...rest } = row as Record<string, unknown>;
        at(row.id).assign(rest as Partial<T>);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [store$, currentUserId],
  );

  // patchRow/softDeleteRow only touch rows the store already holds: assign() on
  // a missing id creates a partial row (just the patch's fields, no `name` etc.)
  // that the server then rejects on its not-null columns, so it never syncs
  // away and sits in the local cache crashing whatever reads it.
  const patchRow = useCallback(
    (id: string, patch: Partial<T>) => {
      if (at(id).peek() === undefined) {
        console.warn('[legend] patchRow skipped: no row', id);
        return;
      }
      at(id).assign(patch);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [store$],
  );

  const softDeleteRow = useCallback(
    (id: string) => {
      // Use assign() — same proven update path as patchRow. A deep nested
      // .deleted.set(true) doesn't reliably dirty-mark the parent record for
      // syncedSupabase's PATCH queue.
      if (at(id).peek() === undefined) return;
      at(id).assign({ deleted: true } as Partial<T>);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [store$],
  );

  // Put a row the server already holds into the local store without pushing
  // it back: for rows written outside the store (e.g. adoptLegacyDocument's
  // insert) that the next patchRow must find whole. Same onChangeRemote seam
  // as reconcileDeletedRows above.
  const seedRow = useCallback(
    (row: T) => {
      onChangeRemote(() => {
        at(row.id).set(row);
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [store$],
  );

  // One object until a helper changes, so a caller can list the helpers in a dependency array.
  return useMemo(() => ({ writeRow, patchRow, softDeleteRow, seedRow }), [writeRow, patchRow, softDeleteRow, seedRow]);
}
