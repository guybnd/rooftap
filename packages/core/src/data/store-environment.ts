// HOUP-73: the platform-injection seam for the Legend-State data layer.
//
// packages/core is consumed by both apps/web (webpack, doesn't resolve Metro's
// .native.ts/.web.ts convention) and apps/mobile (Metro) — and, decisively, a
// browser-coupled file inside core would violate HOUP-67's zero-browser-globals
// boundary regardless of bundler. So platform coupling (IndexedDB/expo-sqlite
// persistence, online/visibility detection, key-value storage, the Supabase
// client) is injected at runtime instead of split across platform files: each
// app registers its own StoreEnvironment once at startup, and every store
// factory/hook in this package reads it via getStoreEnvironment() instead of
// touching a browser or RN global directly.
import type { SupabaseClient } from "@supabase/supabase-js";

export interface StoreEnvironment {
  /** Shared client for synced reads/writes and the realtime watchdog channel. */
  supabase: SupabaseClient;
  /**
   * Builds the `persist` block passed to `syncedSupabase`'s observable — e.g.
   * `{ name: storageName, plugin, retrySync: true, indexedDB: { prefixID: groupId } }`
   * on web. `scope` names the household and the person (cache-person.ts
   * cacheScope), so neither two groups' (HOUP-70) nor two people's (HOUP-1084)
   * local caches ever share one table.
   */
  getPersistConfig(storageName: string, scope: string): Record<string, unknown>;
  /**
   * Writes one list's whole copy straight to the device, rows first and then
   * `lastSync`, for a list whose store is not running (GroupStore.saveCopy).
   * `free` is asked before each write; false stops it. Resolves true once all
   * of it is on the device. Without it (web) lists are saved by opening them.
   */
  saveCopy?(storageName: string, scope: string, rows: object, lastSync: number, free: () => boolean): Promise<boolean>;
  /** Replaces `navigator.onLine` in the write-path `onError` guard. */
  isOnline(): boolean;
  /** Replaces `document.visibilityState === 'visible'`. */
  isForeground(): boolean;
  /**
   * Subscribes `sync` to both "back online" and "returned to foreground"
   * triggers. Replaces `useReconnectSync`'s `window 'online'` +
   * `document 'visibilitychange' -> visible` listeners.
   */
  /** `collection` names the store's table, so a return to the app can catch up the page on screen first. */
  subscribeReconnect(sync: () => void, collection?: string): () => void;
  /**
   * Queues a store's catch-up work (core resume-stagger.ts): one store at a
   * time, the page on screen first, after the page has drawn. Each app keeps
   * one queue for returns to the app and for a store's first use, so a cold
   * start never fires every store's extra checks at once. Without it the work
   * runs at once.
   */
  staggerCatchUp?(run: () => void, collection: string): void;
  /** Drops a queued run that has not started (its store stopped). */
  cancelCatchUp?(run: () => void): void;
  /**
   * Subscribes to foreground/background transitions for the fallback-sync
   * timer's start/stop. Replaces `acquireSyncCoordinator`'s visibilitychange
   * start/stop wiring.
   */
  subscribeForeground(onForeground: () => void, onBackground: () => void): () => void;
  /** Replaces `window.localStorage` in the reset-sync throttle. */
  keyValue: {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
    /** Optional: a store without it keeps the old value (core local-prefs.ts). */
    removeItem?(key: string): void;
    /** Optional: every key kept (core local-prefs.ts). */
    keys?(): readonly string[];
  };
  /**
   * Native-safe UUID generation (HOUP-93). Replaces the browser-only
   * `crypto.randomUUID` global, which is `undefined` on React Native/Hermes.
   */
  randomUUID(): string;
  /**
   * Optional perf trace for core's own steps (the phone passes its perfMark;
   * HOUP-911 realtime subscribe and teardown marks).
   */
  trace?(label: string, detail?: string): void;
}

let current: StoreEnvironment | null = null;

/** Call once per app at startup, before any store is used. */
export function configureStoreEnvironment(env: StoreEnvironment): void {
  current = env;
}

/** True once the app has registered its environment (false in a bare test render). */
export function storeEnvironmentReady(): boolean {
  return current !== null;
}

/**
 * Fails fast rather than silently no-syncing: a store used before its
 * platform's environment is registered is a wiring bug, not a runtime state
 * to degrade gracefully from.
 */
export function getStoreEnvironment(): StoreEnvironment {
  if (!current) {
    throw new Error("Legend StoreEnvironment not configured — call configureStoreEnvironment() before any store use.");
  }
  return current;
}

/**
 * Platform-safe UUID for core's id-generation call sites. Prefers the
 * configured environment (native MUST configure — Hermes has no global
 * crypto). Falls back to the host runtime's own randomUUID where one exists
 * (browsers, Node in unit tests) so pure-logic helpers don't demand a full
 * StoreEnvironment just to mint an id.
 */
export function envRandomUUID(): string {
  if (current) return current.randomUUID();
  const hostCrypto = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (hostCrypto?.randomUUID) return hostCrypto.randomUUID();
  throw new Error('No StoreEnvironment configured and no host randomUUID — configure the environment first (required on React Native).');
}

/**
 * The device's key-value store when the app has registered one, else null:
 * for conveniences that are fine to skip (tests, or before startup), unlike
 * the stores above.
 */
export function deviceKeyValue(): StoreEnvironment['keyValue'] | null {
  return current?.keyValue ?? null;
}
