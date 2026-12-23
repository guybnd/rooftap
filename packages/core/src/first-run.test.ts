import { describe, expect, it, vi } from 'vitest';
import { MODULES, getModule, resolveEnabledModules, type ModuleId } from './modules';
import {
  STARTING_SETS,
  deviceCountry,
  homePlaceQuery,
  isPlaceholderHomeName,
  nextWelcomeStep,
  previousWelcomeStep,
  readHomePlace,
  sameModuleSet,
  sampleHomeHref,
  startingSetModules,
  suggestedHomeName,
} from './first-run';

const defaults = resolveEnabledModules({ available: null, rows: [] });

describe('starting sets', () => {
  it('Everyday is the defaults', () => {
    expect(sameModuleSet(startingSetModules('everyday', MODULES, defaults), defaults)).toBe(true);
  });

  it('Moving house adds the search and the new place to Everyday', () => {
    const moving = startingSetModules('moving', MODULES, defaults);
    for (const id of defaults) expect(moving.has(id)).toBe(true);
    expect(moving.has('search')).toBe(true);
    expect(moving.has('setup')).toBe(true);
    expect(moving.has('home-care')).toBe(true);
  });

  it('Everything ticks every tile but the integrations that need connecting', () => {
    const all = startingSetModules('everything', MODULES, defaults);
    expect(all.has('google-calendar')).toBe(false);
    expect(all.has('mcp')).toBe(false);
    for (const m of MODULES) if (m.id !== 'google-calendar' && m.id !== 'mcp') expect(all.has(m.id)).toBe(true);
  });

  it('never ticks a module without what it needs, or one the server does not offer', () => {
    const offered = MODULES.filter((m) => m.id !== 'setup');
    const moving = startingSetModules('moving', offered, defaults);
    expect(moving.has('setup')).toBe(false);
    for (const set of STARTING_SETS) {
      const chosen = startingSetModules(set.id, MODULES, defaults);
      for (const id of chosen) for (const r of getModule(id)?.requires ?? []) expect(chosen.has(r as ModuleId)).toBe(true);
    }
  });

  it('every module says what it does for the others', () => {
    for (const m of MODULES) expect(m.feeds, m.id).toBeTruthy();
  });

  it('the sample home link carries the way back', () => {
    expect(sampleHomeHref()).not.toContain('back=');
    expect(sampleHomeHref('https://example.com/home')).toContain('&back=https%3A%2F%2Fexample.com%2Fhome');
  });
});

describe('welcome flow helpers', () => {
  it('suggests a home name from the first name, never from an email', () => {
    expect(suggestedHomeName('Guy Banda')).toBe("Guy's home");
    expect(suggestedHomeName('James')).toBe("James' home");
    expect(suggestedHomeName('guy@example.com')).toBe('Our home');
    expect(suggestedHomeName(null)).toBe('Our home');
  });

  it('treats the old default and an empty name as not chosen', () => {
    expect(isPlaceholderHomeName('My Group')).toBe(true);
    expect(isPlaceholderHomeName(' ')).toBe(true);
    expect(isPlaceholderHomeName('The Banda home')).toBe(false);
  });

  it('walks home, tiles, where, invite, then ready', () => {
    expect(nextWelcomeStep('home')).toBe('tiles');
    expect(nextWelcomeStep('invite')).toBe('ready');
    expect(previousWelcomeStep('tiles')).toBe('home');
    expect(previousWelcomeStep('home')).toBeNull();
    expect(previousWelcomeStep('ready')).toBeNull();
  });

  it('reads the device country from its locale', () => {
    expect(deviceCountry('en-AU')).toBe('AU');
    expect(deviceCountry('he-IL')).toBe('IL');
    expect(deviceCountry('not a locale!')).toBeNull();
  });

  it('goes by the clock when the locale names a country in another time zone', () => {
    expect(deviceCountry('en-US', 'Australia/Melbourne')).toBe('AU');
    expect(deviceCountry('de-DE', 'Europe/Berlin')).toBe('DE');
    expect(deviceCountry('en-US', 'America/Denver')).toBe('US');
    expect(deviceCountry('en-GB', 'UTC')).toBe('GB');
  });

  it('goes by the locale where the device cannot list time zones', () => {
    const { Locale } = Intl;
    vi.stubGlobal('Intl', { ...Intl, DateTimeFormat: Intl.DateTimeFormat, Locale: class { maximize = () => ({ region: this.tag.slice(-2) }); constructor(private tag: string) {} } });
    expect(deviceCountry('de-DE', 'Australia/Melbourne')).toBe('DE');
    vi.unstubAllGlobals();
    expect(Intl.Locale).toBe(Locale);
  });

  it('builds the place query and reads only a usable answer', () => {
    expect(homePlaceQuery({ q: ' Bondi ', country: 'AU' })).toBe('/api/home-place?q=Bondi&country=AU');
    expect(homePlaceQuery({ lat: 1.5, lng: 2 })).toBe('/api/home-place?lat=1.5&lng=2');
    expect(readHomePlace({ lat: 1, lng: 2, label: 'X', country: 'AU' })).toEqual({ lat: 1, lng: 2, label: 'X', country: 'AU' });
    expect(readHomePlace({ error: 'Not found' })).toBeNull();
  });
});
