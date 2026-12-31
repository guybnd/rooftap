// Device-only preferences in one place (HOUP-865, settings gateway): a choice
// that belongs to this browser or this phone, not to the person's account
// (which list is folded, where the chat bubble sits, the theme before sign-in).
// Account settings live in user_settings and go through saveUserSettings
// (module-settings.ts).
//
// A person's own choices stay with them on a shared device: each spec says
// whose it is (`of`), and settleLocalPrefs swaps them when someone else signs in.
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
  /**
   * Whose it is, when a second person uses this browser or phone:
   * - 'device': everyone's here (the theme, sounds).
   * - 'person': the choice of whoever is signed in. It is put away when they
   *   leave and is back when they return (settleLocalPrefs).
   * - 'copy': a copy of what the server keeps for them, for first paint. It is
   *   dropped when they leave.
   */
  of: 'device' | 'person' | 'copy';
  /** What it is for, in a few words. */
  purpose: string;
  /** What a read answers when nothing is kept. */
  fallback?: string;
  /** The key is a prefix: callers pass a suffix (a hint id, a date range). */
  dynamic?: true;
}

export const LOCAL_PREFS = {
  'theme.preference': { key: THEME_PREFERENCE_STORAGE_KEY, of: 'device', purpose: 'Look and Light/Dark/Auto, read before sign-in and before the first frame' },
  'site.look': { key: 'rooftap-site-look', of: 'device', purpose: 'Pop or Graphite on the public site' },
  'sections.lastUsed': { key: 'homeup_last_used_section', of: 'copy', purpose: 'Mirror of the last section opened, for first paint' },
  'sections.onLaunch': { key: 'homeup_open_on_launch', of: 'copy', purpose: 'Mirror of Open on launch, for a start with no answer from the server' },
  'sections.hidden': { key: 'homeup_hidden_sections', of: 'copy', purpose: 'Mirror of hidden sections, for first paint' },
  'sections.order': { key: 'homeup_section_order', of: 'copy', purpose: 'Mirror of the section order, for first paint' },
  'desktop.layout': { key: 'homeup-desktop-layout', of: 'person', purpose: 'Desktop navigation layout (top bar or classic sidebar)' },
  'desktop.homeArrangement': { key: 'homeup-desktop-home-grid-v3', of: 'person', purpose: 'Where each card sits on the desktop Home grid' },
  'home.calendarEvents': { key: 'homeup:hero-cal-events:v1:', of: 'copy', purpose: 'Last calendar events per Home range, for first paint', dynamic: true },
  'home.dismissedCalendarEvents': { key: 'homeup:hero:dismissedCalendarEvents', of: 'person', purpose: 'Calendar events dismissed from Home' },
  'home.hiddenEvents': { key: 'homeup:hero:hiddenEvents', of: 'person', purpose: 'Events hidden from Home on this device' },
  'home.allClearShown': { key: ALL_CLEAR_MOMENT_STORAGE_KEY, of: 'person', purpose: 'Day the all-clear moment last showed' },
  'home.skyRibbonOpen': { key: SKY_RIBBON_OPEN_STORAGE_KEY, of: 'person', purpose: 'Whether the sky hour ribbon is open', fallback: '0' },
  'hints.seen': { key: 'rooftap.hint-seen.', of: 'person', purpose: 'First-use hints already shown, by hint id', dynamic: true },
  'groceries.aisleOrder': { key: 'homeup_grocery_aisle_order', of: 'copy', purpose: 'Mirror of the aisle order, for offline and first paint' },
  'groceries.sortModePending': { key: 'homeup_grocery_sort_mode', of: 'person', purpose: 'Sort mode picked offline, kept until the account saves it' },
  'groceries.collapsedAisles': { key: 'homeup_grocery_collapsed_aisles', of: 'person', purpose: 'Aisles folded in the web list' },
  'groceries.collapsedAislesPhone': { key: 'homeup-grocery-collapsed-aisles', of: 'person', purpose: 'Aisles folded in the phone list' },
  'groceries.show': { key: GROCERY_SHOW_KEY, of: 'person', purpose: 'Need, Have or All in the grocery list' },
  'groceries.shoppingTooltipDismissed': { key: 'homeup_shopping_tooltip_dismissed', of: 'person', purpose: 'Shopping mode tip closed' },
  'groceries.swipeHintDismissed': { key: 'groceries_swipe_hint_dismissed', of: 'person', purpose: 'Swipe hint card closed' },
  'tasks.countdownDismissed': { key: 'tasks_countdown_dismissed', of: 'person', purpose: 'Move-in date whose countdown card was closed' },
  'tasks.dateDisplay': { key: 'tasks_date_display_mode', of: 'person', purpose: 'Relative or exact dates on task rows' },
  'care.mode': { key: 'homeup-care-mode', of: 'person', purpose: 'List or calendar view of care jobs' },
  'checklists.tutorialDismissed': { key: 'homeup-checklist-tutorial-dismissed', of: 'person', purpose: 'Checklist how-to closed' },
  'assistant.bubbleSpot': { key: 'rooftap:bubble-spot', of: 'device', purpose: 'Where the Assistant bubble was dragged to' },
  'cook.headsDock': { key: 'rooftap.cook-heads', of: 'device', purpose: 'Where the running-cook heads sit' },
  'sections.recent': { key: 'homeup-recent-sections', of: 'person', purpose: 'The tiles opened last, for Recent in the More sheet' },
  'home.hiddenEventsPhone': { key: 'homeup-home-hidden-events', of: 'person', purpose: 'Events swiped off Home on this phone' },
  'home.firstWeek': { key: 'homeup-first-week:', of: 'person', purpose: 'First week steps tapped and the card closed, by household', dynamic: true },
  'checklists.viewPrefs': { key: 'homeup_checklist_view_prefs', of: 'person', purpose: 'Sort, done to the bottom and folded, per checklist' },
  'notifications.snoozePick': { key: 'rooftap.snoozePick', of: 'person', purpose: 'The snooze times on a phone notification' },
  'costs.sortSkipped': { key: 'homeup-costs-sort-skipped', of: 'person', purpose: 'Shops skipped in this month\'s sorting' },
  'costs.cheered': { key: 'homeup-under-goal-cheered', of: 'person', purpose: 'Months under the goal already cheered' },
  'costs.insightsSeen': { key: 'homeup-insights-seen', of: 'person', purpose: 'Money insights already seen' },
  'health.meals': { key: 'rooftap.health-meals', of: 'person', purpose: "If a meal you cooked is added to this phone's health store" },
  'health.phone': { key: 'rooftap.phone-health', of: 'person', purpose: "What Health reads from this phone's health store, and when it last did" },
  'setup.statusFilter': { key: 'setup_status_filters', of: 'person', purpose: 'The status shown in the Home Setup list' },
  'nav.speed': { key: 'homeup-nav-speed', of: 'device', purpose: 'How fast pages slide' },
  'pop.graffiti': { key: 'homeup-pop-graffiti', of: 'device', purpose: 'Graffiti behind pages under Pop' },
  'pop.keywords': { key: 'homeup-pop-keywords', of: 'device', purpose: 'Keyword pictures on rows under Pop' },
  'crash.reports': { key: 'homeup-crash-reports', of: 'device', purpose: 'Whether this device sends crash reports' },
  'crash.sent': { key: 'homeup-crash-sent', of: 'device', purpose: 'Crashes already reported from here' },
  'crash.pending': { key: 'homeup-crash-pending', of: 'device', purpose: 'Crash reports waiting for a connection' },
  'notifications.ask': { key: 'rooftap.notifyAsk', of: 'device', purpose: 'The answer to the notifications ask: the phone or browser asks only once' },
  'haptics.on': { key: 'homeup-haptics', of: 'device', purpose: 'The Haptics switch on this phone' },
  'whatsNew.seen': { key: 'homeup_whats_new_seen_v1', of: 'device', purpose: "The newest What's new entry shown here" },
  'cook.deviceId': { key: 'rooftap.cook-device-id', of: 'device', purpose: 'Names this device on the cooks it started' },
  'server.seenUpdate': { key: SEEN_SERVER_UPDATE_KEY, of: 'device', purpose: 'Server update already announced' },
  'boot.recent': { key: 'rooftap.boot-recent', of: 'device', purpose: 'The last few cold starts, step by step, for Settings > About' },
  'sounds.on': { key: 'rooftap-sounds', of: 'device', purpose: 'The Sounds switch: the app plays its sounds', fallback: 'on' },
  'reads.last': { key: 'rooftap.last-read.', of: 'copy', purpose: 'Last server read per page, household and person, for first paint (useServerRead)', dynamic: true },
  'reads.kept': { key: 'rooftap.last-read-keys', of: 'copy', purpose: 'Which last server reads this device keeps, so a sign-out removes them' },
  'reads.item': { key: 'rooftap.kept-read.', of: 'copy', purpose: 'Last answer per item for reads no store holds (kept-reads.ts), shown offline', dynamic: true },
  'reads.items': { key: 'rooftap.kept-read-keys', of: 'copy', purpose: 'Which item answers this device keeps, oldest first, for the cap and a sign-out' },
  'localPrefs.person': { key: 'rooftap.prefs-person', of: 'device', purpose: 'Whose the person preferences on this device are now' },
  'localPrefs.oldCopyDropped': { key: 'rooftap.old-copy-dropped.', of: 'device', purpose: 'Preferences whose old SecureStore copy is already deleted, by preference name', dynamic: true },
} as const satisfies Record<string, LocalPrefSpec>;

export type LocalPrefName = keyof typeof LOCAL_PREFS;

/** A synchronous string store. Each method may throw (storage off, quota full). */
export interface LocalPrefsAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  /** Every key kept, so a sign-out finds the ones with a suffix. */
  keys(): readonly string[];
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

/** The keys of a kind of preference that hold a value now, with the ones a prefix made. */
function keptKeys(of: LocalPrefSpec['of']): string[] {
  const specs = Object.values(LOCAL_PREFS as Record<string, LocalPrefSpec>).filter((s) => s.of === of);
  return (adapter?.keys() ?? []).filter((key) => specs.some((s) => (s.dynamic ? key.startsWith(s.key) : key === s.key)));
}

/** `keep`: a value already at `to` stays, and the one at `from` goes. */
function moveValue(store: LocalPrefsAdapter, from: string, to: string, keep = false): void {
  const value = store.getItem(from);
  if (value != null && !(keep && store.getItem(to) != null)) store.setItem(to, value);
  store.removeItem(from);
}

const awayKey = (who: string) => `rooftap.prefs-of.${who}.`;

const personListeners = new Set<() => void>();

/** Runs when another person's preferences are in place, for code that holds one in memory. */
export function onLocalPrefsPersonChange(run: () => void): () => void {
  personListeners.add(run);
  return () => personListeners.delete(run);
}

/**
 * Puts the preferences of `who` in place (null: nobody, a sign-out). The last
 * person's are put away under their name and come back with them; copies of
 * server answers are dropped. `before` is who used the device until now, for
 * one that kept preferences before it noted whose they were. Does nothing when
 * they are this person's already. device-person.ts calls it.
 *
 * The note always names whose values are in place, also when storage fails half
 * way, so the next call finishes the swap and never gives them to someone else.
 */
export function settleLocalPrefs(who: string | null, before: string | null): void {
  if (!adapter) return;
  let changed = false;
  try {
    const store = adapter;
    const note = localPrefKey('localPrefs.person');
    const noted = store.getItem(note);
    const from = noted ?? before;
    if (from !== who) {
      changed = true;
      for (const key of keptKeys('copy')) store.removeItem(key);
      if (from) {
        const away = awayKey(from);
        if (!noted) {
          // Written while nobody was noted here: what was put away at the
          // sign-out is their choice, and this is a leftover.
          for (const key of keptKeys('person')) if (store.getItem(away + key) != null) store.removeItem(key);
          store.setItem(note, from);
        }
        for (const key of keptKeys('person')) moveValue(store, key, away + key);
      }
    }
    if (who) {
      if (noted !== who) store.setItem(note, who);
      const away = awayKey(who);
      for (const key of store.keys().filter((k) => k.startsWith(away))) {
        changed = true;
        // Theirs already when the last swap stopped half way: what is in place is newer.
        moveValue(store, key, key.slice(away.length), noted === who);
      }
    } else {
      store.removeItem(note);
    }
  } catch {
    // Storage off or full: it stays as it was.
  }
  if (changed) for (const run of [...personListeners]) run();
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
