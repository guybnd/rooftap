// Money formatting with the currency named, safe on the server. currency.ts
// is 'use client' (it holds the household currency store), and Next turns
// every export of a 'use client' module into a client reference, so server
// code that formats money calls formatMoneyIn here, never formatMoney.

// Money reads in the app's English with the currency's own short symbol ("€",
// "£", "₪"), not "EUR 12": en-AU's plain symbol for anything but AUD is the
// ISO code. The household has one currency, so "$" for USD or CAD is not
// ambiguous inside it.
import { MONEY_LOCALE } from './locale';
import { CURRENCY_BY_COUNTRY } from './region/currency-by-country';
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

/** Minor units to the cent, and without cents when there are none: "$186.40", "$40". */
export function formatExactIn(minorUnits: number, currency: string): string {
  const digits = minorUnits % 100 === 0 ? 0 : 2;
  const formatter = moneyFormatter(currency, digits);
  return formatter ? formatter.format(minorUnits / 100) : `${(minorUnits / 100).toFixed(digits)} ${currency}`;
}

// Digits grouped by spaces or apostrophes ("1 799,00", "1'799.00"), else digits with any dots and commas between them.
const AMOUNT_TEXT = /\d{1,3}(?:[\s'\u2019]\d{3})+(?!\d)(?:[.,]\d+)?|[.,]?\d+(?:[.,]\d+)*/;

/**
 * Currencies written with a decimal comma where they are used: there "1.799"
 * is one thousand seven hundred and ninety-nine. Everywhere else a lone dot is
 * a decimal one, also before three digits ("$12.995", "KWD 1.250").
 */
const DECIMAL_COMMA = new Set(
  (
    'ALL AMD AOA ARS AZN BAM BGN BOB BRL BYN CLP COP CRC CVE CZK DKK DZD EUR GEL HUF IDR ISK KZT MAD MDL ' +
    'MKD MZN NOK PLN PYG RON RSD RUB SEK TRY UAH UYU UZS VES VND XAF XOF XPF'
  ).split(' '),
);
const CURRENCY_CODES = new Set(Object.values(CURRENCY_BY_COUNTRY));
/** Signs that name one currency. "$" doesn't. */
const CURRENCY_SIGNS: Record<string, string> = { '€': 'EUR', '£': 'GBP', '₪': 'ILS', '₹': 'INR', '₺': 'TRY', '₫': 'VND', '₽': 'RUB', '₴': 'UAH', R$: 'BRL', 'zł': 'PLN' };

/** The currency written right before or after an amount, if any. */
function writtenCurrency(before: string, after: string): string | null {
  const beside = [/([A-Z]{3}|R\$|\p{Sc})\s*$/u.exec(before)?.[1], /^\s*([A-Z]{3}\b|zł|\p{Sc})/u.exec(after)?.[1]];
  for (const mark of beside) {
    if (mark && CURRENCY_CODES.has(mark)) return mark;
    if (mark && CURRENCY_SIGNS[mark]) return CURRENCY_SIGNS[mark];
  }
  return null;
}

/**
 * The first amount in a text, whichever way its marks are used: "1,799.00",
 * "1.799,00", "1 799,00" and "1799" are one number. With both marks the last
 * is the decimal one. A single mark is a decimal one ("12,50") unless exactly
 * three digits follow it, as in a price in thousands: "1,799" always is one,
 * "1.799" only where the currency is written with a decimal comma. `currency`
 * is the one the amount is in when the text doesn't say.
 */
export function readAmount(text: string, currency: string): number | null {
  const found = AMOUNT_TEXT.exec(text);
  if (!found) return null;
  let digits = found[0].replace(/[\s'\u2019]/g, '');
  // "Rs.500": the dot belongs to the word before it.
  if (/^[.,]/.test(digits) && /[a-z]$/i.test(text.slice(0, found.index))) digits = digits.slice(1);
  const last = Math.max(digits.lastIndexOf('.'), digits.lastIndexOf(','));
  if (last >= 0) {
    const whole = digits.slice(0, last);
    const rest = digits.slice(last + 1);
    const mark = digits[last];
    const bothMarks = /[.,]/.test(whole.split(mark).join(''));
    const loneDot = mark === '.' && !whole.includes('.');
    const groups = () => !loneDot || DECIMAL_COMMA.has(writtenCurrency(text.slice(0, found.index), text.slice(found.index + found[0].length)) ?? currency);
    const grouped = found[0] === digits && !bothMarks && rest.length === 3 && /^[1-9]\d{0,2}([.,]\d{2,3})*$/.test(whole) && groups();
    digits = grouped ? whole.replace(/[.,]/g, '') + rest : `${whole.replace(/[.,]/g, '')}.${rest}`;
  }
  const n = Number(digits);
  return Number.isFinite(n) ? n : null;
}
