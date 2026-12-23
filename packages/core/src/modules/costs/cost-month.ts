// Costs: one month, worked out one way (Guy's redesign, Oct 22). Every total
// the app shows about a month reads from costMonth: the Costs hero and chart,
// the categories list, Home's Budget space, the weekly digest and the
// Assistant. They can't disagree because nothing else adds money up.
//
// What counts:
// - Payments that came in from a source (a bank connector now, a CSV import
//   later), summed per shop and month on the server (ledgerRows). Money out
//   is spent; money back from a shop takes its category down; other money in
//   is income. A payment counts once, whatever cost line it's filed under.
// - Costs added by hand: a one-off on its date, a recurring one on each of
//   its dates at that date's price. Before today that's spent; after, it's to
//   come. An archived cost counts up to the day it was archived (HOUP-1148).
// - An estimate added by hand (a grocery budget) counts together with what was
//   really spent in its category: the larger of the two (HOUP-1147). Its line
//   holds the rest of the plan.
// - A bill the bank pays counts its own amount in the months before the bank's
//   payments begin, marked as planned (HOUP-1149).
// - In the current month and months ahead: each recurring cost the bank pays
//   that hasn't been paid yet (to come), and what's left of each category's
//   usual shop spend (the last three finished months, the latest counting
//   most).
// A cost line the bank made for a shop (bank_source, one-off) only remembers
// that shop's category: its payments count, its own amount never does.

import { BILL_CATEGORIES, CATEGORY_META, costTargets, isOneOff, EVERYDAY_WEIGHTS, monthlyAmount } from './costs';
import { occurrencesIn, paymentBill, paymentCategory, shopCategories } from './month-spending';
import { shopKey } from './up-bank';
import type { BankTransactionView } from './up-bank';
import type { CostCategory, CostItem } from '../../types';
import { compareStrings } from '../../sort';

/** One shop's payments in one month, from a payment source. Built on the server from the rows the viewer may see. */
export interface LedgerRow {
  /** YYYY-MM, the viewer's local month. */
  month: string;
  /** The payee as the bank shows it. */
  vendor: string;
  /** The cost line these payments are filed under, if any. */
  costItemId: string | null;
  /** The source's own category, for payments not filed under a line. */
  sourceCategory: string | null;
  /** A category picked for these payments alone: wins over the line's, and never teaches the shop's others. */
  category?: CostCategory | null;
  /** Money out, positive cents. */
  outCents: number;
  /** Money in (refunds and income), positive cents. */
  inCents: number;
  /** Payments out. */
  count: number;
  /** The latest payment, an instant. */
  lastAt: string;
  /** Where the payments came from: the connector's `source` ('up', 'csv'). */
  source: string;
}

/** A price a recurring cost takes from a date on. */
export interface CostPriceChange {
  /** YYYY-MM-DD. */
  from: string;
  /** Cents. */
  amount: number;
}

/** A cost's price on a date: its latest price change on or before it, else its amount. */
export function costPriceOn(item: Pick<CostItem, 'amount' | 'price_changes'>, date: Date | null): number {
  if (!date || !item.price_changes?.length) return item.amount;
  let price = item.amount;
  let at = '';
  const day = dayKey(date);
  for (const c of item.price_changes) if (c.from <= day && c.from >= at) {
    price = c.amount;
    at = c.from;
  }
  return price;
}

/** The cost at the price it has on a date, for a figure that reads `amount` (a year's cost, a month's share). */
export function costPricedOn<T extends Pick<CostItem, 'amount' | 'price_changes'>>(item: T, date: Date): T {
  const amount = costPriceOn(item, date);
  return amount === item.amount ? item : { ...item, amount };
}

/**
 * What a cost adds to the days from `start` to `end` (a month): each of its
 * dates, at that date's price. A recurring one with no start date has no days
 * to count, so the month takes its share: a twelfth of a year of it.
 */
export function chargesIn(item: CostItem, start: Date, end: Date): { date: Date | null; cents: number }[] {
  if (item.start_date || isOneOff(item)) return occurrencesIn(item, start, end).map((date) => ({ date, cents: costPriceOn(item, date) }));
  return [{ date: null, cents: Math.round(monthlyAmount(costPricedOn(item, end))) }];
}

/** A cost's price list with a new price from a date on (replacing one on the same date), oldest first. */
export function withPriceChange(changes: readonly CostPriceChange[], from: string, amount: number): CostPriceChange[] {
  return [...changes.filter((c) => c.from !== from), { from, amount }].sort((a, b) => compareStrings(a.from, b.from));
}

export type CostMonthLineKind =
  /** A shop's payments in the month. */
  | 'shop'
  /** A recurring cost: paid, partly paid or due. */
  | 'recurring'
  /** A cost added by hand: a one-off, or one date of a recurring one the bank doesn't pay. */
  | 'cost'
  /** What's left of the category's usual shop spend. */
  | 'usual'
  /** A hand-made estimate the bank's payments replaced: shown, never counted. */
  | 'target';

export interface CostMonthLine {
  kind: CostMonthLineKind;
  key: string;
  name: string;
  paidCents: number;
  toComeCents: number;
  /** Payments behind a shop or recurring line. */
  count: number;
  /** The latest payment (an instant) or the cost's date (YYYY-MM-DD) or due date. */
  date: string | null;
  /** The cost line behind it, when there is one. */
  item?: CostItem;
  /** Where its money came from: a connector's `source` ('up', 'csv'), or 'manual' for a cost added by hand. */
  source: string | null;
  /** The shop's name for a drilldown, for kind 'shop'. */
  vendor?: string;
  /** The source's own category for a shop's payments (Up's), a hint when moving it. */
  sourceCategory?: string | null;
  /** For kind 'shop': nobody has filed it yet, so its category is only the bank's guess (or none). */
  guessed?: boolean;
  /** The category it sits in: a shop has a row in each category its payments are in. */
  category?: CostCategory | null;
  /** A one-off with no date: it belongs to no month, so it shows in this one, uncounted, to be fixed. */
  undated?: boolean;
  /** An estimate's month, when some of it was spent: the line holds what is left of it. */
  planCents?: number;
  /** A bill the bank pays, in a month before its payments begin: the typed amount, not a payment. */
  planned?: boolean;
}

export interface CostMonthCategory {
  /** null: payments with no category yet. */
  category: CostCategory | null;
  paidCents: number;
  toComeCents: number;
  lines: CostMonthLine[];
  /** The month's estimates added by hand, which already count here. */
  planCents?: number;
  /** What was really spent so far, while an estimate still covers it: the row shows the plan and names this. */
  planSpentCents?: number;
}

export interface CostMonth {
  /** YYYY-MM. */
  month: string;
  when: 'past' | 'current' | 'future';
  paidCents: number;
  toComeCents: number;
  /** paid + to come. */
  expectedCents: number;
  /** Money in so far. */
  incomeCents: number;
  /** What income should reach by month end (at least what came in). Null when there's no income at all. */
  incomeExpectedCents: number | null;
  /** Categories with money in the month, biggest first; income is not among them. */
  categories: CostMonthCategory[];
  /** Money in, as its own category. Null when there's none. */
  income: CostMonthCategory | null;
  /** A month before the payments the ledger covers: it holds only lines added by hand, so it is no guide to a usual month. */
  beforeLedger?: boolean;
}

export interface CostMonthInput {
  items: readonly CostItem[];
  /** Imported payments per shop and month (every month the usual-spend average needs). Empty without a source. */
  ledger: readonly LedgerRow[];
  /** YYYY-MM. */
  month: string;
  now?: Date;
  /** Lines a bank rule fits, paid yet or not. */
  linked?: ReadonlySet<string>;
  /** The first whole month the ledger covers (YYYY-MM), null when it covers them all. */
  since?: string | null;
}

const INCOME: CostCategory = 'income';

/** Works out one month. See the file comment for what counts. */
export function costMonth(input: CostMonthInput): CostMonth {
  const { items, ledger, month } = input;
  const now = input.now ?? new Date();
  const currentKey = monthKeyOf(now);
  const when = month < currentKey ? 'past' : month === currentKey ? 'current' : 'future';
  const [y, m] = month.split('-').map(Number);
  const start = new Date(y, m - 1, 1);
  const end = new Date(y, m, 0);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  const hasPassed = (d: Date | null) => when === 'past' || (when === 'current' && (!d || d <= today));

  const live = items.filter((i) => !i.deleted);
  const byId = new Map(live.map((i) => [i.id, i]));
  const linked = new Set<string>(input.linked ?? []);
  for (const r of ledger) if (r.costItemId) linked.add(r.costItemId);
  for (const i of live) if (i.bank_source) linked.add(i.id);
  const targets = costTargets(live);
  /** An archived cost has no dates after the day it was archived. A server without `archived_on` can't say when, so there it never counts. */
  const charges = (item: CostItem) => chargesIn(item, start, end).filter(({ date }) => !item.archived || (date ? dayKey(date) <= item.archived_on! : month <= item.archived_on!.slice(0, 7)));

  const shops = shopCategories(ledger, byId);
  const paymentOf = (r: LedgerRow) => ({ category: r.sourceCategory, costItemId: r.costItemId, costCategory: r.category, description: r.vendor });
  const categoryOf = (r: LedgerRow): CostCategory | null => paymentCategory(paymentOf(r), byId, shops);
  const recurringLine = (r: LedgerRow) => paymentBill(paymentOf(r), byId);

  const cats = new Map<CostCategory | null, CostMonthCategory>();
  const lineIn = (category: CostCategory | null, key: string, make: () => CostMonthLine): CostMonthLine => {
    const c = cats.get(category) ?? { category, paidCents: 0, toComeCents: 0, lines: [] };
    cats.set(category, c);
    let line = c.lines.find((l) => l.key === key);
    if (!line) {
      line = { ...make(), category };
      c.lines.push(line);
    }
    return line;
  };

  // Imported payments.
  const shopPaid: Record<string, number> = {};
  for (const r of ledger) {
    if (r.month !== month) continue;
    const category = categoryOf(r);
    const shop = shopKey(r.vendor);
    // Income is what came in less what went back out; money in from a payer with no category is income too.
    if (category === INCOME || (category === null && r.outCents === 0)) {
      const line = lineIn(INCOME, `in:${shop}`, () => ({ kind: 'shop', key: `in:${shop}`, name: r.vendor, paidCents: 0, toComeCents: 0, count: 0, date: null, source: r.source, vendor: r.vendor }));
      line.paidCents += r.inCents - r.outCents;
      line.count += 1;
      line.date = later(line.date, r.lastAt);
      continue;
    }
    const net = r.outCents - r.inCents;
    if (net === 0) continue;
    // A payment moved on its own leaves its bill: it shows as a shop in its new category.
    const rec = recurringLine(r);
    const key = rec ? `r:${rec.id}` : `s:${shop}`;
    const guessed = !r.category && !r.costItemId && !shops.has(shop);
    const line = lineIn(category, key, () =>
      rec
        ? { kind: 'recurring', key, name: rec.name, paidCents: 0, toComeCents: 0, count: 0, date: null, item: rec, source: r.source }
        : { kind: 'shop', key, name: r.vendor, paidCents: 0, toComeCents: 0, count: 0, date: null, source: r.source, vendor: r.vendor, sourceCategory: r.sourceCategory, item: r.costItemId ? byId.get(r.costItemId) : undefined, guessed },
    );
    if (!guessed) line.guessed = false;
    line.paidCents += net;
    line.count += r.count;
    line.date = later(line.date, r.lastAt);
    if (!rec && category) shopPaid[category] = (shopPaid[category] ?? 0) + net;
  }

  // Estimates wait until their category's own costs are in.
  const plans: CostItem[] = [];
  const spent = new Map<CostCategory, { now: number; ahead: number }>(Object.entries(shopPaid).map(([c, now]) => [c as CostCategory, { now, ahead: 0 }]));
  for (const item of live) {
    if (item.archived && !item.archived_on) continue;
    if (targets.has(item.id)) {
      if (charges(item).length) {
        lineIn(item.category, `t:${item.id}`, () => ({ kind: 'target', key: `t:${item.id}`, name: item.name, paidCents: 0, toComeCents: 0, count: 0, date: null, item, source: 'manual' }));
      }
      continue;
    }
    if (linked.has(item.id)) {
      if (isOneOff(item)) continue;
      const own = charges(item);
      const dates = own.map((c) => c.date);
      const due = own.reduce((s, c) => s + c.cents, 0);
      const key = `r:${item.id}`;
      if (when === 'past') {
        // Before the bank's payments begin it can't say what was paid: the plan stands in, unless one did come through.
        if (!input.since || month >= input.since || due <= 0) continue;
        const last = dates[dates.length - 1];
        const line = lineIn(item.category, key, () => ({ kind: 'recurring', key, name: item.name, paidCents: 0, toComeCents: 0, count: 0, date: last ? dayKey(last) : null, item, source: 'manual' }));
        // The month the payments begin in may miss a weekly bill's first ones: the plan stands in for those.
        const missed = own.slice(0, Math.max(0, own.length - line.count)).reduce((s, c) => s + c.cents, 0);
        if (missed) Object.assign(line, { paidCents: line.paidCents + missed, planned: true });
        continue;
      }
      // The bank pays it: what it should take this month, less what came out.
      if (item.archived) continue;
      const line = lineIn(item.category, key, () => ({ kind: 'recurring', key, name: item.name, paidCents: 0, toComeCents: 0, count: 0, date: null, item, source: 'up' }));
      line.toComeCents = Math.max(0, due - line.paidCents);
      if (line.toComeCents > 0) {
        const next = dates.find((d) => d && d >= today) ?? dates[dates.length - 1] ?? null;
        if (!line.paidCents && next) line.date = dayKey(next);
      }
      continue;
    }
    if (isOneOff(item) && !item.start_date) {
      if (when === 'current' && item.amount > 0) {
        lineIn(item.category, `c:${item.id}:0`, () => ({ kind: 'cost', key: `c:${item.id}:0`, name: item.name, paidCents: 0, toComeCents: 0, count: 0, date: null, item, source: 'manual', undated: true }));
      }
      continue;
    }
    // Money in is no spending an estimate covers: pay that came in besides it counts on its own.
    if (item.is_estimate && !isOneOff(item) && item.category !== INCOME) {
      plans.push(item);
      continue;
    }
    // Added by hand: each date in the month, spent once it's passed.
    charges(item).forEach(({ date: d, cents }, n) => {
      if (cents <= 0) return;
      const passed = hasPassed(d);
      if (isOneOff(item) && !item.is_estimate) {
        const own = spent.get(item.category) ?? { now: 0, ahead: 0 };
        own[passed ? 'now' : 'ahead'] += cents;
        spent.set(item.category, own);
      }
      const key = `c:${item.id}:${n}`;
      lineIn(item.category, key, () => ({
        kind: 'cost',
        key,
        name: item.name,
        paidCents: passed ? cents : 0,
        toComeCents: passed ? 0 : cents,
        count: 0,
        date: d ? dayKey(d) : null,
        item,
        source: 'manual',
      }));
    });
  }

  // An estimate and the spending it was a guess at: the larger of the two.
  const planIn = (category: CostCategory, cents: number): CostMonthCategory => {
    const c = cats.get(category)!;
    c.planCents = (c.planCents ?? 0) + cents;
    return c;
  };
  for (const item of plans) {
    const own = charges(item).filter((c) => c.cents > 0);
    if (!own.length) continue;
    const plan = own.reduce((s, c) => s + c.cents, 0);
    const pool = spent.get(item.category);
    const used = Math.max(0, (pool?.now ?? 0) + (pool?.ahead ?? 0));
    if (!pool || !used) {
      own.forEach(({ date: d, cents }, n) => {
        const key = `c:${item.id}:${n}`;
        const passed = hasPassed(d);
        lineIn(item.category, key, () => ({ kind: 'cost', key, name: item.name, paidCents: passed ? cents : 0, toComeCents: passed ? 0 : cents, count: 0, date: d ? dayKey(d) : null, item, source: 'manual' }));
      });
      planIn(item.category, plan);
      continue;
    }
    const due = own.reduce((s, c) => s + (hasPassed(c.date) ? c.cents : 0), 0);
    const rest = Math.max(0, plan - used);
    const restNow = Math.min(rest, Math.max(0, due - pool.now));
    const key = `c:${item.id}:0`;
    lineIn(item.category, key, () => ({ kind: rest ? 'cost' : 'target', key, name: item.name, paidCents: restNow, toComeCents: rest - restNow, count: 0, date: null, item, source: 'manual', planCents: plan }));
    const c = planIn(item.category, plan);
    if (rest && pool.now > 0) c.planSpentCents = (c.planSpentCents ?? 0) + Math.min(pool.now, plan);
    // A second estimate of the category covers only what is left over.
    const after = Math.max(0, used - plan);
    const ahead = Math.min(pool.ahead, after);
    spent.set(item.category, { now: after - ahead, ahead });
  }

  // Each category's usual shop spend, from finished months the ledger covers. An estimate already says what the category should reach.
  if (when !== 'past' && ledger.length) {
    for (const [category, usual] of Object.entries(usualShopSpend(input, categoryOf, recurringLine, now)) as [CostCategory, number][]) {
      // In a bill category an estimate is one bill's, so the usual spend still counts past it.
      const plan = cats.get(category)?.planCents ?? 0;
      if (plan && !BILL_CATEGORIES.has(category)) continue;
      const left = usual - Math.max(plan, when === 'current' ? (shopPaid[category] ?? 0) : 0);
      if (left <= 0) continue;
      const key = `u:${category}`;
      lineIn(category, key, () => ({ kind: 'usual', key, name: 'Usual spend', paidCents: 0, toComeCents: left, count: 0, date: null, source: null }));
    }
  }

  for (const c of cats.values()) {
    c.paidCents = c.lines.reduce((s, l) => s + l.paidCents, 0);
    c.toComeCents = c.lines.reduce((s, l) => s + l.toComeCents, 0);
    const rank = (l: CostMonthLine) => (l.kind === 'usual' ? 3 : l.kind === 'target' ? 4 : l.paidCents !== 0 ? 0 : 1);
    c.lines.sort((a, b) => rank(a) - rank(b) || b.paidCents + b.toComeCents - (a.paidCents + a.toComeCents) || compareStrings(a.name, b.name));
  }
  const income = cats.get(INCOME) ?? null;
  cats.delete(INCOME);
  const categories = [...cats.values()]
    .filter((c) => c.lines.length)
    .sort((a, b) => (a.category === null ? -1 : b.category === null ? 1 : b.paidCents + b.toComeCents - (a.paidCents + a.toComeCents)));
  const paidCents = categories.reduce((s, c) => s + c.paidCents, 0);
  const toComeCents = categories.reduce((s, c) => s + c.toComeCents, 0);

  const incomeCents = income?.paidCents ?? 0;
  const incomePlanned = income?.toComeCents ?? 0;
  let incomeExpectedCents: number | null = income ? incomeCents + incomePlanned : null;
  if (when !== 'past' && ledger.length) {
    const regular = regularIncomeToCome(input, categoryOf, now);
    if (regular > 0) incomeExpectedCents = (incomeExpectedCents ?? 0) + regular;
  }

  const beforeLedger = ledger.length > 0 && !!input.since && month < input.since;
  return { month, when, paidCents, toComeCents, expectedCents: paidCents + toComeCents, incomeCents, incomeExpectedCents, categories, income, ...(beforeLedger ? { beforeLedger } : {}) };
}

/** The finished months an average looks at, latest first, with their weights. */
function averageMonths(since: string | null | undefined, now: Date): { key: string; weight: number }[] {
  return EVERYDAY_WEIGHTS.map((weight, n) => ({ key: monthKeyOf(new Date(now.getFullYear(), now.getMonth() - 1 - n, 1)), weight })).filter(
    (m) => !since || m.key >= since,
  );
}

function usualShopSpend(
  input: CostMonthInput,
  categoryOf: (r: LedgerRow) => CostCategory | null,
  recurringLine: (r: LedgerRow) => CostItem | undefined,
  now: Date,
): Record<string, number> {
  const months = averageMonths(input.since, now);
  const weights = months.reduce((s, m) => s + m.weight, 0);
  const out: Record<string, number> = {};
  if (!weights) return out;
  const weightOf = new Map(months.map((m) => [m.key, m.weight]));
  for (const r of input.ledger) {
    const w = weightOf.get(r.month);
    if (!w || recurringLine(r)) continue;
    const category = categoryOf(r);
    if (!category || category === INCOME) continue;
    out[category] = (out[category] ?? 0) + w * (r.outCents - r.inCents);
  }
  for (const k of Object.keys(out)) out[k] = Math.max(0, Math.round(out[k] / weights));
  return out;
}

/**
 * Income still expected this month from regular payers only: a payer that
 * paid in at least two of the averaged months is expected again at its
 * typical (median) monthly amount, less what it has paid this month. A one-off
 * deposit (a lump sum moved in from savings, a gift) never sets what a month
 * should bring in.
 */
function regularIncomeToCome(input: CostMonthInput, categoryOf: (r: LedgerRow) => CostCategory | null, now: Date): number {
  const months = new Set(averageMonths(input.since, now).map((m) => m.key));
  if (months.size < 2) return 0;
  const isIncome = (r: LedgerRow) => {
    const category = categoryOf(r);
    return category === INCOME || (category === null && r.outCents === 0 && r.inCents > 0);
  };
  const past = new Map<string, Map<string, number>>();
  const thisMonth = new Map<string, number>();
  for (const r of input.ledger) {
    if (!isIncome(r)) continue;
    const key = shopKey(r.vendor);
    if (r.month === input.month) thisMonth.set(key, (thisMonth.get(key) ?? 0) + r.inCents);
    else if (months.has(r.month)) {
      const byMonth = past.get(key) ?? new Map<string, number>();
      byMonth.set(r.month, (byMonth.get(r.month) ?? 0) + r.inCents);
      past.set(key, byMonth);
    }
  }
  let toCome = 0;
  for (const [key, byMonth] of past) {
    if (byMonth.size < 2) continue;
    const typical = median([...byMonth.values()]);
    toCome += Math.max(0, typical - (thisMonth.get(key) ?? 0));
  }
  return toCome;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

/**
 * Whether a payment is one of those behind a shop's row in the month, so the
 * sheet the row opens lists what its amount adds up: the same shop, in the
 * row's category, and not on a bill. `shops` is shopCategories of the ledger.
 */
export function paymentOnShopRow(
  line: Pick<CostMonthLine, 'vendor' | 'name' | 'category'>,
  t: Pick<BankTransactionView, 'description' | 'category' | 'costItemId' | 'costCategory' | 'isTransfer' | 'hidden' | 'amountCents'>,
  itemById: ReadonlyMap<string, Pick<CostItem, 'category' | 'cadence'> & { deleted?: boolean }>,
  shops: ReadonlyMap<string, CostCategory>,
): boolean {
  if (t.hidden || shopKey(t.description) !== shopKey(line.vendor ?? line.name)) return false;
  // Money that came in from an account outside the view is a transfer, and counts as income.
  if (t.isTransfer && !(line.category === INCOME && t.amountCents > 0)) return false;
  // A row from before rows carried their category lists the whole shop.
  if (line.category === undefined) return true;
  const category = paymentCategory(t, itemById, shops);
  if (line.category === INCOME) return category === INCOME || (category === null && t.amountCents > 0);
  return category === line.category && !paymentBill(t, itemById);
}

/** A run of months, for the chart: each one worked out by costMonth. */
export function costMonths(input: Omit<CostMonthInput, 'month'>, months: readonly string[]): CostMonth[] {
  return months.map((month) => costMonth({ ...input, month }));
}

/** The YYYY-MM keys of `count` months starting `offset` months from `now`'s. */
export function monthKeys(now: Date, offset: number, count: number): string[] {
  return Array.from({ length: count }, (_, k) => monthKeyOf(new Date(now.getFullYear(), now.getMonth() + offset + k, 1)));
}

/** A category's label, or "Pick a category" for payments without one. */
export function costCategoryLabel(category: CostCategory | null): string {
  return category ? CATEGORY_META[category].label : 'Pick a category';
}

function later(a: string | null, b: string): string {
  return !a || b > a ? b : a;
}

function monthKeyOf(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function dayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}


/** HOUP-894: the cost lines behind a month's rows (not shops), once each, for their comment lines. */
export function costLineItemIds(month: Pick<CostMonth, 'categories' | 'income'>): string[] {
  const ids = new Set<string>();
  for (const c of [...month.categories, ...(month.income ? [month.income] : [])]) {
    for (const l of c.lines) if (l.item && l.kind !== 'shop') ids.add(l.item.id);
  }
  return [...ids].sort();
}
