// The person's own time zone (user_settings.timezone): the server counts their
// days and sends their morning summary by it, so it has to be the zone they
// live in, not the one the column starts with.
import type { SupabaseClient } from '@supabase/supabase-js';
import type { UserSettings } from './types';
import { MACHINE_LOCALE } from './locale';
import { saveUserSettings } from './module-settings';

/** What user_settings.timezone starts as, and the zone for anyone without one. */
export const DEFAULT_TIME_ZONE = 'Australia/Sydney';

/** `zone` when the runtime knows it, otherwise the default. */
export function timeZoneOrDefault(zone: string | null | undefined): string {
  if (!zone) return DEFAULT_TIME_ZONE;
  try {
    new Intl.DateTimeFormat(MACHINE_LOCALE, { timeZone: zone });
    return zone;
  } catch {
    return DEFAULT_TIME_ZONE;
  }
}

/** The zone this device is set to, or null when it won't say. */
export function deviceTimeZone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}

/**
 * The zone to save for a person who never picked one: their device's, when the
 * saved one differs. Null leaves the saved zone alone. A browser that hides
 * its zone reports UTC, so UTC never replaces a saved zone.
 */
export function timeZoneToFollow(
  settings: Pick<UserSettings, 'timezone' | 'timezone_chosen'> | null,
  device: string | null,
): string | null {
  if (!device || /^(Etc\/)?(UTC|GMT|UCT|Zulu|Universal|Unknown)$/.test(device)) return null;
  const saved = settings?.timezone ?? null;
  if (saved === device) return null;
  // A server from before `timezone_chosen` can't say: only the default counts as not picked.
  const chosen = settings?.timezone_chosen ?? (saved !== null && saved !== DEFAULT_TIME_ZONE);
  return chosen ? null : device;
}

/** The time zone field's choice for "whatever this device is set to". */
export const FOLLOW_DEVICE = 'device';

/**
 * What the time zone field shows: FOLLOW_DEVICE until the person picks a zone.
 * `keepsChoice` is the server feature 'settings.time-zone-choice'; without it
 * the server can't tell a picked zone, so the field shows the saved one.
 */
export function timeZoneChoice(settings: Pick<UserSettings, 'timezone' | 'timezone_chosen'> | null, keepsChoice: boolean): string {
  return keepsChoice && !settings?.timezone_chosen ? FOLLOW_DEVICE : (settings?.timezone ?? DEFAULT_TIME_ZONE);
}

/**
 * The settings a choice in the field saves. A picked zone stays put whatever a
 * device says, also when it is the zone the device had; FOLLOW_DEVICE goes
 * back to the device's own zone.
 */
export function timeZoneChoicePatch(
  choice: string,
  settings: Pick<UserSettings, 'timezone'> | null,
  keepsChoice: boolean,
  device: string | null = deviceTimeZone(),
): Pick<UserSettings, 'timezone'> & { timezone_chosen?: boolean } {
  if (choice !== FOLLOW_DEVICE) return keepsChoice ? { timezone: choice, timezone_chosen: true } : { timezone: choice };
  const timezone = settings?.timezone ?? DEFAULT_TIME_ZONE;
  return { timezone: timeZoneToFollow({ timezone, timezone_chosen: false }, device) ?? timezone, timezone_chosen: false };
}

/** Every zone the device knows, `first` ahead of the rest. */
export function timeZoneOptions(first: readonly string[]): string[] {
  let all: string[] = [];
  try {
    all = Intl.supportedValuesOf('timeZone');
  } catch {
    // An older browser: the usual ones are all it offers.
  }
  return [...new Set([...first, ...all])];
}

/**
 * Saves the device's zone for a person who never picked one, and returns the
 * settings with it. The save runs on its own: a failed one is tried again the
 * next time the settings load.
 */
export function followDeviceTimeZone(
  supabase: SupabaseClient,
  userId: string,
  settings: UserSettings | null,
  device: string | null = deviceTimeZone(),
): UserSettings | null {
  const timezone = timeZoneToFollow(settings, device);
  if (!timezone) return settings;
  void saveUserSettings(supabase, { timezone }, { userId });
  return settings && { ...settings, timezone };
}
