// HOUP-86: apps/mobile's StoreEnvironment — the native half of the platform
// injection seam packages/core's Legend-State factory reads via
// getStoreEnvironment(). Registers itself as a side effect on import; import
// this module once, early, before any store is used (see app/_layout.tsx).
//
// Mirrors apps/web/src/lib/legend/environment.ts member-for-member — see
// that file for the seam's design intent. Only the platform primitives
// differ: expo-sqlite instead of IndexedDB, NetInfo/AppState instead of
// navigator/document, and the already-bound native Supabase client (primed
// via getSupabaseClient() elsewhere — see supabase-client.ts) instead of a
// build-time-configured browser client.

import { SQLiteStorage } from 'expo-sqlite/kv-store';
import { openDatabaseSync } from 'expo-sqlite';
import NetInfo from '@react-native-community/netinfo';
import { AppState, type AppStateStatus } from 'react-native';
import { Crypto } from '@/lib/device/crypto';
import { configureStoreEnvironment, createResumeStagger, resumeRank, setDeviceOnline, type StoreEnvironment } from '@homeup/core';
import { getCurrentSupabaseClient } from '../supabase-client';
import { perfMark } from '../perf-log';
import { DeferredPersistSqlite } from './deferred-persist';

// Pre-rename file name, kept: changing it would strand every install's local cache.
const sqliteStorage = new SQLiteStorage('HomeUp.db');

// The lists' local copy writes off the JS thread, a table at a time (deferred-persist.ts).
let persistPlugin: DeferredPersistSqlite | undefined;
function getSqlitePersist() {
  if (!persistPlugin) {
    persistPlugin = new DeferredPersistSqlite(sqliteStorage);
    // Going to the background writes what is left at once: Android may end the app from there.
    AppState.addEventListener('change', (next) => {
      if (next !== 'active') void persistPlugin?.flush();
    });
  }
  return persistPlugin;
}

// isOnline() must be synchronous (the seam's contract), but NetInfo.fetch()
// is async — cache the last-known state via a standing listener instead.
let cachedIsConnected = true;
NetInfo.addEventListener((state) => {
  cachedIsConnected = state.isConnected ?? false;
  setDeviceOnline(cachedIsConnected);
});

// Back in the app, the stores catch up one by one, after the page has drawn
// (core resume-stagger.ts), not all in the first frames.
const resumeStagger = createResumeStagger();
AppState.addEventListener('change', (state) => {
  if (state !== 'active') resumeStagger.clear();
});

/**
 * One platform subscription shared by many callbacks: every store's sync
 * coordinator listens to NetInfo and AppState, and 20 to 30 stores each with
 * their own listeners ran 60 to 90 callbacks per event through the bridge.
 * The first callback attaches the subscription and the last one detaches it.
 * Each event reaches the callbacks in the order they were added, over a copy,
 * as React Native's own emitter does.
 */
function createFanOut<T>(attach: (emit: (value: T) => void) => () => void) {
  const callbacks = new Set<(value: T) => void>();
  let detach: (() => void) | null = null;
  const emit = (value: T) => {
    for (const callback of [...callbacks]) callback(value);
  };
  return {
    add(callback: (value: T) => void): () => void {
      // A wrapper per add, so the same function added twice is called twice, as two listeners were.
      const entry = (value: T) => callback(value);
      callbacks.add(entry);
      if (!detach) detach = attach(emit);
      return () => {
        if (!callbacks.delete(entry)) return;
        if (callbacks.size === 0 && detach) {
          const stop = detach;
          detach = null;
          stop();
        }
      };
    },
  };
}

// The last connection state the shared NetInfo listener saw (null before its first event).
let lastNetConnected: boolean | null = null;
const netFanOut = createFanOut<boolean>((emit) => {
  const unsubscribe = NetInfo.addEventListener((state) => {
    const connected = !!state.isConnected;
    lastNetConnected = connected;
    emit(connected);
  });
  return () => {
    // Detached, the state goes stale: a later listener starts from NetInfo's first call again.
    lastNetConnected = null;
    unsubscribe();
  };
});
const appStateFanOut = createFanOut<AppStateStatus>((emit) => {
  const sub = AppState.addEventListener('change', emit);
  return () => sub.remove();
});

const tableName = (storageName: string, scope: string) => `${storageName}__${scope}`;

const nativeStoreEnvironment: StoreEnvironment = {
  get supabase() {
    return getCurrentSupabaseClient();
  },
  getPersistConfig(storageName, groupId) {
    // HOUP-70 group-scoping fix, SQLite half: expo-sqlite's persist plugin has
    // no IndexedDB-style `prefixID` option, so groupId is folded straight
    // into the persist `name` — two groups' stores never share one local
    // table.
    return { name: tableName(storageName, groupId), plugin: getSqlitePersist(), retrySync: true };
  },
  saveCopy(storageName, scope, rows, lastSync, free) {
    return getSqlitePersist().writeTable(tableName(storageName, scope), rows, lastSync ? { lastSync } : {}, free);
  },
  isOnline() {
    return cachedIsConnected;
  },
  isForeground() {
    return AppState.currentState === 'active';
  },
  subscribeReconnect(sync, collection) {
    // Only a real offline-to-online change. NetInfo calls a new listener at
    // once with the current state, and again on every reachability probe or
    // network type change while still online; a pull on each of those ran on
    // every screen mount and several times on every return to the app.
    // Starts from the last state the shared listener saw, as NetInfo's own
    // first call to a new listener would.
    let wasConnected: boolean | null = lastNetConnected;
    const unsubscribeNet = netFanOut.add((connected) => {
      // One store at a time, as on a return to the app: every store has something to catch up on now.
      // Half a rank back: a pull that waited for the network goes before the check that would only wait for it.
      if (connected && wasConnected === false) resumeStagger.add(sync, (collection ? resumeRank(collection) : 3) + 0.5);
      wasConnected = connected;
    });
    const unsubscribeAppState = appStateFanOut.add((nextState) => {
      if (nextState === 'active') resumeStagger.add(sync, collection ? resumeRank(collection) : 3);
    });
    return () => {
      unsubscribeNet();
      unsubscribeAppState();
      resumeStagger.remove(sync);
    };
  },
  // A store's first use queues its start-up checks on the same queue, so a cold start spaces them out too.
  staggerCatchUp(run, collection) {
    resumeStagger.add(run, resumeRank(collection));
  },
  cancelCatchUp(run) {
    resumeStagger.remove(run);
  },
  subscribeForeground(onForeground, onBackground) {
    return appStateFanOut.add((nextState) => {
      if (nextState === 'active') onForeground();
      else onBackground();
    });
  },
  keyValue: {
    getItem(key) {
      return sqliteStorage.getItemSync(key);
    },
    setItem(key, value) {
      sqliteStorage.setItemSync(key, value);
    },
    removeItem(key: string) {
      sqliteStorage.removeItemSync(key);
    },
    keys() {
      return sqliteStorage.getAllKeysSync();
    },
  },
  randomUUID: () => Crypto.randomUUID(),
  trace: perfMark,
};

configureStoreEnvironment(nativeStoreEnvironment);

export { nativeStoreEnvironment };

/**
 * Settings > About > Memory: every stored key with its size in UTF-8 bytes,
 * counted by SQLite (the kv-store table is `storage`), so no value is loaded
 * into the JS heap that the panel is about to read.
 */
export async function localStoredSizes(): Promise<{ key: string; bytes: number }[]> {
  sizesDb ??= openDatabaseSync('HomeUp.db');
  // Async: the query reads every stored value, so it runs off the JS thread and never holds up a frame.
  const rows = await sizesDb.getAllAsync<{ key: string; bytes: number | null }>('SELECT key, length(CAST(value AS BLOB)) AS bytes FROM storage;');
  return rows.map((r) => ({ key: r.key, bytes: r.bytes ?? 0 }));
}
let sizesDb: ReturnType<typeof openDatabaseSync> | undefined;
