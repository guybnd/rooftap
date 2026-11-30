// Money as people read it, in the household's currency. Every module formats
// amounts, so this lives outside any one module's folder. Server code calls
// formatMoneyIn (money-formatter.ts) instead: the household currency here comes
// from a 'use client' store.

import { getHouseholdCurrency } from './currency';
import { formatMoneyIn } from './money-formatter';

/**
 * Format minor units as whole currency units, in the household's currency
 * (currency.ts) unless `currency` is given.
 */
export function formatMoney(minorUnits: number, { currency = getHouseholdCurrency() }: { currency?: string } = {}): string {
  return formatMoneyIn(minorUnits, currency);
}
