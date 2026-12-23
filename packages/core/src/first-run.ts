// First run: the starting sets the tile picker leads with (Hearth §13.12,
// Guy's pick on 2026-11-10). A new owner picks one set in one tap, and the
// full list of switches folds under "Choose myself". Everyday is the
// household defaults (each manifest's `defaultEnabled`); the other sets add
// the modules whose manifest lists them in `startingSets`.
import { CURRENCY_BY_COUNTRY } from './region/currency-by-country';
import { withModuleChoice, type ModuleDef, type ModuleId } from './modules';

export type StartingSetId = 'everyday' | 'moving' | 'everything';

export interface StartingSetDef {
  id: StartingSetId;
  label: string;
  /** One line under the set's name. Hearth copy rules apply. */
  description: string;
}

export const STARTING_SETS: readonly StartingSetDef[] = [
  { id: 'everyday', label: 'Everyday', description: 'What most homes use day to day.' },
  { id: 'moving', label: 'Moving house', description: 'Everyday, plus the search and setting up the new place.' },
  { id: 'everything', label: 'Everything', description: "Every tile. Turn off what you don't use." },
];

/**
 * The modules a starting set ticks, among those the server offers: the
 * defaults, plus every offered module that lists the set, plus what those
 * hard-require (withModuleChoice), so a set never asks for a module that
 * would resolve off.
 */
export function startingSetModules(
  id: StartingSetId,
  offered: readonly ModuleDef[],
  defaults: ReadonlySet<ModuleId>
): Set<ModuleId> {
  let chosen: Set<ModuleId> = new Set(defaults);
  if (id !== 'everyday') {
    for (const m of offered) {
      if (m.startingSets?.includes(id)) chosen = withModuleChoice(chosen, m.id, true);
    }
  }
  const offeredIds = new Set(offered.map((m) => m.id));
  return new Set(Array.from(chosen).filter((m) => offeredIds.has(m)));
}

/** Whether two tick sets hold the same modules. */
export function sameModuleSet(a: ReadonlySet<ModuleId>, b: ReadonlySet<ModuleId>): boolean {
  if (a.size !== b.size) return false;
  for (const id of a) if (!b.has(id)) return false;
  return true;
}

/** Where "Look around a sample home" goes: the live demo household on the public site. */
export const SAMPLE_HOME_URL = 'https://guybnd.github.io/rooftap/demo/?live=1';

/**
 * The sample home's address, with `back` (where "Start mine" returns to)
 * when the caller has one. The phone opens it in an in-app browser and
 * passes none, since closing the browser is the way back.
 */
export function sampleHomeHref(back?: string | null): string {
  return back ? `${SAMPLE_HOME_URL}&back=${encodeURIComponent(back)}` : SAMPLE_HOME_URL;
}

// The welcome flow (Guy's pick on 2026-12-06): a new household's owner goes
// through four short steps before Home, each with Skip. Home names the
// household, Tiles picks the modules (the starting sets above), Where sets
// the address that Home's weather and bin night read, and Invite shows the
// household's invite link. Ready lists what to try first.
export type WelcomeStep = 'home' | 'tiles' | 'where' | 'invite' | 'ready';

/** The numbered steps, in order. Ready comes after them and is not counted. */
export const WELCOME_STEPS: readonly Exclude<WelcomeStep, 'ready'>[] = ['home', 'tiles', 'where', 'invite'];

/** The name every household got before it could choose one (the sign-up trigger and fetchGroupData). */
export const PLACEHOLDER_HOME_NAME = 'My Group';

/** The household still has the name it was made with, not one a person chose. */
export function isPlaceholderHomeName(name: string | null | undefined): boolean {
  const n = (name ?? '').trim();
  return n === '' || n === PLACEHOLDER_HOME_NAME;
}

/** What the name field starts with: "Guy's home" from the person's first name, else "Our home". */
export function suggestedHomeName(personName: string | null | undefined): string {
  const raw = (personName ?? '').trim();
  // An email address as the display name says nothing about the home.
  const first = raw.includes('@') ? '' : raw.split(/\s+/)[0];
  if (!first) return 'Our home';
  return /s$/i.test(first) ? `${first}' home` : `${first}'s home`;
}

/** The step after `step`, or ready after the last numbered one. */
export function nextWelcomeStep(step: WelcomeStep): WelcomeStep {
  const i = WELCOME_STEPS.indexOf(step as Exclude<WelcomeStep, 'ready'>);
  return i < 0 || i === WELCOME_STEPS.length - 1 ? 'ready' : WELCOME_STEPS[i + 1];
}

/** The step before `step`; the first step has none. */
export function previousWelcomeStep(step: WelcomeStep): WelcomeStep | null {
  if (step === 'ready') return null;
  const i = WELCOME_STEPS.indexOf(step);
  return i > 0 ? WELCOME_STEPS[i - 1] : null;
}

/** Words both apps use in the welcome flow. Hearth copy: no em dashes, no emoji. */
export const WELCOME_COPY = {
  homeTitle: (person: string | null) => (person ? `Welcome to Rooftap, ${person}` : 'Welcome to Rooftap'),
  homeLede: 'Your household lives here: to-dos, food, bills and dates, shared with everyone at home. Four quick steps.',
  homeName: 'What do you call your home?',
  personName: 'Your name',
  tilesTitle: 'What should Rooftap help with?',
  tilesLede: 'Tap a tile to add or remove it. Change them any time in Settings, and anything you turn off keeps its data.',
  whereTitle: 'Where is home?',
  whereLede: 'For the weather on Home, bin night and travel times to events. Only your household sees it.',
  whereField: 'Address or town',
  whereHere: 'Use where I am now',
  whereHereMeta: 'Asks for your location once',
  /** What a home starts with when no address says where it is. */
  whereCountry: (country: string, currency: string) => `Shops, holidays and prices start with ${country}, in ${currency}. An address in another country changes that, and so does Settings.`,
  whereNotFound: "We couldn't find that place. Check it, or skip this for now.",
  inviteTitle: 'Who lives here?',
  inviteLede: (home: string) => `Send this link to the people you live with. They join ${home} in one tap.`,
  inviteLater: 'I will invite them later',
  readyTitle: (home: string) => `${home} is ready`,
  readyLede: 'Here is what to try first. These steps stay on Home for your first two weeks.',
  open: 'Open my home',
  skip: 'Skip',
  notNow: 'Not now',
  next: 'Next',
  back: 'Back',
} as const;

/** A place the server's /api/home-place found (apps/web lib/geocode.ts HomePlace). */
export interface HomePlace {
  lat: number;
  lng: number;
  label: string;
  country: string | null;
}

/** A country's time zones; null where the device can't list them (a phone's Hermes). */
function countryZones(country: string): readonly string[] | null {
  const locale = new Intl.Locale(`und-${country}`) as Intl.Locale & { getTimeZones?: () => string[] | undefined; timeZones?: string[] };
  // `timeZones` is its older name.
  return locale.getTimeZones?.() ?? locale.timeZones ?? null;
}

/**
 * The country the device is in, or null. Its locale says so ("en-AU" gives
 * "AU"), unless its clock runs on another country's time: a browser left in US
 * English in Melbourne is in Australia. A phone's locale follows its region setting.
 */
export function deviceCountry(locale?: string, timeZone?: string): string | null {
  try {
    const device = Intl.DateTimeFormat().resolvedOptions();
    const region = new Intl.Locale(locale ?? device.locale).maximize().region;
    const said = region && /^[A-Z]{2}$/.test(region) ? region : null;
    const zone = timeZone ?? (locale ? undefined : device.timeZone);
    // UTC and the like name no country.
    if (!zone?.includes('/') || zone.startsWith('Etc/')) return said;
    if (said) {
      const zones = countryZones(said);
      if (!zones || zones.includes(zone)) return said;
    }
    return Object.keys(CURRENCY_BY_COUNTRY).find((id) => countryZones(id)?.includes(zone)) ?? said;
  } catch {
    return null;
  }
}

/** Reads /api/home-place's answer; null when it found nothing or the server is too old to have it. */
export function readHomePlace(body: unknown): HomePlace | null {
  const b = body as Partial<HomePlace> | null;
  if (!b || typeof b.lat !== 'number' || typeof b.lng !== 'number') return null;
  return { lat: b.lat, lng: b.lng, label: typeof b.label === 'string' ? b.label : '', country: typeof b.country === 'string' ? b.country : null };
}

/** The query string for /api/home-place. */
export function homePlaceQuery(input: { q: string; country?: string | null } | { lat: number; lng: number }): string {
  const params = new URLSearchParams();
  if ('q' in input) {
    params.set('q', input.q.trim());
    if (input.country) params.set('country', input.country);
  } else {
    params.set('lat', String(input.lat));
    params.set('lng', String(input.lng));
  }
  return `/api/home-place?${params}`;
}
