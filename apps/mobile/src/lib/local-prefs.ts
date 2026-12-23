// The phone's store for device-only preferences (core local-prefs.ts, HOUP-865
// settings gateway): expo-sqlite's synchronous kv-store, the same one the
// Legend environment uses, so a preference is there on the first frame.
// Importing this file plugs it into core, so phone code imports the helpers
// from here.
//
// UI flags used to sit in SecureStore, which is for secrets and is async (a
// flash of the default on every launch). migrateFromSecureStore moves one over
// once: copy, then delete the old key. SecureStore keeps only secrets (the
// server config, the push token, the auth session); settings-gateway.test.ts
// fails a SecureStore call for anything else.
import { SecureStore } from '@/lib/device/secure-store';
import { configureLocalPrefs, dropOldLocalPrefCopy, localPrefKey, migrateLocalPref, type LocalPrefName, type LocalPrefsAdapter } from '@homeup/core';
import { nativeStoreEnvironment } from './legend/environment';

const kv = nativeStoreEnvironment.keyValue;

export const phoneStore: LocalPrefsAdapter = {
  getItem: (key) => kv.getItem(key),
  setItem: (key, value) => kv.setItem(key, value),
  removeItem: (key) => kv.removeItem?.(key),
  keys: () => kv.keys?.() ?? [],
};

configureLocalPrefs(phoneStore);

const secureStoreSource = {
  get: (key: string) => SecureStore.getItemAsync(key),
  remove: (key: string) => SecureStore.deleteItemAsync(key),
};

/**
 * The preference's value, moving it out of SecureStore the first time
 * (core migrateLocalPref). Later runs read the kv-store only.
 */
export function migrateFromSecureStore(name: LocalPrefName, oldKey?: string): Promise<string | null> {
  return migrateLocalPref(name, secureStoreSource, oldKey);
}

/**
 * Deletes a preference's old SecureStore copy once the kv-store already holds
 * it (an install that mirrored it before the move never runs the migration).
 * Once a delete succeeds, later launches skip SecureStore (core dropOldLocalPrefCopy).
 */
export function dropSecureStoreCopy(name: LocalPrefName, oldKey: string = localPrefKey(name)): void {
  void dropOldLocalPrefCopy(name, (key) => SecureStore.deleteItemAsync(key), oldKey).catch(() => {});
}

export {
  readLocalPref,
  writeLocalPref,
  removeLocalPref,
  readLocalPrefJson,
  writeLocalPrefJson,
  type LocalPrefName,
} from '@homeup/core';
