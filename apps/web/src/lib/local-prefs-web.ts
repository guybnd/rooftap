// The web app's store for device-only preferences (core local-prefs.ts,
// HOUP-865 settings gateway): this browser's localStorage. Importing this file
// plugs it into core, so web code imports the preference helpers from here.
// It is the only web file that names localStorage, apart from the boot scripts
// that run before any JS (settings-gateway.test.ts lists them).
import { LOCAL_PREFS, configureLocalPrefs, type LocalPrefName, type LocalPrefsAdapter } from "@homeup/core";

/** This browser's localStorage behind the adapter shape, or a store that keeps nothing on the server or with storage off. */
export const browserStore: LocalPrefsAdapter = {
  getItem(key) {
    if (typeof window === "undefined") return null;
    return window.localStorage.getItem(key);
  },
  setItem(key, value) {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(key, value);
  },
  removeItem(key) {
    if (typeof window === "undefined") return;
    window.localStorage.removeItem(key);
  },
};

configureLocalPrefs(browserStore);

/** Removes every kept value of a preference whose key is a prefix (a sign-out does not know the suffixes). */
export function removeEveryLocalPref(name: LocalPrefName): void {
  if (typeof window === "undefined") return;
  const prefix = LOCAL_PREFS[name].key;
  for (const key of Object.keys(window.localStorage)) if (key.startsWith(prefix)) window.localStorage.removeItem(key);
}

export {
  readLocalPref,
  writeLocalPref,
  removeLocalPref,
  readLocalPrefJson,
  writeLocalPrefJson,
  localPrefKey,
  type LocalPrefName,
} from "@homeup/core";
