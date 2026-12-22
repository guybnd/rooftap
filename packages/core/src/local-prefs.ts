// Device-only preferences in one place (HOUP-865, settings gateway): a choice
// that belongs to this browser or this phone, not to the person's account
// (which list is folded, where the chat bubble sits, the theme before sign-in).
// Account settings live in user_settings and go through saveUserSettings
// (module-settings.ts).
//
// Every key is declared once in LOCAL_PREFS with its storage key and what it is
// for, so a reader can see everything a device keeps. Each app plugs in its own
// synchronous store once (web: localStorage in apps/web lib/local-prefs-web.ts;
// phone: the expo-sqlite kv-store in apps/mobile lib/local-prefs.ts). Before an
// app plugs one in (server render, tests) reads give the fallback and writes do
// nothing. settings-gateway.test.ts fails a localStorage or SecureStore call
// for a preference anywhere else.

import { THEME_PREFERENCE_STORAGE_KEY } from './theme-preference';
import { GROCERY_SHOW_KEY } from './modules/groceries/groceries';
import { SKY_RIBBON_OPEN_STORAGE_KEY } from './weather-tips';
import { ALL_CLEAR_MOMENT_STORAGE_KEY } from './feed';
import { SEEN_SERVER_UPDATE_KEY } from './app-release';

export interface LocalPrefSpec {
  /** The storage key. Never rename one: a rename loses what devices kept. */
  key: string;
  /** What it is for, in a few words. */
  purpose: string;
  /** What a read answers when nothing is kept. */
  fallback?: string;
  /** The key is a prefix: callers pass a suffix (a hint id, a date range). */
  dynamic?: true;
}

export const LOCAL_PREFS = {
  'theme.preference': { key: THEME_PREFERENCE_STORAGE_KEY, purpose: 'Look and Light/Dark/Auto, read before sign-in and before the first frame' },
  'site.look': { key: 'rooftap-site-look', purpose: 'Pop or Graphite on the public site' },
  'sections.lastUsed': { key: 'homeup_last_used_section', purpose: 'Mirror of the last section opened, for first paint', fallback: 'household' },
  'sections.hidden': { key: 'homeup_hidden_sections', purpose: 'Mirror of hidden sections, for first paint' },
  'sections.order': { key: 'homeup_section_order', purpose: 'Mirror of the section order, for first paint' },
  'desktop.layout': { key: 'homeup-desktop-layout', purpose: 'Desktop navigation layout (top bar or classic sidebar)' },
  'desktop.homeArrangement': { key: 'homeup-desktop-home-grid-v3', purpose: 'Where each card sits on the desktop Home grid' },
  'home.calendarEvents': { key: 'homeup:hero-cal-events:v1:', purpose: 'Last calendar events per Home range, for first paint', dynamic: true },
  'home.dismissedCalendarEvents': { key: 'homeup:hero:dismissedCalendarEvents', purpose: 'Calendar events dismissed from Home' },
  'home.hiddenEvents': { key: 'homeup:hero:hiddenEvents', purpose: 'Events hidden from Home on this device' },
  'home.allClearShown': { key: ALL_CLEAR_MOMENT_STORAGE_KEY, purpose: 'Day the all-clear moment last showed' },
  'home.skyRibbonOpen': { key: SKY_RIBBON_OPEN_STORAGE_KEY, purpose: 'Whether the sky hour ribbon is open', fallback: '0' },
  'hints.seen': { key: 'rooftap.hint-seen.', purpose: 'First-use hints already shown, by hint id', dynamic: true },
  'groceries.aisleOrder': { key: 'homeup_grocery_aisle_order', purpose: 'Mirror of the aisle order, for offline and first paint' },
  'groceries.sortModePending': { key: 'homeup_grocery_sort_mode', purpose: 'Sort mode picked offline, kept until the account saves it' },
  'groceries.collapsedAisles': { key: 'homeup_grocery_collapsed_aisles', purpose: 'Aisles folded in the web list' },
  'groceries.collapsedAislesPhone': { key: 'homeup-grocery-collapsed-aisles', purpose: 'Aisles folded in the phone list' },
  'groceries.show': { key: GROCERY_SHOW_KEY, purpose: 'Need, Have or All in the grocery list' },
  'groceries.shoppingTooltipDismissed': { key: 'homeup_shopping_tooltip_dismissed', purpose: 'Shopping mode tip closed' },
  'groceries.swipeHintDismissed': { key: 'groceries_swipe_hint_dismissed', purpose: 'Swipe hint card closed' },
  'tasks.countdownDismissed': { key: 'tasks_countdown_dismissed', purpose: 'Move-in date whose countdown card was closed' },
  'tasks.dateDisplay': { key: 'tasks_date_display_mode', purpose: 'Relative or exact dates on task rows' },
  'care.mode': { key: 'homeup-care-mode', purpose: 'List or calendar view of care jobs' },
  'checklists.tutorialDismissed': { key: 'homeup-checklist-tutorial-dismissed', purpose: 'Checklist how-to closed' },
  'assistant.bubbleSpot': { key: 'rooftap:bubble-spot', purpose: 'Where the Assistant bubble was dragged to' },
  'cook.headsDock': { key: 'rooftap.cook-heads', purpose: 'Where the running-cook heads sit' },
  'server.seenUpdate': { key: SEEN_SERVER_UPDATE_KEY, purpose: 'Server update already announced' },
  'boot.recent': { key: 'rooftap.boot-recent', purpose: 'The last few cold starts, step by step, for Settings > About' },
  'sounds.on': { key: 'rooftap-sounds', purpose: 'The Sounds switch: the app plays its sounds', fallback: 'on' },
  'reads.last': { key: 'rooftap.last-read.', purpose: 'Last server read per page, household and person, for first paint (useServerRead)', dynamic: true },
  'reads.kept': { key: 'rooftap.last-read-keys', purpose: 'Which last server reads this device keeps, so a sign-out removes them' },
  'localPrefs.oldCopyDropped': { key: 'rooftap.old-copy-dropped.', purpose: 'Preferences whose old SecureStore copy is already deleted, by preference name', dynamic: true },
} as const satisfies Record<string, LocalPrefSpec>;

export type LocalPrefName = keyof typeof LOCAL_PREFS;

/** A synchronous string store. Each method may throw (storage off, quota full). */
export interface LocalPrefsAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

let adapter: LocalPrefsAdapter | null = null;

/** Each app plugs in its store once, at startup. */
export function configureLocalPrefs(next: LocalPrefsAdapter | null): void {
  adapter = next;
}

/** The storage key for a preference, with its suffix when the key is a prefix. Throws on a name not in LOCAL_PREFS. */
export function localPrefKey(name: LocalPrefName, suffix?: string): string {
  const spec = (LOCAL_PREFS as Record<string, LocalPrefSpec>)[name];
  if (!spec) throw new Error(`Unknown local preference "${String(name)}". Declare it in LOCAL_PREFS.`);
  if (spec.dynamic) {
    if (!suffix) throw new Error(`Local preference "${name}" needs a suffix.`);
    return spec.key + suffix;
  }
  return spec.key;
}

function fallbackOf(name: LocalPrefName): string | null {
  return (LOCAL_PREFS as Record<string, LocalPrefSpec>)[name]?.fallback ?? null;
}

/** The kept value, or the declared fallback (null when none) when nothing is kept or storage is off. */
export function readLocalPref(name: LocalPrefName, suffix?: string): string | null {
  const key = localPrefKey(name, suffix);
  try {
    return adapter?.getItem(key) ?? fallbackOf(name);
  } catch {
    return fallbackOf(name);
  }
}

/** Keeps a value. Storage off: the value holds for this visit only. */
export function writeLocalPref(name: LocalPrefName, value: string, suffix?: string): void {
  const key = localPrefKey(name, suffix);
  try {
    adapter?.setItem(key, value);
  } catch {
    // Storage off or full: the choice still holds for this visit.
  }
}

export function removeLocalPref(name: LocalPrefName, suffix?: string): void {
  const key = localPrefKey(name, suffix);
  try {
    adapter?.removeItem(key);
  } catch {
    // Storage off: nothing to remove.
  }
}

/** A kept JSON value, or null when nothing is kept or it does not parse. */
export function readLocalPrefJson<T>(name: LocalPrefName, suffix?: string): T | null {
  const raw = readLocalPref(name, suffix);
  if (raw == null) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function writeLocalPrefJson(name: LocalPrefName, value: unknown, suffix?: string): void {
  writeLocalPref(name, JSON.stringify(value), suffix);
}

/**
 * Moves a preference from an older async store (the phone's SecureStore) into
 * local prefs once: when nothing is kept here yet, copy the old value over and
 * then delete the old key. Answers the value now kept. A second run finds the
 * value here and touches nothing.
 */
export async function migrateLocalPref(
  name: LocalPrefName,
  old: { get(key: string): Promise<string | null>; remove(key: string): Promise<void> },
  oldKey: string = localPrefKey(name),
): Promise<string | null> {
  const key = localPrefKey(name);
  let current: string | null = null;
  try {
    current = adapter?.getItem(key) ?? null;
  } catch {
    current = null;
  }
  if (current != null) return current;
  let previous: string | null = null;
  try {
    previous = await old.get(oldKey);
  } catch {
    return fallbackOf(name);
  }
  if (previous == null) return fallbackOf(name);
  writeLocalPref(name, previous);
  // Delete only once the copy is readable here, so a failed write keeps the old value.
  let copied = false;
  try {
    copied = adapter?.getItem(key) === previous;
  } catch {
    copied = false;
  }
  if (copied) {
    try {
      await old.remove(oldKey);
    } catch {
      // The old key stays; the next run finds the value here and leaves it.
    }
  }
  return previous;
}

/**
 * Deletes a preference's copy in an older async store (the phone's
 * SecureStore) once local prefs already hold the preference. Runs the delete
 * only until one succeeds: then it records that and later calls touch nothing.
 */
export async function dropOldLocalPrefCopy(
  name: LocalPrefName,
  remove: (oldKey: string) => Promise<void>,
  oldKey: string = localPrefKey(name),
): Promise<void> {
  if (readLocalPref(name) == null) return;
  if (readLocalPref('localPrefs.oldCopyDropped', name) != null) return;
  try {
    await remove(oldKey);
  } catch {
    // The old key stays; the next run tries again.
    return;
  }
  writeLocalPref('localPrefs.oldCopyDropped', '1', name);
}
