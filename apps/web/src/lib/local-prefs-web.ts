// The web app's store for device-only preferences (core local-prefs.ts,
// HOUP-865 settings gateway): this browser's localStorage. Importing this file
// plugs it into core, so web code imports the preference helpers from here.
// It is the only web file that names localStorage, apart from the boot scripts
// that run before any JS (settings-gateway.test.ts lists them).
import { configureLocalPrefs, type LocalPrefsAdapter } from "@homeup/core";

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
  keys() {
    if (typeof window === "undefined") return [];
    return Object.keys(window.localStorage);
  },
};

configureLocalPrefs(browserStore);

export {
  readLocalPref,
  writeLocalPref,
  removeLocalPref,
  readLocalPrefJson,
  writeLocalPrefJson,
  localPrefKey,
  type LocalPrefName,
} from "@homeup/core";
