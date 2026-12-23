import { describe, expect, it } from 'vitest';
import type { CostItem } from '../../types';
import { buildBillsLens } from '../../home-lens';
import { upcomingBills } from '../../home/hero-modules';
import { costKpis } from './cost-dashboard';
import { costMonth } from './cost-month';
import { billsDue } from './money-insights';

// Costs, Home, the widget and the Assistant's agenda each show the bills
// coming up. They must agree on what a bill is and what it costs.

function cost(overrides: Partial<CostItem>): CostItem {
  return {
    id: 'id', group_id: 'g', name: 'Cost', category: 'subscription', amount: 10_000, cadence: 'monthly', is_estimate: false,
    start_date: null, end_date: null, discount_end_date: null, provider: null, assigned_to: null, linked_section: null,
    notes: null, sort_order: 0, created_by: null, created_at: '2026-06-01T00:00:00.000Z', updated_at: '2026-06-01T00:00:00.000Z',
    deleted: false, ...overrides,
  };
}

const now = new Date(2026, 11, 23, 9);
const items = [
  cost({ id: 'pay', name: 'Salary', category: 'income', amount: 500_000, start_date: '2026-06-28' }),
  cost({ id: 'gym', name: 'Old gym', amount: 6_000, start_date: '2026-06-27', archived: true, discount_end_date: '2026-12-27' }),
  cost({ id: 'net', name: 'Netflix', amount: 2_000, start_date: '2026-06-26', price_changes: [{ from: '2026-12-01', amount: 2_600 }] }),
  cost({ id: 'rent', name: 'Rent', category: 'rent', amount: 240_000, start_date: '2026-01-29' }),
];
const expected = [['Netflix', 2_600], ['Rent', 240_000]];

describe('the lists of bills coming up', () => {
  it('leave out pay and archived costs, and use the price on the due day, in Costs, Home and the hero', () => {
    expect(billsDue(items, [], now, 14).map((b) => [b.item.name, b.amountCents])).toEqual(expected);
    expect(buildBillsLens(items, now, 14).rows.map((r) => [r.name, r.cents])).toEqual(expected);
    expect(upcomingBills(items, now).map((r) => [r.label, r.amount])).toEqual(expected);
  });

  it("add up a year of subscriptions at today's price", () => {
    const month = costMonth({ items, ledger: [], month: '2026-12', now });
    expect(costKpis({ months: [month], month, items, goalCents: null, now }).subscriptionsYearCents).toBe(12 * 2_600);
  });
});
