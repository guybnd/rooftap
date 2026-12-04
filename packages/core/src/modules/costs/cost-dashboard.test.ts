import { describe, expect, it } from 'vitest';
import type { CostMonth } from './cost-month';
import type { CostItem } from '../../types';
import { categoryTrends, changeLabel, costKpis } from './cost-dashboard';

const cat = (category: CostMonth['categories'][number]['category'], paid: number, toCome = 0) => ({ category, paidCents: paid, toComeCents: toCome, lines: [] });
const m = (month: string, when: CostMonth['when'], cats: ReturnType<typeof cat>[]): CostMonth => {
  const paid = cats.reduce((s, c) => s + c.paidCents, 0);
  const toCome = cats.reduce((s, c) => s + c.toComeCents, 0);
  return { month, when, paidCents: paid, toComeCents: toCome, expectedCents: paid + toCome, incomeCents: 0, incomeExpectedCents: null, categories: cats, income: null };
};
const months = [
  m('2026-08', 'past', [cat('rent', 184000), cat('grocery_estimate', 60000)]),
  m('2026-09', 'past', [cat('rent', 184000), cat('grocery_estimate', 58000)]),
  m('2026-10', 'past', [cat('rent', 184000), cat('grocery_estimate', 61000), cat('purchase', 150000)]),
  m('2026-11', 'past', [cat('rent', 184000), cat('grocery_estimate', 59000)]),
  m('2026-12', 'current', [cat('rent', 184000), cat('grocery_estimate', 70400, 2000)]),
];
const current = months[4];

describe('cost dashboard', () => {
  it('gives each category its usual month, change and trend', () => {
    const t = categoryTrends(months, current);
    expect(t.get('rent')).toEqual({ usualCents: 184000, changePercent: 0, series: [184000, 184000, 184000, 184000, 184000] });
    const g = t.get('grocery_estimate')!;
    expect(g.usualCents).toBe(59500);
    expect(g.changePercent).toBe(22);
  });

  it('needs three months before it calls a change', () => {
    const t = categoryTrends(months.slice(2), current);
    expect(t.get('rent')?.changePercent).toBeNull();
  });

  it('uses the median month, so one big month does not move usual', () => {
    const k = costKpis({ months, month: current, items: [], goalCents: 420000 });
    expect(k.usualCents).toBe(243500);
    expect(k.forecastCents).toBe(256400);
    expect(k.forecastVsGoalCents).toBe(256400 - 420000);
    expect(k.mover?.category).toBe('grocery_estimate');
  });

  it('adds subscriptions over a year', () => {
    const sub = { id: 's', category: 'subscription', cadence: 'monthly', amount: 1699, deleted: false } as unknown as CostItem;
    expect(costKpis({ months, month: current, items: [sub], goalCents: null }).subscriptionsYearCents).toBe(20388);
  });

  it('labels a change', () => {
    expect(changeLabel(18)).toBe('+18%');
    expect(changeLabel(-10)).toBe('-10%');
  });
});
