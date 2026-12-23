// Money as people read it, in the household's currency. Every module formats
// amounts, so this lives outside any one module's folder. Server code calls
// formatMoneyIn (money-formatter.ts) instead: the household currency here comes
// from a 'use client' store.

import { getHouseholdCurrency } from './currency';
import { formatMoneyIn, moneyFormatter, readAmount } from './money-formatter';

/**
 * Format minor units as whole currency units, in the household's currency
 * (currency.ts) unless `currency` is given.
 */
export function formatMoney(minorUnits: number, { currency = getHouseholdCurrency() }: { currency?: string } = {}): string {
  return formatMoneyIn(minorUnits, currency);
}

/** One bill's amount as it is printed on it: "$186.40", and "$40" with no cents. */
export function formatBill(minorUnits: number): string {
  const currency = getHouseholdCurrency();
  const exact = minorUnits % 100 === 0 ? null : moneyFormatter(currency, 2);
  return exact ? exact.format(minorUnits / 100) : formatMoneyIn(minorUnits, currency);
}

/** Parses a typed amount ("1,799", "$1799.95", "12,50") into dollars; null when blank or not an amount. */
export function parseDollarsInput(raw: string): number | null {
  return readAmount(raw, getHouseholdCurrency());
}

/** `parseDollarsInput` for a column that holds whole dollars. */
export function parseWholeDollarsInput(raw: string): number | null {
  const dollars = parseDollarsInput(raw);
  return dollars == null ? null : Math.round(dollars);
}

/** Parses a typed price into cents; null when blank, zero or not a price. */
export function parsePriceInput(raw: string): number | null {
  const dollars = parseDollarsInput(raw);
  return dollars ? Math.round(dollars * 100) : null;
}

/**
 * Whether a shown figure is money ("$2,921", "₪40", "12 €"): a currency
 * sign next to a digit. Marker sketch keeps money in the straight heading
 * face with no highlighter (Hearth section 10.4).
 */
export function isMoneyText(value: unknown): boolean {
  return typeof value === 'string' && /\p{Sc}\s?\d|\d\s?\p{Sc}/u.test(value);
}
