// Payment helpers for the Costs and Money views: a payment's category, its
// label and which way it went, plus a cost line's dates inside a month. The
// month itself (totals, ghosts, lines) comes from cost-month.ts costMonth.
// Platform-agnostic: both apps' Costs screens read these.

import { addCalendarDays, CATEGORY_META, isOneOff, nextOccurrence, parseLocalDateOnly } from './costs';
import { costCategoryFromUp, shopKey, type SpendingTransaction } from './up-bank';
import type { CostCategory, CostItem } from '../../types';

type CategoryLine = Pick<CostItem, 'category'> & { deleted?: boolean };

/** A payment, as far as its category goes. */
export type PaymentForCategory = Pick<SpendingTransaction, 'category' | 'costItemId'> & {
  /** The payee, for a payment no line holds: it reads like the shop's others. */
  description?: string;
  /** A category picked for this payment alone. */
  costCategory?: CostCategory | null;
};

/**
 * Which category a payment is in: the one rule for the month, Latest, the
 * payment list, a shop's sheet and the Assistant. Its own pick wins, then its
 * cost line's, then the one its shop's other payments are filed in (`shops`,
 * from shopCategories), then the closest fit to the bank's. Null means there
 * is nothing to go on, so the person picks one. A deleted line files nothing.
 */
export function paymentCategory(
  t: PaymentForCategory,
  itemById: ReadonlyMap<string, CategoryLine>,
  shops?: ReadonlyMap<string, CostCategory>,
): CostCategory | null {
  if (t.costCategory) return t.costCategory;
  const line = t.costItemId ? itemById.get(t.costItemId) : undefined;
  if (line && !line.deleted) return line.category;
  return (t.description ? shops?.get(shopKey(t.description)) : undefined) ?? (t.category ? costCategoryFromUp(t.category) : null);
}

/** The category each shop is filed in, from its payments on a cost line in any month. */
export function shopCategories(
  rows: readonly { vendor: string; costItemId: string | null }[],
  itemById: ReadonlyMap<string, CategoryLine>,
): Map<string, CostCategory> {
  const out = new Map<string, CostCategory>();
  for (const r of rows) {
    const line = r.costItemId ? itemById.get(r.costItemId) : undefined;
    if (line && !line.deleted) out.set(shopKey(r.vendor), line.category);
  }
  return out;
}

/** The bill a payment pays: its recurring line, unless it was given a category of its own, which takes it off the bill. */
export function paymentBill<L extends Pick<CostItem, 'cadence'> & { deleted?: boolean }>(
  t: Pick<PaymentForCategory, 'costItemId' | 'costCategory'>,
  itemById: ReadonlyMap<string, L>,
): L | undefined {
  const line = t.costItemId && !t.costCategory ? itemById.get(t.costItemId) : undefined;
  return line && !line.deleted && !isOneOff(line) ? line : undefined;
}

/** A spending payment's category label, or null for money in, transfers and payments with no category. */
export function paymentCategoryLabel(t: { amountCents: number; isTransfer?: boolean }, category: CostCategory | null): string | null {
  if (t.isTransfer || t.amountCents > 0) return null;
  return category ? CATEGORY_META[category]?.label ?? null : null;
}

/** Which way a payment went, for the Money view's filter. */
export type PaymentDirection = 'all' | 'out' | 'in';

export function paymentGoes(t: { amountCents: number }, direction: PaymentDirection): boolean {
  if (direction === 'out') return t.amountCents < 0;
  if (direction === 'in') return t.amountCents > 0;
  return true;
}

/**
 * A line's dates inside [start, end], both local midnights. A one-off with no
 * date and a recurring line with no start date have none here: costMonth
 * shows the first as a row to fix and spreads the second over its months.
 */
export function occurrencesIn(item: CostItem, start: Date, end: Date): Date[] {
  if (!item.start_date) return [];
  if (isOneOff(item)) {
    const d = parseLocalDateOnly(item.start_date);
    return d >= start && d <= end ? [d] : [];
  }
  const out: Date[] = [];
  for (let d = nextOccurrence(item, start); d && d <= end; d = nextOccurrence(item, addCalendarDays(d, 1))) out.push(d);
  return out;
}
