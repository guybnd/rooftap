// Money formatting with the currency named, safe on the server. currency.ts
// is 'use client' (it holds the household currency store), and Next turns
// every export of a 'use client' module into a client reference, so server
// code that formats money calls formatMoneyIn here, never formatMoney.

// Money reads in the app's English with the currency's own short symbol ("€",
// "£", "₪"), not "EUR 12": en-AU's plain symbol for anything but AUD is the
// ISO code. The household has one currency, so "$" for USD or CAD is not
// ambiguous inside it.
import { MONEY_LOCALE } from './locale';
const LOCALE = MONEY_LOCALE;

// Intl.NumberFormat is expensive to build and formatMoney runs per row.
const formatters = new Map<string, Intl.NumberFormat>();

/** A whole-unit formatter for `currency`, or null if this runtime can't build one. */
export function moneyFormatter(currency: string, fractionDigits = 0): Intl.NumberFormat | null {
  const key = `${currency}:${fractionDigits}`;
  const cached = formatters.get(key);
  if (cached) return cached;
  const base = { style: 'currency', currency, minimumFractionDigits: fractionDigits, maximumFractionDigits: fractionDigits } as const;
  let formatter: Intl.NumberFormat | null = null;
  try {
    formatter = new Intl.NumberFormat(LOCALE, { ...base, currencyDisplay: 'narrowSymbol' });
  } catch {
    // Older ICU builds reject narrowSymbol; the plain symbol is still right.
    try {
      formatter = new Intl.NumberFormat(LOCALE, base);
    } catch {
      formatter = null;
    }
  }
  if (formatter) formatters.set(key, formatter);
  return formatter;
}

/** Minor units as whole units of `currency`: "$1,840", "₪120". */
export function formatMoneyIn(minorUnits: number, currency: string): string {
  const units = minorUnits / 100;
  const formatter = moneyFormatter(currency);
  return formatter ? formatter.format(units) : `${currency} ${Math.round(units)}`;
}
