// Dates and number formats in one place (HOUP-866, gateway audit). Every
// screen, core helper and server message that turns a date into words asks
// this module for its locale, so a change of locale rule (follow the
// household's region, add a language) changes one file.
//
// Today the app shows two house styles, and they stay as they are: most labels
// read "Mon, Dec 11" (style 'us'), and some money and bins labels read
// "11 Dec" (style 'au'). displayLocale() is the one switch that would move every
// label to the household's region once that is decided; until then appLocale() only
// reports what the region would pick.
//
// Day keys: a person's "today" is their local day, so a YYYY-MM-DD for a
// date they see comes from date-utils todayISO / toISODate. utcDayKey is
// only for arithmetic that is anchored in UTC on purpose (adding days to a
// plain date string) and for server keys. locale-gateway.test.ts fails a
// locale string or a toISOString().slice(0, 10) anywhere else.

// Matches region DEFAULT_REGION (locale.test.ts checks it). Not imported,
// because region/au.ts imports MONEY_LOCALE from here.
const DEFAULT_REGION = 'AU';

/** The house styles the app shows today. */
export type DisplayStyle = 'us' | 'au';

const STYLE_LOCALES: Record<DisplayStyle, string> = { us: 'en-US', au: 'en-AU' };

/**
 * Money reads in the app's English with the currency's own short symbol
 * ("€", "₪"); en-AU gives the plain symbol for every currency (money-formatter.ts).
 */
export const MONEY_LOCALE = 'en-AU';

/** For parsing Intl parts and checking time zones: never shown, never follows the region. */
export const MACHINE_LOCALE = 'en-US';

/** The locale a household's region would pick: "AU" gives "en-AU". Unknown or malformed regions give the default region's. */
export function appLocale(region?: string | null): string {
  const id = region?.trim().toUpperCase();
  return `en-${id && /^[A-Z]{2}$/.test(id) ? id : DEFAULT_REGION}`;
}

/**
 * The locale for a shown label in the given house style. Making labels follow
 * the household's region (appLocale) is a change here only, and a visible one
 * ("11 Dec" instead of "Dec 11" in Australia), so it waits for a product call.
 */
export function displayLocale(style: DisplayStyle = 'us'): string {
  return STYLE_LOCALES[style];
}

/** A date as words ("Mon, Dec 11"). */
export function formatDate(date: Date, options: Intl.DateTimeFormatOptions, style: DisplayStyle = 'us'): string {
  return date.toLocaleDateString(displayLocale(style), options);
}

/** A time of day ("3:30 PM"). */
export function formatTime(date: Date, options: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit' }, style: DisplayStyle = 'us'): string {
  return date.toLocaleTimeString(displayLocale(style), options);
}

/** A date and time together, or a month name from toLocaleString. */
export function formatDateTime(date: Date, options: Intl.DateTimeFormatOptions, style: DisplayStyle = 'us'): string {
  return date.toLocaleString(displayLocale(style), options);
}

/** A reusable formatter, for labels built in a loop or with formatToParts. */
export function dateTimeFormat(options: Intl.DateTimeFormatOptions, style: DisplayStyle = 'us'): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat(displayLocale(style), options);
}

/** A whole number with grouping ("1,234"). */
export function formatNumber(value: number, options?: Intl.NumberFormatOptions, style: DisplayStyle = 'us'): string {
  return value.toLocaleString(displayLocale(style), options);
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
