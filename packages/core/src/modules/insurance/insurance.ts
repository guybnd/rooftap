// Insurance module (Guy picked "Renewals first", 2026-11-29): every policy in
// one place, the next renewal up top, a year of premiums, and the covers a
// household might be missing.
//
// The pure part of the module: the row type and the view helpers both apps'
// screens and the Assistant's tools use. Sorting, the Hero, the Now card, the
// year ribbon, the possible gaps, the renewal checks and each row's menu live
// here, never in a screen, so web and the phone can't drift. Hooks that read
// and write the store are in use-insurance.ts.
//
// The database keeps two links in step (supabase/migrations/
// 20261129150600_insurance.sql): a policy with a premium owns one recurring
// Costs line, with a bank rule on its provider so the real payment replaces
// the plan; and a renewal reminder task, remind_days_before the renewal.
import type { RowMenu } from '../../row-actions';
import { addDaysISO, daysBetweenISO, dueDayLabel, todayISO } from '../../date-utils';
import { formatMoney } from '../../money-format';
import { compareStrings } from '../../sort';
import { getRegionProvider } from '../../region';
import type { InsuranceCompareSite } from '../../region/types';

export const INSURANCE_KINDS = [
  'home_contents',
  'home',
  'contents',
  'renters',
  'landlord',
  'car',
  'health',
  'life',
  'income',
  'pet',
  'travel',
  'other',
] as const;
export type InsuranceKind = (typeof INSURANCE_KINDS)[number];

/** Each kind's label and lucide icon (both apps map the name). */
export const INSURANCE_KIND_META: Record<InsuranceKind, { label: string; icon: InsuranceIcon }> = {
  home_contents: { label: 'Home and contents', icon: 'home' },
  home: { label: 'Home building', icon: 'home' },
  contents: { label: 'Contents', icon: 'sofa' },
  renters: { label: 'Renters contents', icon: 'key' },
  landlord: { label: 'Landlord', icon: 'building' },
  car: { label: 'Car', icon: 'car' },
  health: { label: 'Health', icon: 'heart' },
  life: { label: 'Life', icon: 'user' },
  income: { label: 'Income protection', icon: 'shield' },
  pet: { label: 'Pet', icon: 'paw' },
  travel: { label: 'Travel', icon: 'plane' },
  other: { label: 'Other', icon: 'shield' },
};
export type InsuranceIcon = 'home' | 'sofa' | 'key' | 'building' | 'car' | 'heart' | 'user' | 'shield' | 'paw' | 'plane';

export type InsurancePeriod = 'year' | 'month';

export interface InsuranceQuote {
  provider: string;
  cents: number;
  /** YYYY-MM-DD. */
  on: string;
  note?: string | null;
}

export interface InsurancePolicy {
  id: string;
  group_id: string;
  kind: InsuranceKind;
  /** 'skipped': a kind of cover the household said it does not need. */
  status: 'active' | 'skipped';
  title: string;
  provider: string | null;
  policy_number: string | null;
  /** Minor units for one premium_period. */
  premium_cents: number | null;
  premium_period: InsurancePeriod;
  /** The price on the renewal letter, before renewing. */
  renewal_premium_cents: number | null;
  excess_cents: number | null;
  /** YYYY-MM-DD. */
  renews_on: string | null;
  claims_phone: string | null;
  document_id: string | null;
  in_costs: boolean;
  /** Set by the database when it makes the Costs line. */
  cost_item_id: string | null;
  remind: boolean;
  remind_days_before: number;
  /** "Just me": only created_by sees it. */
  private: boolean;
  quotes: InsuranceQuote[];
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  deleted: boolean;
}

export const DEFAULT_REMIND_DAYS = 30;

/** Live, active policies. */
export function activePolicies(rows: readonly InsurancePolicy[]): InsurancePolicy[] {
  return rows.filter((p) => !p.deleted && p.status === 'active');
}

/** Soonest renewal first; policies with no date last, by title. */
export function sortPolicies(rows: readonly InsurancePolicy[]): InsurancePolicy[] {
  return rows.slice().sort((a, b) => {
    if (!a.renews_on !== !b.renews_on) return a.renews_on ? -1 : 1;
    if (a.renews_on && b.renews_on && a.renews_on !== b.renews_on) return compareStrings(a.renews_on, b.renews_on);
    return compareStrings(a.title, b.title);
  });
}

/** What a policy costs over a year, in minor units (0 with no premium). */
export function yearlyCents(p: Pick<InsurancePolicy, 'premium_cents' | 'premium_period'>): number {
  const cents = p.premium_cents ?? 0;
  return p.premium_period === 'month' ? cents * 12 : cents;
}

/** Every active policy's premiums over a year. */
export function insuranceYearTotal(rows: readonly InsurancePolicy[]): number {
  return activePolicies(rows).reduce((s, p) => s + yearlyCents(p), 0);
}

/** "$1,840 a year" or "$412 a month"; null with no premium. */
export function premiumLabel(p: Pick<InsurancePolicy, 'premium_cents' | 'premium_period'>): string | null {
  if (p.premium_cents == null || p.premium_cents <= 0) return null;
  return `${formatMoney(p.premium_cents)} a ${p.premium_period}`;
}

/** The short trailing amount on a row: "$1,840" or "$412/mo". */
export function premiumShort(p: Pick<InsurancePolicy, 'premium_cents' | 'premium_period'>): string | null {
  if (p.premium_cents == null || p.premium_cents <= 0) return null;
  return p.premium_period === 'month' ? `${formatMoney(p.premium_cents)}/mo` : formatMoney(p.premium_cents);
}

/** Whole days from today to the renewal; negative once it has passed; null with no date. */
export function daysToRenewal(p: Pick<InsurancePolicy, 'renews_on'>, today: string = todayISO()): number | null {
  return p.renews_on ? daysBetweenISO(today, p.renews_on) : null;
}

/** The renewal everyone should look at next: a passed one first (it needs an answer), then the soonest. */
export function nextRenewal(rows: readonly InsurancePolicy[], today: string = todayISO()): InsurancePolicy | null {
  const dated = sortPolicies(activePolicies(rows)).filter((p) => p.renews_on);
  return dated.find((p) => (daysToRenewal(p, today) ?? 0) < 0) ?? dated[0] ?? null;
}

/** "renews in 13 days", "renews Feb 14", "renewal date passed". */
export function renewalPhrase(p: Pick<InsurancePolicy, 'renews_on'>, today: string = todayISO()): string | null {
  const days = daysToRenewal(p, today);
  if (days == null) return null;
  if (days < 0) return 'renewal date passed';
  if (days === 0) return 'renews today';
  if (days === 1) return 'renews tomorrow';
  if (days <= 60) return `renews in ${days} days`;
  return `renews ${dueDayLabel(p.renews_on!, today)}`;
}

/** The Hero (Hearth H1): days to the next renewal; with none dated, how many policies. */
export function insuranceLede(rows: readonly InsurancePolicy[], today: string = todayISO()): { value: number; label: string; caption: string; passed: boolean } {
  const live = activePolicies(rows);
  const next = nextRenewal(rows, today);
  const total = insuranceYearTotal(rows);
  if (next) {
    const days = daysToRenewal(next, today)!;
    const who = next.provider ? `${next.title} with ${next.provider}` : next.title;
    if (days < 0) return { value: -days, label: days === -1 ? 'day past the renewal date' : 'days past the renewal date', caption: who, passed: true };
    return { value: days, label: days === 1 ? 'day to the next renewal' : 'days to the next renewal', caption: who, passed: false };
  }
  return {
    value: live.length,
    label: live.length === 1 ? 'policy' : 'policies',
    caption: live.length ? (total ? `${formatMoney(total)} a year` : 'Add a renewal date to each one') : 'Add your first policy',
    passed: false,
  };
}

/** The Now card under the Hero: the next renewal and its two answers. */
export interface RenewalCard {
  policy: InsurancePolicy;
  /** The card's title: "Car: $1,120 a year", or the policy's name with no premium. */
  title: string;
  /** "Renewal price $1,320, up $200 (18%)" or "Renewal letter not in yet". */
  detail: string;
  /** Label of the button that renews it. */
  renewLabel: string;
  passed: boolean;
}

export function renewalCard(rows: readonly InsurancePolicy[], today: string = todayISO()): RenewalCard | null {
  const policy = nextRenewal(rows, today);
  if (!policy) return null;
  const passed = (daysToRenewal(policy, today) ?? 0) < 0;
  const title = policy.premium_cents
    ? `${policy.title}: ${formatMoney(policy.premium_cents)} a ${policy.premium_period === 'month' ? 'month' : 'year'}`
    : policy.title;
  const change = renewalChange(policy);
  const detail = policy.renewal_premium_cents
    ? `Renewal price ${formatMoney(policy.renewal_premium_cents)}${change ? `, ${change.text}` : ''}`
    : passed
      ? 'Did it renew? Renew it here to move the date on a year'
      : 'Renewal letter not in yet';
  const renewLabel = policy.renewal_premium_cents ? `Renew at ${formatMoney(policy.renewal_premium_cents)}` : 'Renew as is';
  return { policy, title, detail, renewLabel, passed };
}

/** The renewal price against today's: "up $200 (18%)". Null without both. */
export function renewalChange(p: Pick<InsurancePolicy, 'premium_cents' | 'renewal_premium_cents'>): { cents: number; percent: number; text: string } | null {
  if (!p.premium_cents || p.renewal_premium_cents == null) return null;
  const cents = p.renewal_premium_cents - p.premium_cents;
  const percent = Math.round((cents / p.premium_cents) * 100);
  if (cents === 0) return { cents, percent: 0, text: 'the same as now' };
  return { cents, percent, text: `${cents > 0 ? 'up' : 'down'} ${formatMoney(Math.abs(cents))} (${Math.abs(percent)}%)` };
}

/** One year on from a YYYY-MM-DD; Feb 29 lands on Feb 28. */
export function addYearISO(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  const next = new Date(Date.UTC(y + 1, m - 1, d));
  if (next.getUTCMonth() !== m - 1) next.setUTCDate(0);
  return next.toISOString().slice(0, 10);
}

/**
 * What renewing changes: the date moves on a year (from the old date, or from
 * today when it was never set), the renewal price becomes the premium. The
 * database turns the new premium into a price change on the Costs line from
 * the old renewal date.
 */
export function renewalPatch(p: InsurancePolicy, today: string = todayISO()): Partial<InsurancePolicy> {
  let next = addYearISO(p.renews_on ?? today);
  while (next < today) next = addYearISO(next);
  return {
    renews_on: next,
    premium_cents: p.renewal_premium_cents ?? p.premium_cents,
    renewal_premium_cents: null,
  };
}

/** One month in the year ribbon. */
export interface RibbonMonth {
  /** YYYY-MM. */
  month: string;
  /** "D", "J", ... */
  initial: string;
  cents: number;
  /** The month of the next renewal. */
  next: boolean;
}

/**
 * Twelve months from this one: what yearly premiums fall due in each. Monthly
 * premiums are the same every month, so they are a caption, not bars.
 */
export function renewalRibbon(rows: readonly InsurancePolicy[], today: string = todayISO()): { months: RibbonMonth[]; monthlyCents: number; peakCents: number } {
  const live = activePolicies(rows);
  const next = nextRenewal(rows, today);
  const [y, m] = today.split('-').map(Number);
  const months: RibbonMonth[] = [];
  for (let i = 0; i < 12; i++) {
    const d = new Date(Date.UTC(y, m - 1 + i, 1));
    const key = d.toISOString().slice(0, 7);
    months.push({ month: key, initial: d.toLocaleDateString('en-US', { month: 'narrow', timeZone: 'UTC' }), cents: 0, next: false });
  }
  for (const p of live) {
    if (p.premium_period !== 'year' || !p.premium_cents || !p.renews_on) continue;
    const mm = p.renews_on.slice(5, 7);
    const slot = months.find((r) => r.month.slice(5, 7) === mm);
    if (!slot) continue;
    slot.cents += p.renewal_premium_cents ?? p.premium_cents;
  }
  if (next?.renews_on) {
    const slot = months.find((r) => r.month.slice(5, 7) === next.renews_on!.slice(5, 7));
    if (slot) slot.next = true;
  }
  const monthlyCents = live.filter((p) => p.premium_period === 'month').reduce((s, p) => s + (p.premium_cents ?? 0), 0);
  return { months, monthlyCents, peakCents: Math.max(0, ...months.map((r) => r.cents)) };
}

/** The year card's caption: "$4,920 a year" plus the monthly part. */
export function ribbonCaption(rows: readonly InsurancePolicy[], today: string = todayISO()): string {
  const { monthlyCents } = renewalRibbon(rows, today);
  return monthlyCents ? `When each premium is due, plus ${formatMoney(monthlyCents)} a month` : 'When each premium is due';
}

/** A row's second line: provider and when it renews. */
export function policyMeta(p: InsurancePolicy, today: string = todayISO()): string | null {
  const parts = [p.provider, renewalPhrase(p, today) ?? (p.premium_period === 'month' ? 'monthly' : null)].filter(Boolean);
  return parts.length ? parts.join(' · ') : null;
}

// ── Covers a household might be missing ─────────────────────────────────

export type CoverId = 'home' | 'car' | 'health' | 'life';

export interface CoverSuggestion {
  id: CoverId;
  label: string;
  /** The kinds that count as having it. */
  kinds: readonly InsuranceKind[];
  /** The kind a new policy for it starts as. */
  addKind: InsuranceKind;
  why: string;
}

/**
 * The covers most households weigh up. Every one is a suggestion: "Not for
 * us" stores a skipped row and it never comes back (permissive by default).
 * A region can add a line to `why` (region insurance.coverNotes).
 */
export const COVER_SUGGESTIONS: readonly CoverSuggestion[] = [
  { id: 'home', label: 'Home or contents', kinds: ['home_contents', 'home', 'contents', 'renters'], addKind: 'home_contents', why: 'The building if you own it, the things inside if you rent' },
  { id: 'car', label: 'Car', kinds: ['car'], addKind: 'car', why: 'If you drive, at least damage to other people’s property' },
  { id: 'health', label: 'Health', kinds: ['health'], addKind: 'health', why: 'Hospital and extras on top of the public system' },
  { id: 'life', label: 'Life or income', kinds: ['life', 'income'], addKind: 'life', why: 'If someone relies on your income' },
];

export interface CoverGap extends CoverSuggestion {
  /** The region's extra note, e.g. that super often includes it. */
  note: string | null;
}

/** Suggested covers the household has neither got nor skipped. */
export function coverGaps(rows: readonly InsurancePolicy[], region?: string): CoverGap[] {
  const seen = new Set(rows.filter((p) => !p.deleted).map((p) => p.kind));
  const notes = getRegionProvider(region).insurance?.coverNotes ?? {};
  return COVER_SUGGESTIONS.filter((c) => !c.kinds.some((k) => seen.has(k))).map((c) => ({ ...c, note: notes[c.id] ?? null }));
}

/** The one row under the list that opens the gaps sheet: "2 possible gaps". Null with none. */
export function gapsRow(gaps: readonly CoverGap[]): { title: string; meta: string } | null {
  if (!gaps.length) return null;
  return {
    title: gaps.length === 1 ? '1 possible gap' : `${gaps.length} possible gaps`,
    meta: gaps.map((g) => g.label).join(', '),
  };
}

/** Covers the household said it does not need, to bring back. */
export function skippedCovers(rows: readonly InsurancePolicy[]): InsurancePolicy[] {
  return rows.filter((p) => !p.deleted && p.status === 'skipped');
}

// ── Before you renew ─────────────────────────────────────────────────────

/** What to check before renewing, from the policy's own fields. General information, never advice. */
export function renewalChecks(p: InsurancePolicy): string[] {
  const out: string[] = [];
  const change = renewalChange(p);
  if (change && change.cents > 0) out.push(`The price is ${change.text}. Ask ${p.provider ?? 'them'} why, and whether they can hold last year’s price`);
  if (!p.renewal_premium_cents) out.push('Wait for the renewal letter, or ask for the new price, before you compare');
  if (p.excess_cents != null) out.push(`Your excess is ${formatMoney(p.excess_cents)}. A higher excess usually lowers the premium`);
  if (p.kind === 'car') out.push('Check the agreed or market value still matches the car');
  if (p.kind === 'home' || p.kind === 'home_contents') out.push('Check the sum insured would still rebuild the house');
  if (p.kind === 'contents' || p.kind === 'home_contents' || p.kind === 'renters') out.push('Check the contents total covers what you own now');
  if (p.kind === 'health') out.push('Check the cover still fits what you used this year');
  const best = bestQuote(p);
  if (best) out.push(`Your best quote is ${formatMoney(best.cents)} from ${best.provider}. You can ask ${p.provider ?? 'your insurer'} to match it`);
  return out;
}

/** The cheapest logged quote. */
export function bestQuote(p: Pick<InsurancePolicy, 'quotes'>): InsuranceQuote | null {
  const quotes = (p.quotes ?? []).filter((q) => q.cents > 0);
  return quotes.length ? quotes.reduce((a, b) => (b.cents < a.cents ? b : a)) : null;
}

/** Places to compare for this kind, from the household's region. Empty where the region has none. */
export function compareSites(kind: InsuranceKind, region?: string): InsuranceCompareSite[] {
  const sites = getRegionProvider(region).insurance?.compare ?? [];
  return sites.filter((s) => !s.kinds || s.kinds.includes(kind));
}

/** Shown under every suggestion (no affiliate links, ever). */
export const INSURANCE_ADVICE_NOTE = 'General information, not financial advice. Rooftap earns nothing from any insurer or site listed.';

// ── Forms and menus ──────────────────────────────────────────────────────

/** "1,120" or "$1,120.50" to minor units; null when empty or not a number. */
export function parseMoneyInput(raw: string): number | null {
  const cleaned = raw.replace(/[^0-9.]/g, '');
  if (!cleaned) return null;
  const n = Number(cleaned);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100);
}

/** Minor units back to what a form field shows: "1120" or "1120.50". */
export function moneyInputValue(cents: number | null | undefined): string {
  if (cents == null) return '';
  return cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2);
}

/** A title from the kind and provider: "Car", or the kind's label. */
export function suggestedPolicyTitle(kind: InsuranceKind): string {
  return INSURANCE_KIND_META[kind].label;
}

/** A new policy with the defaults (in Costs and a reminder 30 days out, when those modules are on). */
export function buildPolicy(input: {
  id: string;
  groupId: string;
  kind: InsuranceKind;
  title?: string;
  createdBy: string | null;
  inCosts: boolean;
  remind: boolean;
}): InsurancePolicy {
  return {
    id: input.id,
    group_id: input.groupId,
    kind: input.kind,
    status: 'active',
    title: input.title?.trim() || suggestedPolicyTitle(input.kind),
    provider: null,
    policy_number: null,
    premium_cents: null,
    premium_period: input.kind === 'health' ? 'month' : 'year',
    renewal_premium_cents: null,
    excess_cents: null,
    renews_on: null,
    claims_phone: null,
    document_id: null,
    in_costs: input.inCosts,
    cost_item_id: null,
    remind: input.remind,
    remind_days_before: DEFAULT_REMIND_DAYS,
    private: false,
    quotes: [],
    notes: null,
    created_by: input.createdBy,
    created_at: '',
    updated_at: '',
    deleted: false,
  };
}

/** A skipped row: the household does not need this cover. */
export function buildSkippedCover(input: { id: string; groupId: string; cover: CoverSuggestion; createdBy: string | null }): InsurancePolicy {
  return {
    ...buildPolicy({ id: input.id, groupId: input.groupId, kind: input.cover.addKind, title: input.cover.label, createdBy: input.createdBy, inCosts: false, remind: false }),
    status: 'skipped',
  };
}

export interface InsuranceRowHandlers {
  onEdit?: () => void;
  onCheckPrices?: () => void;
  onRenew?: () => void;
  onDelete?: () => void;
}

/**
 * The row's menu (Hearth §13.7): web draws it on a right-click
 * (useRowContextMenu), the phone on a long press (useRowMenuSheet).
 */
export function policyRowMenu(p: InsurancePolicy, h: InsuranceRowHandlers): RowMenu {
  return {
    title: p.title,
    kind: 'Policy',
    actions: [
      h.onEdit && { id: 'edit', label: 'Edit', group: 'edit', icon: 'edit', run: h.onEdit },
      h.onCheckPrices && !!p.renews_on && { id: 'check', label: 'Check prices', group: 'open', icon: 'open', run: h.onCheckPrices },
      h.onRenew && !!p.renews_on && { id: 'renew', label: renewalCardLabel(p), group: 'state', icon: 'repeat', run: h.onRenew },
      h.onDelete && { id: 'delete', label: 'Remove', group: 'danger', icon: 'delete', run: h.onDelete },
    ],
  };
}

function renewalCardLabel(p: InsurancePolicy): string {
  return p.renewal_premium_cents ? `Renew at ${formatMoney(p.renewal_premium_cents)}` : 'Renew as is';
}

/** The next reminder day, for the form's hint: "Reminder on Nov 12". */
export function reminderHint(p: Pick<InsurancePolicy, 'renews_on' | 'remind' | 'remind_days_before'>, today: string = todayISO()): string | null {
  if (!p.remind || !p.renews_on) return null;
  const on = addDaysISO(p.renews_on, -p.remind_days_before);
  return on <= today ? 'A reminder goes on your tasks today' : `A reminder goes on your tasks ${dueDayLabel(on, today)}`;
}

/** The renewal check's line under the new price: "Up $200 (18%) on today's price". */
export function renewalChangeLine(p: Pick<InsurancePolicy, 'premium_cents' | 'renewal_premium_cents'>): string | null {
  const change = renewalChange(p);
  if (!change) return null;
  if (change.cents === 0) return 'The same as today’s price';
  return `${change.text[0].toUpperCase()}${change.text.slice(1)} on today’s price`;
}

/** The renewal check's button: "Renew to Dec 12, 2027 at $1,320". */
export function renewButtonLabel(p: InsurancePolicy, today: string = todayISO()): string {
  const next = renewalPatch(p, today);
  const [y, m, d] = (next.renews_on ?? today).split('-').map(Number);
  const when = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  return next.premium_cents ? `Renew to ${when} at ${formatMoney(next.premium_cents)}` : `Renew to ${when}`;
}
