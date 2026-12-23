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
//
// A household can hold policies in more than one country (Guy's picks,
// 2026-11-30): each policy has its own country and currency, money shows in
// the policy's currency, and totals stay apart per currency (no exchange
// rates). Costs keeps the household's one currency, so a policy in another
// currency reaches Costs only through costs_cents
// (20261130030000_insurance_two_countries.sql).
import { REGION_NAMES_EN } from '../../region/region-names';
import type { RowMenu } from '../../row-actions';
import type { CostItem, PickerOption } from '../../types';
import { addDaysISO, daysBetweenISO, dueDayLabel, todayISO } from '../../date-utils';
import { formatMoneyIn } from '../../money-formatter';
import { compareStrings } from '../../sort';
import { getRegionProvider } from '../../region';
import { currencyForCountry } from '../../region/currency-by-country';
import type { InsuranceCompareSite } from '../../region/types';
import { utcDayKey, formatDate } from '../../locale';

export const INSURANCE_KINDS = [
  'home_contents',
  'home',
  'contents',
  'renters',
  'landlord',
  'car',
  'health',
  'supplementary_health',
  'life',
  'mortgage_life',
  'income',
  'disability',
  'pension_cover',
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
  supplementary_health: { label: 'Supplementary health', icon: 'heart' },
  life: { label: 'Life', icon: 'user' },
  mortgage_life: { label: 'Mortgage life', icon: 'user' },
  income: { label: 'Income protection', icon: 'shield' },
  disability: { label: 'Disability', icon: 'shield' },
  pension_cover: { label: 'Cover in a pension or super', icon: 'shield' },
  pet: { label: 'Pet', icon: 'paw' },
  travel: { label: 'Travel', icon: 'plane' },
  other: { label: 'Other', icon: 'shield' },
};
export type InsuranceIcon = 'home' | 'sofa' | 'key' | 'building' | 'car' | 'heart' | 'user' | 'shield' | 'paw' | 'plane';

export type InsurancePeriod = 'week' | 'fortnight' | 'month' | 'quarter' | 'year';

/** Each premium period: how many in a year, "a fortnight", the short row suffix, the form's label. */
export const INSURANCE_PERIODS: readonly { value: InsurancePeriod; perYear: number; phrase: string; short: string; label: string }[] = [
  { value: 'week', perYear: 52, phrase: 'a week', short: '/wk', label: 'Weekly' },
  { value: 'fortnight', perYear: 26, phrase: 'a fortnight', short: '/2wk', label: 'Fortnightly' },
  { value: 'month', perYear: 12, phrase: 'a month', short: '/mo', label: 'Monthly' },
  { value: 'quarter', perYear: 4, phrase: 'a quarter', short: '/qtr', label: 'Quarterly' },
  { value: 'year', perYear: 1, phrase: 'a year', short: '', label: 'Yearly' },
];
/** A quote's price field placeholder, in the policy's own period ("Monthly"), since quotes are read in it. Short, so it fits a narrow field. */
export function quotePricePlaceholder(p: Pick<InsurancePolicy, 'premium_period'>): string {
  return periodMeta(p.premium_period).label;
}

function periodMeta(period: InsurancePeriod) {
  return INSURANCE_PERIODS.find((x) => x.value === period) ?? INSURANCE_PERIODS[4];
}

/**
 * 'skipped' is a kind of cover the household said it does not need. The rest
 * are a review's answers: active, to check, cancelling (still paid until it
 * ends), cancelled (kept as history).
 */
export type InsuranceStatus = 'active' | 'to_check' | 'cancelling' | 'cancelled' | 'skipped';
export const INSURANCE_STATUSES: readonly { value: Exclude<InsuranceStatus, 'skipped'>; label: string }[] = [
  { value: 'active', label: 'Active' },
  { value: 'to_check', label: 'To check' },
  { value: 'cancelling', label: 'Cancelling' },
  { value: 'cancelled', label: 'Cancelled' },
];
/** Statuses of policies the household still holds (on the list, in totals, in Costs). */
const CURRENT_STATUSES: readonly InsuranceStatus[] = ['active', 'to_check', 'cancelling'];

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
  status: InsuranceStatus;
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
  /** Set by the database when it makes the Costs line, or by the person when the policy adopts one. */
  cost_item_id: string | null;
  /** The Costs line was the household's before the policy: the policy keeps its price in step but never renames or archives it. Missing before 20261204080000_insurance_adopt_cost_line. */
  cost_item_adopted?: boolean;
  remind: boolean;
  remind_days_before: number;
  /** "Just me": only created_by sees it. */
  private: boolean;
  /** ISO 4217; null is the household's currency. */
  currency: string | null;
  /** ISO 3166 country the policy is in; null is the household's region. */
  country: string | null;
  /** For a policy in another currency: what leaves the household's account each period, in the household's currency. Only this reaches Costs. */
  costs_cents: number | null;
  /** Household members the policy covers. */
  covered_user_ids: string[];
  /** Anyone else it covers, as typed. */
  covered_other: string | null;
  /** YYYY-MM-DD the cover began. */
  starts_on: string | null;
  /** Who requires the cover, for example the bank. */
  required_by: string | null;
  /** A link to the policy document outside Rooftap. */
  document_url: string | null;
  quotes: InsuranceQuote[];
  notes: string | null;
  /** Waiting on (waiting-on.ts): missing before 'household.waiting-on'. */
  waiting_on_contact_id?: string | null;
  waiting_on_name?: string | null;
  waiting_since?: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  deleted: boolean;
}

export const DEFAULT_REMIND_DAYS = 30;

/** Columns from 20261130030000_insurance_two_countries, left out of writes to an older server. */
export const EXTENDED_POLICY_FIELDS = [
  'currency',
  'country',
  'costs_cents',
  'covered_user_ids',
  'covered_other',
  'starts_on',
  'required_by',
  'document_url',
] as const satisfies readonly (keyof InsurancePolicy)[];

/** Columns from 20261204080000_insurance_adopt_cost_line, left out of writes to an older server. */
export const ADOPT_POLICY_FIELDS = ['cost_item_adopted'] as const satisfies readonly (keyof InsurancePolicy)[];

/** How close a renewal has to be before the Now card asks about it. */
export const RENEWAL_CARD_DAYS = 60;

/** Policies the household still holds: active, to check, or cancelling. */
export function activePolicies(rows: readonly InsurancePolicy[]): InsurancePolicy[] {
  return rows.filter((p) => !p.deleted && CURRENT_STATUSES.includes(p.status));
}

/** Cancelled policies, kept as history, most recently changed first. */
export function cancelledPolicies(rows: readonly InsurancePolicy[]): InsurancePolicy[] {
  return rows
    .filter((p) => !p.deleted && p.status === 'cancelled')
    .sort((a, b) => compareStrings(b.updated_at ?? '', a.updated_at ?? ''));
}

/** The currency a policy's money is in. */
export function policyCurrency(p: Pick<InsurancePolicy, 'currency'>, home: string): string {
  return p.currency || home;
}

/** Whether the policy's money is in the household's own currency (so it can count in Costs as is). */
export function inHomeCurrency(p: Pick<InsurancePolicy, 'currency'>, home: string): boolean {
  return !p.currency || p.currency === home;
}

/** Minor units as money in the policy's currency. */
export function policyMoney(p: Pick<InsurancePolicy, 'currency'>, home: string, cents: number): string {
  return formatMoneyIn(cents, policyCurrency(p, home));
}

/** The currency for a country, as a policy stores it: null when it is the household's. */
export function currencyForPolicyCountry(country: string | null, home: string): string | null {
  if (!country) return null;
  const c = currencyForCountry(country);
  return c && c !== home ? c : null;
}

/** "Israel" for "IL", also where the platform has no Intl.DisplayNames (the phone); the code itself for an unknown one. */
export function countryName(code: string): string {
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) ?? REGION_NAMES_EN[code] ?? code;
  } catch {
    return REGION_NAMES_EN[code.toUpperCase()] ?? code;
  }
}

/** Soonest renewal first; policies with no date last, by title. */
export function sortPolicies(rows: readonly InsurancePolicy[]): InsurancePolicy[] {
  return rows.slice().sort((a, b) => {
    if (!a.renews_on !== !b.renews_on) return a.renews_on ? -1 : 1;
    if (a.renews_on && b.renews_on && a.renews_on !== b.renews_on) return compareStrings(a.renews_on, b.renews_on);
    return compareStrings(a.title, b.title);
  });
}

/** What a policy costs over a year, in minor units of its own currency (0 with no premium). */
export function yearlyCents(p: Pick<InsurancePolicy, 'premium_cents' | 'premium_period'>): number {
  return (p.premium_cents ?? 0) * periodMeta(p.premium_period).perYear;
}

/** The held policies' premiums over a year, in the household's currency only. */
export function insuranceYearTotal(rows: readonly InsurancePolicy[], home: string): number {
  return activePolicies(rows).filter((p) => inHomeCurrency(p, home)).reduce((s, p) => s + yearlyCents(p), 0);
}

/** A year of premiums per currency, the household's first: never added across currencies. */
export function insuranceYearTotals(rows: readonly InsurancePolicy[], home: string): { currency: string; cents: number }[] {
  const by = new Map<string, number>();
  for (const p of activePolicies(rows)) {
    const cents = yearlyCents(p);
    if (!cents) continue;
    const c = policyCurrency(p, home);
    by.set(c, (by.get(c) ?? 0) + cents);
  }
  return [...by.entries()]
    .map(([currency, cents]) => ({ currency, cents }))
    .sort((a, b) => (a.currency === home ? -1 : b.currency === home ? 1 : compareStrings(a.currency, b.currency)));
}

/** "$7,609 a year", or "$7,609 and ₪4,200 a year"; null with no premiums. */
export function yearTotalsLabel(rows: readonly InsurancePolicy[], home: string): string | null {
  const totals = insuranceYearTotals(rows, home).map((t) => formatMoneyIn(t.cents, t.currency));
  if (!totals.length) return null;
  const joined = totals.length === 1 ? totals[0] : `${totals.slice(0, -1).join(', ')} and ${totals[totals.length - 1]}`;
  return `${joined} a year`;
}

/** "$1,840 a year" or "$216 a fortnight"; null with no premium. */
export function premiumLabel(p: Pick<InsurancePolicy, 'premium_cents' | 'premium_period' | 'currency'>, home: string): string | null {
  if (p.premium_cents == null || p.premium_cents <= 0) return null;
  return `${policyMoney(p, home, p.premium_cents)} ${periodMeta(p.premium_period).phrase}`;
}

/** The short trailing amount on a row: "$1,840", "$412/mo", "₪120/mo". */
export function premiumShort(p: Pick<InsurancePolicy, 'premium_cents' | 'premium_period' | 'currency'>, home: string): string | null {
  if (p.premium_cents == null || p.premium_cents <= 0) return null;
  return `${policyMoney(p, home, p.premium_cents)}${periodMeta(p.premium_period).short}`;
}

/** Whole days from today to the renewal; negative once it has passed; null with no date. */
export function daysToRenewal(p: Pick<InsurancePolicy, 'renews_on'>, today: string = todayISO()): number | null {
  return p.renews_on ? daysBetweenISO(today, p.renews_on) : null;
}

/** The renewal everyone should look at next: a passed one first (it needs an answer), then the soonest. One being cancelled ends instead. */
export function nextRenewal(rows: readonly InsurancePolicy[], today: string = todayISO()): InsurancePolicy | null {
  const dated = sortPolicies(activePolicies(rows)).filter((p) => p.renews_on && p.status !== 'cancelling');
  return dated.find((p) => (daysToRenewal(p, today) ?? 0) < 0) ?? dated[0] ?? null;
}

/** "renews in 13 days", "renews Feb 14", "renewal date passed"; "ends in 13 days" for one being cancelled. */
export function renewalPhrase(p: Pick<InsurancePolicy, 'renews_on' | 'status'>, today: string = todayISO()): string | null {
  const days = daysToRenewal(p, today);
  if (days == null) return null;
  const ending = p.status === 'cancelling';
  const verb = ending ? 'ends' : 'renews';
  if (days < 0) return ending ? 'end date passed' : 'renewal date passed';
  if (days === 0) return `${verb} today`;
  if (days === 1) return `${verb} tomorrow`;
  if (days <= 60) return `${verb} in ${days} days`;
  return `${verb} ${dueDayLabel(p.renews_on!, today)}`;
}

/** The Hero (Hearth H1): days to the next renewal; with none dated, how many policies. */
export function insuranceLede(rows: readonly InsurancePolicy[], home: string, today: string = todayISO()): { value: number; label: string; caption: string; passed: boolean } {
  const live = activePolicies(rows);
  const next = nextRenewal(rows, today);
  const total = yearTotalsLabel(rows, home);
  if (next) {
    const days = daysToRenewal(next, today)!;
    const who = next.provider ? `${next.title} with ${next.provider}` : next.title;
    if (days < 0) return { value: -days, label: days === -1 ? 'day past the renewal date' : 'days past the renewal date', caption: who, passed: true };
    return { value: days, label: days === 1 ? 'day to the next renewal' : 'days to the next renewal', caption: who, passed: false };
  }
  return {
    value: live.length,
    label: live.length === 1 ? 'policy' : 'policies',
    caption: live.length ? (total ?? 'Add a renewal date to each one') : 'Add your first policy',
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
  /** The card's eyebrow: "Renews in 13 days", "Renewal date passed". */
  eyebrow: string;
  passed: boolean;
}

/** The Now card: only a renewal that needs an answer soon (RENEWAL_CARD_DAYS) or has passed. */
export function renewalCard(rows: readonly InsurancePolicy[], home: string, today: string = todayISO()): RenewalCard | null {
  const policy = nextRenewal(rows, today);
  if (!policy) return null;
  const days = daysToRenewal(policy, today) ?? 0;
  if (days > RENEWAL_CARD_DAYS) return null;
  const passed = days < 0;
  const premium = premiumLabel(policy, home);
  const title = premium ? `${policy.title}: ${premium}` : policy.title;
  const change = renewalChange(policy, home);
  const detail = policy.renewal_premium_cents
    ? `Renewal price ${policyMoney(policy, home, policy.renewal_premium_cents)}${change ? `, ${change.text}` : ''}`
    : passed
      ? 'Did it renew? Renew it here to move the date on a year'
      : 'Check prices before it renews, or renew as is';
  const renewLabel = renewalCardLabel(policy, home);
  const phrase = renewalPhrase(policy, today) ?? 'renews soon';
  return { policy, title, detail, renewLabel, eyebrow: phrase[0].toUpperCase() + phrase.slice(1), passed };
}

/** The renewal price against today's: "up $200 (18%)". Null without both. */
export function renewalChange(p: Pick<InsurancePolicy, 'premium_cents' | 'renewal_premium_cents'> & Partial<Pick<InsurancePolicy, 'currency'>>, home: string): { cents: number; percent: number; text: string } | null {
  if (!p.premium_cents || p.renewal_premium_cents == null) return null;
  const cents = p.renewal_premium_cents - p.premium_cents;
  const percent = Math.round((cents / p.premium_cents) * 100);
  if (cents === 0) return { cents, percent: 0, text: 'the same as now' };
  return { cents, percent, text: `${cents > 0 ? 'up' : 'down'} ${policyMoney({ currency: p.currency ?? null }, home, Math.abs(cents))} (${Math.abs(percent)}%)` };
}

/** One year on from a YYYY-MM-DD; Feb 29 lands on Feb 28. */
export function addYearISO(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  const next = new Date(Date.UTC(y + 1, m - 1, d));
  if (next.getUTCMonth() !== m - 1) next.setUTCDate(0);
  return utcDayKey(next);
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

/**
 * True when a renewal at a new price leaves Costs with the old one: the policy
 * is in another currency, so its Costs line counts an amount the person gave,
 * and only the person knows the new one.
 */
export function renewalNeedsCostsAmount(p: InsurancePolicy, home: string): boolean {
  return (
    p.in_costs &&
    p.costs_cents != null &&
    !inHomeCurrency(p, home) &&
    p.renewal_premium_cents != null &&
    p.renewal_premium_cents !== p.premium_cents
  );
}

/** The question a renewal in another currency asks: the new amount in Costs, in the household's currency. */
export function renewalCostsQuestion(p: InsurancePolicy, home: string): { title: string; message: string; defaultValue: string; confirmLabel: string } {
  return {
    title: `New amount in Costs, in ${home}`,
    message: `${p.title} goes to ${policyMoney(p, home, p.renewal_premium_cents ?? 0)} ${periodMeta(p.premium_period).phrase}. Costs counts it as ${formatMoneyIn(p.costs_cents ?? 0, home)} now.`,
    defaultValue: moneyInputValue(p.costs_cents),
    confirmLabel: 'Renew',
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
 * Twelve months from this one: what yearly premiums fall due in each. Premiums
 * paid more often are about the same every month, so they are a caption, not
 * bars. Only the household's own currency: bars in two currencies would not
 * compare.
 */
export function renewalRibbon(rows: readonly InsurancePolicy[], home: string, today: string = todayISO()): { months: RibbonMonth[]; monthlyCents: number; peakCents: number } {
  const live = activePolicies(rows).filter((p) => inHomeCurrency(p, home));
  const next = nextRenewal(rows, today);
  const [y, m] = today.split('-').map(Number);
  const months: RibbonMonth[] = [];
  for (let i = 0; i < 12; i++) {
    const d = new Date(Date.UTC(y, m - 1 + i, 1));
    const key = d.toISOString().slice(0, 7);
    months.push({ month: key, initial: formatDate(d, { month: 'narrow', timeZone: 'UTC' }), cents: 0, next: false });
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
  const monthlyCents = Math.round(live.filter((p) => p.premium_period !== 'year').reduce((s, p) => s + yearlyCents(p), 0) / 12);
  return { months, monthlyCents, peakCents: Math.max(0, ...months.map((r) => r.cents)) };
}

/** The year card's caption: when the premiums fall due, plus the part paid monthly or more often. */
export function ribbonCaption(rows: readonly InsurancePolicy[], home: string, today: string = todayISO()): string {
  const { monthlyCents } = renewalRibbon(rows, home, today);
  const base = monthlyCents ? `When each premium is due, plus about ${formatMoneyIn(monthlyCents, home)} a month` : 'When each premium is due';
  const others = activePolicies(rows).some((p) => !inHomeCurrency(p, home) && yearlyCents(p) > 0);
  return others ? `${base}. Bars show ${home} only` : base;
}

/** A row's second line: its status when not plain active, provider, country when another, when it renews. */
export function policyMeta(p: InsurancePolicy, today: string = todayISO(), region?: string): string | null {
  const status = p.status === 'active' ? null : (INSURANCE_STATUSES.find((s) => s.value === p.status)?.label ?? null);
  const abroad = p.country && p.country !== (region ?? '').toUpperCase() ? countryName(p.country) : null;
  const when = p.status === 'cancelled' ? null : (renewalPhrase(p, today) ?? (p.premium_period === 'year' ? null : periodMeta(p.premium_period).label.toLowerCase()));
  const parts = [status, p.provider, abroad, when].filter(Boolean);
  return parts.length ? parts.join(' · ') : null;
}

/** Who a policy covers, from the household's names: "Guy and Tegan", "Guy and someone else". Null when not set. */
export function coveredLabel(p: Pick<InsurancePolicy, 'covered_user_ids' | 'covered_other'>, nameOf: (userId: string) => string): string | null {
  const names = [...(p.covered_user_ids ?? []).map(nameOf), ...(p.covered_other?.trim() ? [p.covered_other.trim()] : [])];
  if (!names.length) return null;
  return names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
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
  { id: 'health', label: 'Health', kinds: ['health', 'supplementary_health'], addKind: 'health', why: 'Hospital and extras on top of the public system' },
  { id: 'life', label: 'Life or income', kinds: ['life', 'mortgage_life', 'income', 'disability', 'pension_cover'], addKind: 'life', why: 'If someone relies on your income' },
];

export interface CoverGap extends CoverSuggestion {
  /** The region's extra note, e.g. that super often includes it. */
  note: string | null;
}

/** Suggested covers the household has neither got nor skipped. A cancelled policy covers nothing any more. */
export function coverGaps(rows: readonly InsurancePolicy[], region?: string): CoverGap[] {
  const seen = new Set(rows.filter((p) => !p.deleted && p.status !== 'cancelled').map((p) => p.kind));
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
export function renewalChecks(p: InsurancePolicy, home: string): string[] {
  const out: string[] = [];
  const change = renewalChange(p, home);
  if (change && change.cents > 0) out.push(`The price is ${change.text}. Ask ${p.provider ?? 'them'} why, and whether they can hold last year’s price`);
  if (!p.renewal_premium_cents) out.push('Wait for the renewal letter, or ask for the new price, before you compare');
  if (p.excess_cents != null) out.push(`Your excess is ${policyMoney(p, home, p.excess_cents)}. A higher excess usually lowers the premium`);
  if (p.required_by) out.push(`${p.required_by} requires this cover. Check what they need before you change insurer`);
  if (p.kind === 'car') out.push('Check the agreed or market value still matches the car');
  if (p.kind === 'home' || p.kind === 'home_contents') out.push('Check the sum insured would still rebuild the house');
  if (p.kind === 'contents' || p.kind === 'home_contents' || p.kind === 'renters') out.push('Check the contents total covers what you own now');
  if (p.kind === 'health' || p.kind === 'supplementary_health') out.push('Check the cover still fits what you used this year');
  const best = bestQuote(p);
  if (best) out.push(`Your best quote is ${policyMoney(p, home, best.cents)} from ${best.provider}. You can ask ${p.provider ?? 'your insurer'} to match it`);
  return out;
}

/** The cheapest logged quote. */
export function bestQuote(p: Pick<InsurancePolicy, 'quotes'>): InsuranceQuote | null {
  const quotes = (p.quotes ?? []).filter((q) => q.cents > 0);
  return quotes.length ? quotes.reduce((a, b) => (b.cents < a.cents ? b : a)) : null;
}

/** Places to compare for this kind, from the policy's country (pass `p.country ?? region`). Empty where that country has none. */
export function compareSites(kind: InsuranceKind, region?: string): InsuranceCompareSite[] {
  const sites = getRegionProvider(region).insurance?.compare ?? [];
  return sites.filter((s) => !s.kinds || s.kinds.includes(kind));
}

/** Under the "Just me" switch: Costs is shared, so a private policy is left out of it (security audit, Dec 11 2026). */
export const PRIVATE_POLICY_COSTS_NOTE = 'Costs is shared with your home, so a Just me policy adds no line there.';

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
    cost_item_adopted: false,
    remind: input.remind,
    remind_days_before: DEFAULT_REMIND_DAYS,
    private: false,
    currency: null,
    country: null,
    costs_cents: null,
    covered_user_ids: [],
    covered_other: null,
    starts_on: null,
    required_by: null,
    document_url: null,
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
  onSetStatus?: (status: InsuranceStatus) => void;
  onDelete?: () => void;
}

/**
 * The row's menu (Hearth §13.7): web draws it on a right-click
 * (useRowContextMenu), the phone on a long press (useRowMenuSheet).
 */
export function policyRowMenu(p: InsurancePolicy, home: string, h: InsuranceRowHandlers): RowMenu {
  return {
    title: p.title,
    kind: 'Policy',
    actions: [
      h.onEdit && { id: 'edit', label: 'Edit', group: 'edit', icon: 'edit', run: h.onEdit },
      h.onCheckPrices && !!p.renews_on && { id: 'check', label: 'Check prices', group: 'open', icon: 'open', run: h.onCheckPrices },
      h.onRenew && !!p.renews_on && p.status !== 'cancelled' && p.status !== 'cancelling' && { id: 'renew', label: renewalCardLabel(p, home), group: 'state', icon: 'repeat', run: h.onRenew },
      h.onSetStatus && p.status !== 'cancelled' && { id: 'cancelled', label: 'Mark cancelled', group: 'state', icon: 'archive', run: () => h.onSetStatus!('cancelled') },
      h.onSetStatus && p.status !== 'active' && { id: 'active', label: p.status === 'cancelled' ? 'Restore as active' : 'Mark active', group: 'state', icon: 'status', run: () => h.onSetStatus!('active') },
      h.onDelete && { id: 'delete', label: 'Remove', group: 'danger', icon: 'delete', run: h.onDelete },
    ],
  };
}

function renewalCardLabel(p: InsurancePolicy, home: string): string {
  return p.renewal_premium_cents ? `Renew at ${policyMoney(p, home, p.renewal_premium_cents)}` : 'Renew as is';
}

/** The next reminder day, for the form's hint: "Reminder on Nov 12". */
export function reminderHint(p: Pick<InsurancePolicy, 'renews_on' | 'remind' | 'remind_days_before'>, today: string = todayISO()): string | null {
  if (!p.remind || !p.renews_on) return null;
  const on = addDaysISO(p.renews_on, -p.remind_days_before);
  return on <= today ? 'A reminder goes on your tasks today' : `A reminder goes on your tasks ${dueDayLabel(on, today)}`;
}

/** The renewal check's line under the new price: "Up $200 (18%) on today's price". */
export function renewalChangeLine(p: Pick<InsurancePolicy, 'premium_cents' | 'renewal_premium_cents'> & Partial<Pick<InsurancePolicy, 'currency'>>, home: string): string | null {
  const change = renewalChange(p, home);
  if (!change) return null;
  if (change.cents === 0) return 'The same as today’s price';
  return `${change.text[0].toUpperCase()}${change.text.slice(1)} on today’s price`;
}

/** The renewal check's button: "Renew to Dec 12, 2027 at $1,320". */
export function renewButtonLabel(p: InsurancePolicy, home: string, today: string = todayISO()): string {
  const next = renewalPatch(p, today);
  const [y, m, d] = (next.renews_on ?? today).split('-').map(Number);
  const when = formatDate(new Date(Date.UTC(y, m - 1, d)), { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  return next.premium_cents ? `Renew to ${when} at ${policyMoney(p, home, next.premium_cents)}` : `Renew to ${when}`;
}

// ── Adopting a Costs line ────────────────────────────────────────────────

/** A Costs line a policy could adopt, with whether it looks like this policy's. */
export interface AdoptableCostLine {
  line: CostItem;
  /** Its name or provider shares a word with the policy's provider or title. */
  match: boolean;
}

const words = (text: string | null | undefined) =>
  (text ?? '')
    .toLowerCase()
    .split(/[^a-z0-9\u0590-\u05ff]+/)
    .filter((w) => w.length >= 3);

/**
 * The household's live Costs lines a policy could adopt instead of making a
 * new one: not archived, not deleted, and not already another policy's. Lines
 * that share a word with the policy's provider (or, without one, its title)
 * come first and are marked as a match.
 */
export function adoptableCostLines(
  policy: Pick<InsurancePolicy, 'id' | 'provider' | 'title'>,
  lines: readonly CostItem[],
  policies: readonly InsurancePolicy[],
): AdoptableCostLine[] {
  const taken = new Set(policies.filter((p) => !p.deleted && p.id !== policy.id && p.cost_item_id).map((p) => p.cost_item_id));
  const mine = new Set(words(policy.provider).length ? words(policy.provider) : words(policy.title));
  return lines
    .filter((l) => !l.deleted && !l.archived && !taken.has(l.id))
    .map((line) => ({ line, match: [...words(line.provider), ...words(line.name)].some((w) => mine.has(w)) }))
    .sort((a, b) => (a.match === b.match ? compareStrings(a.line.name, b.line.name) : a.match ? -1 : 1));
}


/** The adopt picker's choices: matches grouped first, each with its provider and amount. */
export function adoptOptions(lines: readonly AdoptableCostLine[], home: string): PickerOption[] {
  return lines.map(({ line, match }) => ({
    value: line.id,
    primary: line.name,
    secondary: [line.provider, formatMoneyIn(line.amount, home)].filter(Boolean).join(' · '),
    group: match ? { key: 'match', label: 'Looks like this policy' } : { key: 'other', label: 'Other Costs lines' },
    searchText: line.provider ?? undefined,
  }));
}
