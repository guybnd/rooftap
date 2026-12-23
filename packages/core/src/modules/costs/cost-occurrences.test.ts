import { afterEach, describe, expect, it } from 'vitest';
import type { CostItem } from '../../types';
import { costMonth } from './cost-month';
import { monthlyAmount } from './costs';
import { newCostLine, rentCostLine, setupCostLine } from './cost-form';
import { billsDue } from './money-insights';
import { occurrencesIn } from './month-spending';

// The dates a cost falls on, in the zones whose clocks change and in short months.

function cost(overrides: Partial<CostItem>): CostItem {
  return {
    id: 'id', group_id: 'g', name: 'Cost', category: 'other', amount: 10_000, cadence: 'one_off', is_estimate: false,
    start_date: null, end_date: null, discount_end_date: null, provider: null, assigned_to: null, linked_section: null,
    notes: null, sort_order: 0, created_by: null, created_at: '2026-06-01T00:00:00.000Z', updated_at: '2026-06-01T00:00:00.000Z',
    deleted: false, ...overrides,
  };
}

const key = (d: Date | null) => (d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : 'no date');
const datesIn = (item: CostItem, year: number, month: number) => occurrencesIn(item, new Date(year, month - 1, 1), new Date(year, month, 0)).map(key);
const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

const tz = process.env.TZ;
afterEach(() => {
  process.env.TZ = tz;
});

describe('occurrencesIn over a year of clock changes', () => {
  it.each(['Australia/Melbourne', 'America/New_York', 'Europe/London', 'America/Santiago'])('never repeats a date in %s', (zone) => {
    process.env.TZ = zone;
    // A Sunday, the day clocks change in all of these.
    const weekly = MONTHS.flatMap((m) => datesIn(cost({ cadence: 'weekly', start_date: '2026-01-04' }), 2026, m));
    expect(weekly).toHaveLength(52);
    expect(new Set(weekly).size).toBe(52);
    for (const day of ['2026-01-01', '2026-01-05', '2026-01-25']) {
      expect(MONTHS.flatMap((m) => datesIn(cost({ cadence: 'monthly', start_date: day }), 2026, m))).toHaveLength(12);
    }
  });

  it('counts a weekly cost four times in the April the clocks go back', () => {
    process.env.TZ = 'Australia/Melbourne';
    expect(datesIn(cost({ cadence: 'weekly', start_date: '2026-04-05' }), 2026, 4)).toEqual(['2026-04-05', '2026-04-12', '2026-04-19', '2026-04-26']);
  });

  it('keeps the last day of the bills window over a clock change', () => {
    process.env.TZ = 'Australia/Melbourne';
    const bill = cost({ cadence: 'monthly', category: 'rent', start_date: '2026-01-11' });
    // Seven days on from Saturday 4 April is the 11th, one hour more than 7 x 24.
    expect(billsDue([bill], [], new Date(2026, 3, 4, 9), 7).map((b) => key(b.due))).toEqual(['2026-04-11']);
  });
});

describe('a cost due at the end of the month', () => {
  it.each(['2026-01-29', '2026-01-30', '2026-01-31'])('falls once in every month when it starts on %s', (start) => {
    const item = cost({ cadence: 'monthly', start_date: start });
    const dates = MONTHS.map((m) => datesIn(item, 2026, m));
    expect(dates.map((d) => d.length)).toEqual(MONTHS.map(() => 1));
    expect(dates[1]).toEqual(['2026-02-28']);
    expect(dates[2]).toEqual([`2026-03-${start.slice(8)}`]);
  });

  it('comes back to 29 February', () => {
    const item = cost({ cadence: 'yearly', start_date: '2024-02-29' });
    expect(datesIn(item, 2026, 2)).toEqual(['2026-02-28']);
    expect(datesIn(item, 2028, 2)).toEqual(['2028-02-29']);
  });
});

describe('a cost with no start date', () => {
  const now = new Date(2026, 11, 23);
  const total = (item: CostItem, month: string) => costMonth({ items: [item], ledger: [], month, now }).expectedCents;

  it.each(['weekly', 'fortnightly', 'monthly', 'quarterly', 'yearly'] as const)('counts its share of the month when it is %s', (cadence) => {
    const item = cost({ cadence, amount: 60_000 });
    for (const month of ['2026-11', '2026-12', '2027-01']) expect(total(item, month)).toBe(Math.round(monthlyAmount(item)));
  });

  it('shows an undated one-off in this month, uncounted, so it can be fixed', () => {
    const item = cost({ name: 'Home setup', category: 'moving', amount: 435_000 });
    const m = costMonth({ items: [item], ledger: [], month: '2026-12', now });
    expect(m.expectedCents).toBe(0);
    expect(m.categories.flatMap((c) => c.lines)).toMatchObject([{ name: 'Home setup', undated: true, paidCents: 0, toComeCents: 0 }]);
    for (const month of ['2026-11', '2027-01']) expect(costMonth({ items: [item], ledger: [], month, now }).categories).toEqual([]);
  });

  it('never happens to a suggestion added in one tap: rent counts each week, setup counts today', () => {
    const opts = { id: 'n', groupId: 'g', createdBy: null, today: '2026-12-01' };
    expect(total(newCostLine(rentCostLine(82_000), opts), '2026-12')).toBe(5 * 82_000);
    expect(total(newCostLine(setupCostLine(435_000), opts), '2026-12')).toBe(435_000);
  });
});
