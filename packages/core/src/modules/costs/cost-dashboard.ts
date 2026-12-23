// Costs as an analyst desk (Guy's pick 2026-12-04, option A): headline
// numbers over the month chart, and for each category its usual month, the
// change against it and a 12-month trend. Everything comes from the months
// core costMonth already builds, the same numbers the rest of the screen shows.

import type { ScreenPanel } from '../../screen-panels';
import type { CostItem } from '../../types';
import { costPricedOn, type CostMonth } from './cost-month';
import { costCategoryKey } from './cost-month-view';
import { annualAmount } from './costs';
import { billsDue, type BillDue } from './money-insights';

/** The middle value: one big month (a holiday, a new laptop) does not move it. */
function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
}

/** The finished months before `month`, newest last, at most 12. Months before the bank's payments start hold only hand-added lines, so they are left out. */
function pastMonths(months: readonly CostMonth[], month: string): CostMonth[] {
  return months.filter((m) => m.when === 'past' && !m.beforeLedger && m.month < month && m.expectedCents > 0).slice(-12);
}

/** A usual month under this is too small to compare against: a $1 usual makes $229 read as +22756%. */
export const CATEGORY_USUAL_MIN_CENTS = 2000;

export interface CategoryTrend {
  /** The usual month for this category: the median of the finished months it had money in. */
  usualCents: number | null;
  /** This month (paid and to come) against usual, as a whole percent. Null with under 3 months to compare, or a usual month under CATEGORY_USUAL_MIN_CENTS. */
  changePercent: number | null;
  /** Up to 12 months, oldest first, ending with the picked month. */
  series: number[];
}

/** Each category's usual month, change and trend, by costCategoryKey. */
export function categoryTrends(months: readonly CostMonth[], month: CostMonth): Map<string, CategoryTrend> {
  const past = pastMonths(months, month.month);
  const keys = new Set(month.categories.map((c) => costCategoryKey(c.category)));
  const out = new Map<string, CategoryTrend>();
  for (const key of keys) {
    const per = past.map((m) => {
      const c = m.categories.find((x) => costCategoryKey(x.category) === key);
      return c ? c.paidCents + c.toComeCents : 0;
    });
    const here = month.categories.find((x) => costCategoryKey(x.category) === key);
    const now = here ? here.paidCents + here.toComeCents : 0;
    const withMoney = per.filter((v) => v > 0);
    const usual = median(withMoney);
    const enough = withMoney.length >= 3 && usual != null && usual >= CATEGORY_USUAL_MIN_CENTS;
    out.set(key, {
      usualCents: usual,
      changePercent: enough ? Math.round(((now - usual!) / usual!) * 100) : null,
      series: [...per, now],
    });
  }
  return out;
}

export interface CostKpis {
  /** Where the month should end: paid and to come. */
  forecastCents: number;
  /** Against the goal: negative is under. Null with no goal. */
  forecastVsGoalCents: number | null;
  /** The usual month: the median of up to 12 finished months. Null with under 3. */
  usualCents: number | null;
  usualSeries: number[];
  /** Bills due in the next 14 days. */
  bills: BillDue[];
  billsCents: number;
  /** The category furthest from its usual month, by at least 15% and $20. */
  mover: { category: CostMonth['categories'][number]['category']; percent: number; series: number[] } | null;
  /** Subscriptions, over a year. */
  subscriptionsYearCents: number;
  subscriptions: number;
}

export function costKpis(input: { months: readonly CostMonth[]; month: CostMonth; items: readonly CostItem[]; goalCents: number | null; now?: Date }): CostKpis {
  const { months, month, items, goalCents, now = new Date() } = input;
  const past = pastMonths(months, month.month);
  const usual = past.length >= 3 ? median(past.map((m) => m.expectedCents)) : null;
  const bills = month.when === 'current' ? billsDue(items, [], now, 14) : [];
  const trends = categoryTrends(months, month);
  let mover: CostKpis['mover'] = null;
  for (const c of month.categories) {
    const t = trends.get(costCategoryKey(c.category));
    if (!t || t.changePercent == null || t.usualCents == null) continue;
    const diff = Math.abs(c.paidCents + c.toComeCents - t.usualCents);
    if (Math.abs(t.changePercent) < 15 || diff < 2000) continue;
    if (!mover || Math.abs(t.changePercent) > Math.abs(mover.percent)) mover = { category: c.category, percent: t.changePercent, series: t.series };
  }
  const subs = items.filter((i) => !i.deleted && !i.archived && i.category === 'subscription' && i.cadence !== 'one_off');
  return {
    forecastCents: month.expectedCents,
    forecastVsGoalCents: goalCents ? month.expectedCents - goalCents : null,
    usualCents: usual,
    usualSeries: past.map((m) => m.expectedCents),
    bills,
    billsCents: bills.reduce((s, b) => s + b.amountCents, 0),
    mover,
    subscriptionsYearCents: Math.round(subs.reduce((s, i) => s + annualAmount(costPricedOn(i, now)), 0)),
    subscriptions: subs.length,
  };
}

/** "+18%", "-10%", "0%"; three times usual or more reads "3x". */
export function changeLabel(percent: number): string {
  if (percent >= 200) return `${Math.round(percent / 100 + 1)}x`;
  return `${percent > 0 ? '+' : ''}${percent}%`;
}

/** The Costs screen's panels above the categories (screen-panels.ts). The categories always show: they hold every line the totals count. */
export const COSTS_PANELS: ScreenPanel[] = [
  { id: 'kpis', label: 'Headline numbers' },
  { id: 'chart', label: 'Each month' },
  { id: 'glance', label: 'Latest and Worth a look' },
];
