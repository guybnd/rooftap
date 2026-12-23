import { describe, expect, it } from 'vitest';
import { FALLBACK_TIMEZONE, zoneOrFallback } from '../../../supabase/functions/_shared/notify-plans';
import { DEFAULT_TIME_ZONE, FOLLOW_DEVICE, timeZoneChoice, timeZoneChoicePatch, timeZoneOptions, timeZoneOrDefault, timeZoneToFollow } from './time-zone';

const NEW_YORK = 'America/New_York';

describe('the time zone to save for a person', () => {
  it('follows the device while they never picked one', () => {
    expect(timeZoneToFollow({ timezone: DEFAULT_TIME_ZONE, timezone_chosen: false }, NEW_YORK)).toBe(NEW_YORK);
    expect(timeZoneToFollow({ timezone: NEW_YORK, timezone_chosen: false }, 'Europe/Berlin')).toBe('Europe/Berlin');
    expect(timeZoneToFollow(null, NEW_YORK)).toBe(NEW_YORK);
  });

  it('never replaces a zone they picked, the default one included', () => {
    expect(timeZoneToFollow({ timezone: DEFAULT_TIME_ZONE, timezone_chosen: true }, NEW_YORK)).toBeNull();
    expect(timeZoneToFollow({ timezone: 'Australia/Melbourne', timezone_chosen: true }, NEW_YORK)).toBeNull();
  });

  it('counts any zone but the default as picked on a server that cannot say', () => {
    expect(timeZoneToFollow({ timezone: DEFAULT_TIME_ZONE }, NEW_YORK)).toBe(NEW_YORK);
    expect(timeZoneToFollow({ timezone: 'Australia/Melbourne' }, NEW_YORK)).toBeNull();
  });

  it('saves nothing when the zone is already right, or the device hides it', () => {
    expect(timeZoneToFollow({ timezone: NEW_YORK, timezone_chosen: false }, NEW_YORK)).toBeNull();
    for (const hidden of ['UTC', 'Etc/UTC', 'Etc/Unknown', null]) {
      expect(timeZoneToFollow({ timezone: DEFAULT_TIME_ZONE, timezone_chosen: false }, hidden)).toBeNull();
    }
  });
});

describe('a missing or unknown zone', () => {
  it('means the same zone in the app, on the web server and in the pushes', () => {
    expect(FALLBACK_TIMEZONE).toBe(DEFAULT_TIME_ZONE);
    for (const zone of [null, undefined, '', 'Mars/Olympus', NEW_YORK]) expect(timeZoneOrDefault(zone)).toBe(zoneOrFallback(zone));
  });
});

describe('the time zone field', () => {
  const following = { timezone: NEW_YORK, timezone_chosen: false };
  const picked = { timezone: NEW_YORK, timezone_chosen: true };

  it('shows the device until a zone is picked', () => {
    expect(timeZoneChoice(following, true)).toBe(FOLLOW_DEVICE);
    expect(timeZoneChoice(picked, true)).toBe(NEW_YORK);
    // An older server can't keep the choice, so there is nothing to follow in the list.
    expect(timeZoneChoice({ timezone: NEW_YORK }, false)).toBe(NEW_YORK);
  });

  it('pins a picked zone, also the one the device already had', () => {
    expect(timeZoneChoicePatch(NEW_YORK, following, true)).toEqual({ timezone: NEW_YORK, timezone_chosen: true });
    expect(timeZoneChoicePatch(NEW_YORK, following, false)).toEqual({ timezone: NEW_YORK });
  });

  it('goes back to the device, keeping the zone when the device hides its own', () => {
    expect(timeZoneChoicePatch(FOLLOW_DEVICE, picked, true, 'Europe/Berlin')).toEqual({ timezone: 'Europe/Berlin', timezone_chosen: false });
    expect(timeZoneChoicePatch(FOLLOW_DEVICE, picked, true, 'UTC')).toEqual({ timezone: NEW_YORK, timezone_chosen: false });
  });

  it('offers every zone once, the usual ones first', () => {
    const zones = timeZoneOptions([NEW_YORK, 'UTC']);
    expect(zones.slice(0, 2)).toEqual([NEW_YORK, 'UTC']);
    expect(zones).toContain('Africa/Nairobi');
    expect(new Set(zones).size).toBe(zones.length);
  });
});
