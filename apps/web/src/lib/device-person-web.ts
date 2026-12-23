"use client";

// The browser's half of signing out and arriving (core data/device-person.ts,
// HOUP-1086): what this browser keeps of a person outside the synced lists.
import { configureDevicePerson } from "@homeup/core";
import { clearDataCacheSnapshot } from "@/lib/legend/data-cache-snapshot";
import { removeEveryLocalPref } from "@/lib/local-prefs-web";
import { clearAll } from "@/lib/offline-store";
import { endWebPush } from "@/lib/web-push";

/**
 * Service worker caches that hold only the app's own files, never an answer
 * for a person. Every other cache is cleared, so a new one is safe by default.
 */
export const APP_FILE_CACHES = [/precache/, /^google-fonts-/, /^static-(font|js|style)-assets$/, /^next-static-js-assets$/];

export async function clearPageCaches(): Promise<void> {
  if (!("caches" in window)) return;
  const names = await caches.keys();
  await Promise.all(names.filter((name) => !APP_FILE_CACHES.some((own) => own.test(name))).map((name) => caches.delete(name)));
}

configureDevicePerson({
  pushOff: () => endWebPush(),
  async clearAnswers() {
    clearDataCacheSnapshot();
    removeEveryLocalPref("home.calendarEvents");
    await Promise.all([clearAll(), clearPageCaches()]);
  },
});

/** Loads the page anew: it drew for someone else. */
export function startPageAgain(): void {
  window.location.reload();
}

export { arriveOnDevice, leaveDevice, sessionStarted } from "@homeup/core";
