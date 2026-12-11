// Insurance dashboard (Guy's pick 2026-12-04, "Analyst desk" with the cover
// map): headline numbers, what leaves the account each month, every policy's
// term on a 12-month timeline, a cover map of people and places against what
// can go wrong, and a table with change, excess and best quote.
//
// Every number comes from fields a policy already has. Money never adds
// across currencies: each total is a list, the household's currency first.
// Pure helpers, shared by both apps' screens.
import type { ScreenPanel } from '../../screen-panels';
import { addDaysISO, todayISO } from '../../date-utils';
import { formatMoneyIn } from '../../money-formatter';
import { compareStrings } from '../../sort';
import {
  activePolicies,
  bestQuote,
  countryName,
  daysToRenewal,
  INSURANCE_KIND_META,
  nextRenewal,
  policyCurrency,
  renewalChange,
  sortPolicies,
  yearlyCents,
  type InsuranceKind,
  type InsurancePolicy,
} from './insurance';
import { displayLocale } from '../../locale';

export interface MoneyTotal {
  currency: string;
  cents: number;
}

/** Adds amounts per currency, the household's currency first, zeros dropped. */
function totals(entries: readonly MoneyTotal[], home: string): MoneyTotal[] {
  const by = new Map<string, number>();
  for (const e of entries) if (e.cents) by.set(e.currency, (by.get(e.currency) ?? 0) + e.cents);
  return [...by.entries()]
    .map(([currency, cents]) => ({ currency, cents }))
    .sort((a, b) => (a.currency === home ? -1 : b.currency === home ? 1 : compareStrings(a.currency, b.currency)));
}

/** "A$561 · ₪365"; null when empty. */
export function moneyList(list: readonly MoneyTotal[]): string | null {
  return list.length ? list.map((t) => formatMoneyIn(t.cents, t.currency)).join(' · ') : null;
}

/** The yearly price the household is about to pay: the renewal letter's when known. */
function comingYearly(p: InsurancePolicy): number {
  return yearlyCents({ premium_cents: p.renewal_premium_cents ?? p.premium_cents, premium_period: p.premium_period });
}

// ── Headline numbers ─────────────────────────────────────────────────────

export interface InsuranceKpis {
  /** A year of premiums divided by twelve, per currency. */
  perMonth: MoneyTotal[];
  /** Renewal letters against today's prices, in the household's currency. Null with no letters. */
  priceChange: { percent: number; letters: number } | null;
  /** Every excess added up: what a bad year could cost on top of the premiums. */
  excess: MoneyTotal[];
  excessPolicies: number;
  /** What the cheapest logged quotes would save in a year, per currency. */
  couldSave: MoneyTotal[];
  cheaperQuotes: number;
}

export function insuranceKpis(rows: readonly InsurancePolicy[], home: string): InsuranceKpis {
  const live = activePolicies(rows);
  const perMonth = totals(
    live.map((p) => ({ currency: policyCurrency(p, home), cents: Math.round(yearlyCents(p) / 12) })),
    home,
  );
  const letters = live.filter((p) => policyCurrency(p, home) === home && renewalChange(p, home));
  const before = letters.reduce((s, p) => s + yearlyCents(p), 0);
  const after = letters.reduce((s, p) => s + comingYearly(p), 0);
  const priceChange = letters.length && before ? { percent: Math.round(((after - before) / before) * 1000) / 10, letters: letters.length } : null;
  const withExcess = live.filter((p) => (p.excess_cents ?? 0) > 0);
  const excess = totals(
    withExcess.map((p) => ({ currency: policyCurrency(p, home), cents: p.excess_cents ?? 0 })),
    home,
  );
  const savings = live
    .map((p) => {
      const best = bestQuote(p);
      if (!best) return null;
      const saved = comingYearly(p) - yearlyCents({ premium_cents: best.cents, premium_period: p.premium_period });
      return saved > 0 ? { currency: policyCurrency(p, home), cents: saved } : null;
    })
    .filter((s): s is MoneyTotal => !!s);
  return { perMonth, priceChange, excess, excessPolicies: withExcess.length, couldSave: totals(savings, home), cheaperQuotes: savings.length };
}

/** "+8.9%", "-2%", "0%". */
export function percentLabel(percent: number): string {
  const abs = Math.abs(percent);
  const n = abs >= 10 ? Math.round(abs) : Math.round(abs * 10) / 10;
  return `${percent > 0 ? '+' : percent < 0 ? '-' : ''}${n}%`;
}

// ── What leaves the account each month ──────────────────────────────────

export interface OutgoingMonth {
  /** YYYY-MM. */
  month: string;
  /** "D", "J", ... */
  initial: string;
  /** "Dec", "Jan", ... */
  name: string;
  cents: number;
  /** The month of the next renewal. */
  next: boolean;
}

/**
 * Twelve months from this one, in the household's currency: a yearly premium
 * in its renewal month (at the renewal letter's price when known), anything
 * paid more often spread over every month. A policy in another currency
 * counts here only through what it takes from the household's account
 * (costs_cents), the same amount Costs uses.
 */
export function monthlyOutgoings(rows: readonly InsurancePolicy[], home: string, today: string = todayISO()): { months: OutgoingMonth[]; usualCents: number; peakCents: number } {
  const [y, m] = today.split('-').map(Number);
  const months: OutgoingMonth[] = [];
  for (let i = 0; i < 12; i++) {
    const d = new Date(Date.UTC(y, m - 1 + i, 1));
    months.push({
      month: d.toISOString().slice(0, 7),
      initial: d.toLocaleDateString(displayLocale('us'), { month: 'narrow', timeZone: 'UTC' }),
      name: d.toLocaleDateString(displayLocale('us'), { month: 'short', timeZone: 'UTC' }),
      cents: 0,
      next: false,
    });
  }
  let usual = 0;
  for (const p of activePolicies(rows)) {
    const ownCurrency = policyCurrency(p, home) === home;
    const per = ownCurrency ? (p.renewal_premium_cents ?? p.premium_cents) : p.costs_cents;
    if (!per) continue;
    if (p.premium_period === 'year') {
      if (!p.renews_on) {
        usual += Math.round(per / 12);
        continue;
      }
      const slot = months.find((r) => r.month.slice(5, 7) === p.renews_on!.slice(5, 7));
      if (slot) slot.cents += per;
    } else {
      usual += Math.round(yearlyCents({ premium_cents: per, premium_period: p.premium_period }) / 12);
    }
  }
  for (const r of months) r.cents += usual;
  const next = nextRenewal(rows, today);
  if (next?.renews_on) {
    const slot = months.find((r) => r.month.slice(5, 7) === next.renews_on!.slice(5, 7));
    if (slot) slot.next = true;
  }
  return { months, usualCents: usual, peakCents: Math.max(0, ...months.map((r) => r.cents)) };
}

// ── Timeline ─────────────────────────────────────────────────────────────

export interface TimelineRow {
  policy: InsurancePolicy;
  /** Where the bar ends, 0 to 100 across the next 12 months. */
  endPct: number;
  /** Where the renewal or end mark sits; null with no date in the year. */
  markPct: number | null;
  /** "Jul 31", "ends Jan 31", "ongoing", "no date". */
  label: string;
  /** The next renewal (drawn in the interactive colour). */
  next: boolean;
}

const YEAR_DAYS = 365;

/** Each held policy's term over the next 12 months, soonest renewal first. */
export function policyTimeline(rows: readonly InsurancePolicy[], today: string = todayISO()): TimelineRow[] {
  const next = nextRenewal(rows, today);
  const end = addDaysISO(today, YEAR_DAYS);
  return sortPolicies(activePolicies(rows)).map((p) => {
    const days = daysToRenewal(p, today);
    const dated = days != null && p.renews_on! <= end;
    const pct = dated ? Math.max(0, Math.min(100, Math.round((Math.max(days!, 0) / YEAR_DAYS) * 1000) / 10)) : null;
    const day = p.renews_on ? shortDay(p.renews_on) : null;
    const label = p.status === 'cancelling' ? (day ? `ends ${day}` : 'ending') : dated ? day! : p.renews_on ? day! : p.premium_period === 'year' ? 'no date' : 'ongoing';
    return { policy: p, endPct: p.status === 'cancelling' && pct != null ? pct : pct ?? 100, markPct: pct, label, next: next?.id === p.id };
  });
}

function shortDay(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString(displayLocale('us'), { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

// ── Cover map ────────────────────────────────────────────────────────────

export type CoverColumnId = 'health' | 'life' | 'income' | 'travel' | 'building' | 'contents' | 'car';

export const COVER_COLUMNS: readonly { id: CoverColumnId; label: string; addKind: InsuranceKind }[] = [
  { id: 'health', label: 'Health', addKind: 'health' },
  { id: 'life', label: 'Life', addKind: 'life' },
  { id: 'income', label: 'Income', addKind: 'income' },
  { id: 'travel', label: 'Travel', addKind: 'travel' },
  { id: 'building', label: 'Building', addKind: 'home' },
  { id: 'contents', label: 'Contents', addKind: 'contents' },
  { id: 'car', label: 'Car', addKind: 'car' },
];

const PERSON_COLUMNS: readonly CoverColumnId[] = ['health', 'life', 'income', 'travel'];

const COLUMN_KINDS: Record<CoverColumnId, readonly InsuranceKind[]> = {
  health: ['health', 'supplementary_health'],
  life: ['life', 'mortgage_life', 'pension_cover'],
  income: ['income', 'disability'],
  travel: ['travel'],
  building: ['home', 'home_contents', 'landlord'],
  contents: ['contents', 'renters', 'home_contents'],
  car: ['car'],
};

/** The suggestion id that, when skipped ("Not for us"), turns a column's empty cells from gaps into "not needed". */
const COLUMN_SKIP: Partial<Record<CoverColumnId, InsuranceKind[]>> = {
  health: ['health'],
  life: ['life'],
  income: ['life'],
  building: ['home_contents'],
  contents: ['home_contents'],
  car: ['car'],
};

export type CoverCellState = 'on' | 'check' | 'ending' | 'gap' | 'none';

export interface CoverCell {
  column: CoverColumnId;
  state: CoverCellState;
  /** The policies in the cell, the first one opens on tap. */
  policies: InsurancePolicy[];
  /** The insurer, or the title without one. */
  label: string | null;
}

export interface CoverMapRow {
  key: string;
  label: string;
  sub: string | null;
  cells: CoverCell[];
}

export interface CoverMapSection {
  /** "People" or "Places". */
  title: string;
  columns: (typeof COVER_COLUMNS)[number][];
  rows: CoverMapRow[];
}

export interface CoverMap {
  columns: typeof COVER_COLUMNS;
  rows: CoverMapRow[];
  /** People against their covers, places against theirs: each narrow enough for a phone. */
  sections: CoverMapSection[];
  /** Cells with cover, and cells that could have it (cover plus gaps). */
  filled: number;
  total: number;
  /** Column labels with at least one gap. */
  gapLabels: string[];
}

function cellFor(column: CoverColumnId, policies: InsurancePolicy[], gapAllowed: boolean): CoverCell {
  if (!policies.length) return { column, state: gapAllowed ? 'gap' : 'none', policies, label: null };
  const first = policies[0];
  const state: CoverCellState = policies.some((p) => p.status === 'active') ? 'on' : first.status === 'to_check' ? 'check' : 'ending';
  return { column, state, policies, label: first.provider || first.title };
}

/**
 * People (each household member) and places (homes per country, cars) against
 * what can go wrong. A person's cell holds the policies that cover them; a
 * policy that names nobody covers everyone. Empty cells are gaps unless the
 * household said the cover is not for them, or the cell does not apply.
 */
export function coverMap(
  rows: readonly InsurancePolicy[],
  members: readonly { id: string; name: string }[],
  region?: string | null,
): CoverMap {
  const live = activePolicies(rows);
  const skipped = new Set(rows.filter((p) => !p.deleted && p.status === 'skipped').map((p) => p.kind));
  const gapOk = (c: CoverColumnId) => !(COLUMN_SKIP[c] ?? []).some((k) => skipped.has(k));
  const of = (c: CoverColumnId) => live.filter((p) => COLUMN_KINDS[c].includes(p.kind));
  const home = (region ?? '').toUpperCase();
  const out: CoverMapRow[] = [];

  for (const m of members) {
    const countries = new Set(
      live.filter((p) => PERSON_COLUMNS.some((c) => COLUMN_KINDS[c].includes(p.kind)) && covers(p, m.id)).map((p) => p.country ?? home),
    );
    out.push({
      key: `person:${m.id}`,
      label: m.name,
      sub: countries.size > 1 ? [...countries].filter(Boolean).sort().join(' and ') : null,
      cells: COVER_COLUMNS.map((c) =>
        PERSON_COLUMNS.includes(c.id) ? cellFor(c.id, of(c.id).filter((p) => covers(p, m.id)), gapOk(c.id)) : { column: c.id, state: 'none', policies: [], label: null },
      ),
    });
  }

  // Homes: one row per country a home policy is in, or one row to fill.
  const homePolicies = live.filter((p) => COLUMN_KINDS.building.includes(p.kind) || COLUMN_KINDS.contents.includes(p.kind));
  const homeCountries = [...new Set(homePolicies.map((p) => p.country ?? home))];
  const many = homeCountries.length > 1;
  for (const country of homeCountries.length ? homeCountries : [home]) {
    const here = homePolicies.filter((p) => (p.country ?? home) === country);
    const renting = here.some((p) => p.kind === 'renters');
    out.push({
      key: `home:${country}`,
      label: 'Home',
      sub: many && country ? countryName(country) : null,
      cells: COVER_COLUMNS.map((c) => {
        if (c.id === 'building') return cellFor('building', here.filter((p) => COLUMN_KINDS.building.includes(p.kind)), gapOk('building') && !renting);
        if (c.id === 'contents') return cellFor('contents', here.filter((p) => COLUMN_KINDS.contents.includes(p.kind)), gapOk('contents'));
        return { column: c.id, state: 'none', policies: [], label: null };
      }),
    });
  }

  // Cars: one row per car policy, or one row to fill.
  const cars = of('car');
  for (const car of cars.length ? cars : [null]) {
    out.push({
      key: car ? `car:${car.id}` : 'car',
      label: car && cars.length > 1 ? car.title : 'Car',
      sub: null,
      cells: COVER_COLUMNS.map((c) => (c.id === 'car' ? cellFor('car', car ? [car] : [], gapOk('car')) : { column: c.id, state: 'none', policies: [], label: null })),
    });
  }

  let filled = 0;
  let total = 0;
  const gapCols = new Set<CoverColumnId>();
  for (const r of out)
    for (const cell of r.cells) {
      if (cell.state === 'none') continue;
      total++;
      if (cell.state === 'gap') gapCols.add(cell.column);
      else filled++;
    }
  const people = out.filter((r) => r.key.startsWith('person:'));
  const places = out.filter((r) => !r.key.startsWith('person:'));
  const section = (title: string, ids: readonly CoverColumnId[], list: CoverMapRow[]): CoverMapSection => ({
    title,
    columns: COVER_COLUMNS.filter((c) => ids.includes(c.id)),
    rows: list.map((r) => ({ ...r, cells: r.cells.filter((c) => ids.includes(c.column)) })),
  });
  const sections = [
    ...(people.length ? [section('People', PERSON_COLUMNS, people)] : []),
    section('Places', ['building', 'contents', 'car'], places),
  ];
  return { columns: COVER_COLUMNS, rows: out, sections, filled, total, gapLabels: COVER_COLUMNS.filter((c) => gapCols.has(c.id)).map((c) => c.label) };
}

function covers(p: InsurancePolicy, userId: string): boolean {
  const ids = p.covered_user_ids ?? [];
  return ids.length === 0 || ids.includes(userId);
}

/** "6 of 9 covered"; with gaps, "3 gaps: Life, Income, Travel". */
export function coverSummary(map: CoverMap): { value: string; caption: string } {
  const gaps = map.total - map.filled;
  return {
    value: `${map.filled} of ${map.total}`,
    caption: gaps ? `${gaps === 1 ? '1 gap' : `${gaps} gaps`}: ${map.gapLabels.join(', ')}` : 'No gaps',
  };
}

// ── Table ────────────────────────────────────────────────────────────────

export interface PolicyTableRow {
  policy: InsurancePolicy;
  kindLabel: string;
  /** Covers a person rather than a place or a thing. */
  personal: boolean;
  currency: string;
  yearlyCents: number;
  /** The renewal letter against today, in percent; null without a letter. */
  changePercent: number | null;
  excessCents: number | null;
  /** The cheapest quote over a year, when it beats what the household is about to pay. */
  bestQuote: { provider: string; yearlyCents: number } | null;
  renewsLabel: string;
  /** Days to renewal for sorting; null with no date. */
  days: number | null;
}

export interface PolicyTableGroup {
  currency: string;
  /** "Australia" when the policies share one country, else the currency code. */
  label: string;
  rows: PolicyTableRow[];
  yearlyCents: number;
  excessCents: number;
  savingCents: number;
}

export type PolicySortKey = 'renews' | 'title' | 'yearly' | 'change' | 'excess';

/** Held policies grouped per currency (the household's first), each group sorted, with subtotals. */
export function policyTable(rows: readonly InsurancePolicy[], home: string, sort: PolicySortKey = 'renews', region?: string | null, today: string = todayISO()): PolicyTableGroup[] {
  const live = activePolicies(rows);
  const byCurrency = new Map<string, PolicyTableRow[]>();
  for (const p of sortPolicies(live)) {
    const currency = policyCurrency(p, home);
    const best = bestQuote(p);
    const bestYearly = best ? yearlyCents({ premium_cents: best.cents, premium_period: p.premium_period }) : null;
    const days = daysToRenewal(p, today);
    const row: PolicyTableRow = {
      policy: p,
      kindLabel: INSURANCE_KIND_META[p.kind]?.label ?? 'Other',
      personal: PERSON_COLUMNS.some((c) => COLUMN_KINDS[c].includes(p.kind)),
      currency,
      yearlyCents: yearlyCents(p),
      changePercent: renewalChange(p, home)?.percent ?? null,
      excessCents: p.excess_cents ?? null,
      bestQuote: best && bestYearly != null && bestYearly < comingYearly(p) ? { provider: best.provider, yearlyCents: bestYearly } : null,
      renewsLabel: p.status === 'cancelling' ? (p.renews_on ? `ends ${shortDay(p.renews_on)}` : 'ending') : p.renews_on ? shortDay(p.renews_on) : p.premium_period === 'year' ? 'not set' : 'ongoing',
      days,
    };
    byCurrency.set(currency, [...(byCurrency.get(currency) ?? []), row]);
  }
  const cmp: Record<PolicySortKey, (a: PolicyTableRow, b: PolicyTableRow) => number> = {
    renews: () => 0,
    title: (a, b) => compareStrings(a.policy.title, b.policy.title),
    yearly: (a, b) => b.yearlyCents - a.yearlyCents,
    change: (a, b) => (b.changePercent ?? -Infinity) - (a.changePercent ?? -Infinity),
    excess: (a, b) => (b.excessCents ?? -1) - (a.excessCents ?? -1),
  };
  return totals(
    [...byCurrency.keys()].map((currency) => ({ currency, cents: 1 })),
    home,
  ).map(({ currency }) => {
    const list = byCurrency.get(currency)!.slice().sort(cmp[sort]);
    const countries = new Set(list.map((r) => r.policy.country ?? (region ? region.toUpperCase() : null)));
    return {
      currency,
      label: countries.size === 1 && [...countries][0] ? countryName([...countries][0]!) : currency,
      rows: list,
      yearlyCents: list.reduce((s, r) => s + r.yearlyCents, 0),
      excessCents: list.reduce((s, r) => s + (r.excessCents ?? 0), 0),
      savingCents: list.reduce((s, r) => s + (r.bestQuote ? comingYearly(r.policy) - r.bestQuote.yearlyCents : 0), 0),
    };
  });
}

// ── Where the money goes ─────────────────────────────────────────────────

export interface SpendGroup {
  currency: string;
  /** Each kind of cover's year, biggest first. */
  kinds: { kind: InsuranceKind; label: string; cents: number }[];
  /** The biggest kind's year, for bar lengths. */
  peakCents: number;
}

/** A year of premiums per kind of cover, per currency (the household's first). */
export function spendByKind(rows: readonly InsurancePolicy[], home: string): SpendGroup[] {
  const by = new Map<string, Map<InsuranceKind, number>>();
  for (const p of activePolicies(rows)) {
    const cents = yearlyCents(p);
    if (!cents) continue;
    const c = policyCurrency(p, home);
    const kinds = by.get(c) ?? new Map<InsuranceKind, number>();
    kinds.set(p.kind, (kinds.get(p.kind) ?? 0) + cents);
    by.set(c, kinds);
  }
  return totals(
    [...by.keys()].map((currency) => ({ currency, cents: 1 })),
    home,
  ).map(({ currency }) => {
    const kinds = [...by.get(currency)!.entries()]
      .map(([kind, cents]) => ({ kind, label: INSURANCE_KIND_META[kind]?.label ?? 'Other', cents }))
      .sort((a, b) => b.cents - a.cents);
    return { currency, kinds, peakCents: kinds[0]?.cents ?? 0 };
  });
}

// ── Hero ─────────────────────────────────────────────────────────────────

/**
 * The Hero (Hearth H1): a year on cover in the household's currency (or the
 * first currency there is). The caption carries any other currency, the
 * policy count and what needs a look.
 */
export function insuranceCostLede(rows: readonly InsurancePolicy[], home: string): { value: string; label: string; caption: string } {
  const live = activePolicies(rows);
  const year = totals(
    live.map((p) => ({ currency: policyCurrency(p, home), cents: yearlyCents(p) })),
    home,
  );
  if (!live.length) return { value: '0', label: 'policies', caption: 'Add each policy once to see what your cover costs' };
  const [first, ...others] = year;
  const toCheck = live.filter((p) => p.status === 'to_check').length;
  const ending = live.filter((p) => p.status === 'cancelling').length;
  const caption = [
    others.length ? `and ${others.map((t) => formatMoneyIn(t.cents, t.currency)).join(' and ')}` : null,
    live.length === 1 ? '1 policy' : `${live.length} policies`,
    toCheck ? `${toCheck} to check` : null,
    ending ? `${ending} cancelling` : null,
  ].filter(Boolean);
  return first
    ? { value: formatMoneyIn(first.cents, first.currency), label: 'a year on cover', caption: caption.join(' · ') }
    : { value: String(live.length), label: live.length === 1 ? 'policy' : 'policies', caption: 'No premiums entered yet' };
}

// ── Item card (Guy, 2026-12-04: tap a policy, swipe between them) ─────────

/**
 * Held policies in the order a person should look at them: a renewal passed
 * or within 60 days, then to check, a price going up, a cheaper quote,
 * cancelling, then the rest by renewal date. Every held policy is in it.
 */
export function policiesByRelevance(rows: readonly InsurancePolicy[], home: string, today: string = todayISO()): InsurancePolicy[] {
  const rank = (p: InsurancePolicy) => {
    const days = daysToRenewal(p, today);
    if (days != null && days <= 60 && p.status !== 'cancelling') return 0;
    if (p.status === 'to_check') return 1;
    if ((renewalChange(p, home)?.percent ?? 0) > 0) return 2;
    const best = bestQuote(p);
    if (best && yearlyCents({ premium_cents: best.cents, premium_period: p.premium_period }) < comingYearly(p)) return 3;
    if (p.status === 'cancelling') return 4;
    return 5;
  };
  const order = sortPolicies(activePolicies(rows));
  return order.map((p, i) => ({ p, r: rank(p), i })).sort((a, b) => a.r - b.r || a.i - b.i).map((x) => x.p);
}

export interface PolicyCardLine {
  label: string;
  value: string;
  tone?: 'up' | 'down';
}

export interface PolicyCard {
  /** "A$216.32", and "a fortnight · A$5,624 a year" under it. */
  price: string | null;
  priceCaption: string | null;
  lines: PolicyCardLine[];
  /** Today's price and each quote over a year, cheapest marked; the bar lengths come from peakCents. */
  quotes: { provider: string; yearlyCents: number; current: boolean; best: boolean }[];
  peakCents: number;
  currency: string;
}

/** What the item card shows for one policy: its price, stat lines and quotes. */
export function policyCard(p: InsurancePolicy, home: string, nameOf: (userId: string) => string, today: string = todayISO()): PolicyCard {
  const currency = policyCurrency(p, home);
  const money = (cents: number) => formatMoneyIn(cents, currency);
  const period = INSURANCE_PERIOD_PHRASE[p.premium_period] ?? '';
  const yearly = yearlyCents(p);
  const lines: PolicyCardLine[] = [];
  const who = [...(p.covered_user_ids ?? []).map(nameOf), ...(p.covered_other?.trim() ? [p.covered_other.trim()] : [])];
  const personal = PERSON_COLUMNS.some((c) => COLUMN_KINDS[c].includes(p.kind));
  if (who.length || personal) lines.push({ label: 'Covers', value: who.length ? who.join(', ') : 'Everyone' });
  if (p.excess_cents) lines.push({ label: 'Excess', value: money(p.excess_cents) });
  if (p.starts_on) {
    const years = Math.floor(daysFromTo(p.starts_on, today) / 365) + 1;
    lines.push({ label: 'Started', value: `${monthYear(p.starts_on)}${years > 1 ? ` · year ${years}` : ''}` });
  }
  if (p.renews_on) {
    const days = daysToRenewal(p, today)!;
    const when = days < 0 ? 'date passed' : days === 0 ? 'today' : `in ${days} ${days === 1 ? 'day' : 'days'}`;
    lines.push({ label: p.status === 'cancelling' ? 'Ends' : 'Renews', value: `${shortDay(p.renews_on)} · ${when}` });
  } else if (p.premium_period === 'year') lines.push({ label: 'Renews', value: 'not set' });
  const change = renewalChange(p, home);
  if (change && p.renewal_premium_cents != null) {
    lines.push({ label: 'Renewal price', value: `${money(p.renewal_premium_cents)} · ${percentLabel(change.percent)}`, tone: change.percent > 0 ? 'up' : change.percent < 0 ? 'down' : undefined });
  }
  if (p.required_by) lines.push({ label: 'Required by', value: p.required_by });
  if (p.policy_number) lines.push({ label: 'Policy number', value: p.policy_number });
  if (p.claims_phone) lines.push({ label: 'Claims', value: p.claims_phone });

  const quoteRows = (p.quotes ?? [])
    .filter((q) => q.cents > 0)
    .map((q) => ({ provider: q.provider, yearlyCents: yearlyCents({ premium_cents: q.cents, premium_period: p.premium_period }), current: false, best: false }));
  const quotes = quoteRows.length ? [{ provider: p.provider || 'Now', yearlyCents: comingYearly(p), current: true, best: false }, ...quoteRows] : [];
  if (quotes.length) {
    const cheapest = quotes.reduce((a, b) => (b.yearlyCents < a.yearlyCents ? b : a));
    cheapest.best = true;
  }
  return {
    price: p.premium_cents ? money(p.premium_cents) : null,
    priceCaption: p.premium_cents ? [p.premium_period === 'year' ? 'a year' : period, p.premium_period === 'year' ? null : `${money(yearly)} a year`].filter(Boolean).join(' · ') : null,
    lines,
    quotes,
    peakCents: Math.max(0, ...quotes.map((q) => q.yearlyCents)),
    currency,
  };
}

const INSURANCE_PERIOD_PHRASE: Record<string, string> = { week: 'a week', fortnight: 'a fortnight', month: 'a month', quarter: 'a quarter', year: 'a year' };

function daysFromTo(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
}

function monthYear(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString(displayLocale('us'), { month: 'short', year: 'numeric', timeZone: 'UTC' });
}

/** The Insurance screen's panels in their default order (screen-panels.ts). The policy list is kept: it holds every line the totals count. */
export const INSURANCE_PANELS: ScreenPanel[] = [
  { id: 'kpis', label: 'Headline numbers' },
  { id: 'timeline', label: 'Next 12 months', width: 'half' },
  { id: 'outgoings', label: 'What leaves each month', width: 'half' },
  { id: 'map', label: 'Cover map', width: 'half' },
  { id: 'spend', label: 'Where it goes', width: 'half' },
  { id: 'policies', label: 'Policies', keep: true },
];
