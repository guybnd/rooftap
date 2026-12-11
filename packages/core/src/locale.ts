// Dates and number formats in one place (HOUP-866, gateway audit). Every
// screen, core helper and server message that turns a date into words asks
// this module for its locale, so a change of locale rule changes one file.
//
// Shown dates follow the household's region (HOUP-896): an Australian home
// reads "11 Dec", a US home "Dec 11". Each platform's DataCacheProvider calls
// setAppLocaleRegion with the group's region (and with its cold-boot snapshot
// first), like the currency store, so call sites need no region threaded in.
// Labels drawn before any group is known use the default region. Server code
// never sets it, since one server process serves many households: a server
// label passes the household's region to displayLocale(region) where it has
// it, and gets the default region otherwise.
//
// Day keys: a person's "today" is their local day, so a YYYY-MM-DD for a
// date they see comes from date-utils todayISO / toISODate. utcDayKey is
// only for arithmetic that is anchored in UTC on purpose (adding days to a
// plain date string) and for server keys. locale-gateway.test.ts fails a
// locale string or a toISOString().slice(0, 10) anywhere else.

// Matches region DEFAULT_REGION (locale.test.ts checks it). Not imported,
// because region/au.ts imports MONEY_LOCALE from here.
const DEFAULT_REGION = 'AU';

/**
 * Money reads in the app's English with the currency's own short symbol
 * ("€", "₪"); en-AU gives the plain symbol for every currency (money-formatter.ts).
 * It does not follow the region.
 */
export const MONEY_LOCALE = 'en-AU';

/** For parsing Intl parts and checking time zones: never shown, never follows the region. */
export const MACHINE_LOCALE = 'en-US';

/** The locale a household's region picks: "AU" gives "en-AU". Unknown or malformed regions give the default region's. */
export function appLocale(region?: string | null): string {
  const id = region?.trim().toUpperCase();
  return `en-${id && /^[A-Z]{2}$/.test(id) ? id : DEFAULT_REGION}`;
}

let currentLocale = appLocale(null);

/**
 * Set the household's region for every shown label on this device.
 * DataCacheProvider calls it while it renders, so the screens rendering under
 * it in the same pass already use the new region. Client only.
 */
export function setAppLocaleRegion(region: string | null | undefined): void {
  currentLocale = appLocale(region);
}

/**
 * The locale for a shown label: the given household region's, else the
 * region this device's household set (setAppLocaleRegion), else the default.
 */
export function displayLocale(region?: string | null): string {
  return region ? appLocale(region) : currentLocale;
}

/** A date as words ("Mon, 11 Dec" in Australia). */
export function formatDate(date: Date, options: Intl.DateTimeFormatOptions): string {
  return date.toLocaleDateString(displayLocale(), options);
}

/** A time of day ("3:30 pm" in Australia). */
export function formatTime(date: Date, options: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit' }): string {
  return date.toLocaleTimeString(displayLocale(), options);
}

/** A date and time together, or a month name from toLocaleString. */
export function formatDateTime(date: Date, options: Intl.DateTimeFormatOptions): string {
  return date.toLocaleString(displayLocale(), options);
}

/** A reusable formatter, for labels built in a loop or with formatToParts. */
export function dateTimeFormat(options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat(displayLocale(), options);
}

/** A whole number with grouping ("1,234"). */
export function formatNumber(value: number, options?: Intl.NumberFormatOptions): string {
  return value.toLocaleString(displayLocale(), options);
}

/** A Date's UTC day as YYYY-MM-DD: for UTC-anchored date arithmetic and server keys only. */
export function utcDayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * The date (YYYY-MM-DD) and 24-hour time (HH:MM) that a clock in `timeZone`
 * shows at `at`. The one place that reads Intl parts for a zone.
 */
export function zonedDateTime(at: Date, timeZone: string): { date: string; time: string } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat(MACHINE_LOCALE, { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}
