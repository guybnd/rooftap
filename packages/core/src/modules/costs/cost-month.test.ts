import { describe, expect, it } from 'vitest';
import { costLineItemIds, costMonth, costPriceOn, paymentOnShopRow, type LedgerRow } from './cost-month';
import { categoryAmounts, categoryMeta, lineMeta, lineMetaTone } from './cost-month-view';
import { paymentCategory, shopCategories } from './month-spending';
import { bankTransactionView, ledgerRows, type BankTransaction } from './up-bank';
import type { CostItem } from '../../types';

function cost(overrides: Partial<CostItem>): CostItem {
  return {
    id: 'id',
    group_id: 'g',
    name: 'Cost',
    category: 'other',
    amount: 10_000,
    cadence: 'one_off',
    is_estimate: false,
    start_date: null,
    end_date: null,
    discount_end_date: null,
    provider: null,
    assigned_to: null,
    linked_section: null,
    notes: null,
    sort_order: 0,
    created_by: null,
    created_at: '2026-06-01T00:00:00.000Z',
    updated_at: '2026-06-01T00:00:00.000Z',
    deleted: false,
    ...overrides,
  };
}

function row(overrides: Partial<LedgerRow>): LedgerRow {
  return {
    month: '2026-10',
    vendor: 'Shop',
    costItemId: null,
    sourceCategory: null,
    outCents: 0,
    inCents: 0,
    count: 1,
    lastAt: '2026-10-10T01:00:00.000Z',
    source: 'up',
    ...overrides,
  };
}

const now = new Date(2026, 9, 22); // 22 Oct 2026

describe('costMonth', () => {
  const internet = cost({ id: 'net', name: 'Internet', category: 'internet', amount: 8_500, cadence: 'monthly', start_date: '2026-06-28' });
  const coles = cost({ id: 'coles', name: 'Coles', category: 'grocery_estimate', amount: 23_600, bank_source: 'up', is_estimate: true, start_date: '2026-10-21' });
  const ledger = [
    row({ vendor: 'Coles', costItemId: 'coles', outCents: 46_200, count: 5, lastAt: '2026-10-21T02:00:00.000Z' }),
    row({ vendor: 'Aussie Broadband', costItemId: 'net', month: '2026-09', outCents: 8_500, lastAt: '2026-09-28T02:00:00.000Z' }),
    row({ vendor: 'Coles', costItemId: 'coles', month: '2026-09', outCents: 60_000, count: 6 }),
  ];

  it("sums a shop's payments and never counts the shop line's own amount", () => {
    const m = costMonth({ items: [coles], ledger, month: '2026-10', now });
    const groceries = m.categories.find((c) => c.category === 'grocery_estimate')!;
    const shop = groceries.lines.find((l) => l.kind === 'shop')!;
    expect(shop).toMatchObject({ name: 'Coles', paidCents: 46_200, count: 5, source: 'up' });
    expect(groceries.paidCents).toBe(46_200);
  });

  it("shows a bill the bank pays as due when this month's payment hasn't come out, never last month's", () => {
    const m = costMonth({ items: [internet, coles], ledger, month: '2026-10', now });
    const line = m.categories.find((c) => c.category === 'internet')!.lines[0];
    expect(line).toMatchObject({ kind: 'recurring', paidCents: 0, toComeCents: 8_500, date: '2026-10-28' });
    const sep = costMonth({ items: [internet, coles], ledger, month: '2026-09', now });
    expect(sep.categories.find((c) => c.category === 'internet')!.lines[0]).toMatchObject({ paidCents: 8_500, toComeCents: 0 });
  });

  it("adds what's left of a category's usual shop spend in the current month only", () => {
    const m = costMonth({ items: [coles], ledger, month: '2026-10', now });
    const usual = m.categories.find((c) => c.category === 'grocery_estimate')!.lines.find((l) => l.kind === 'usual')!;
    // Sep only (weight 3 of 6 counted months): 60,000 * 3 / 6 = 30,000, less 46,200 paid: nothing left.
    expect(usual).toBeUndefined();
    const nov = costMonth({ items: [coles], ledger, month: '2026-11', now });
    expect(nov.toComeCents).toBe(30_000);
    expect(costMonth({ items: [coles], ledger, month: '2026-09', now }).toComeCents).toBe(0);
  });

  it('counts a cost added by hand once its date has passed, and later dates as to come', () => {
    const gym = cost({ id: 'gym', name: 'Gym', category: 'health', amount: 5_000, cadence: 'fortnightly', start_date: '2026-10-06' });
    const m = costMonth({ items: [gym], ledger: [], month: '2026-10', now });
    expect(m.paidCents).toBe(10_000); // Oct 6, Oct 20
    expect(m.toComeCents).toBe(0);
    const nov = costMonth({ items: [gym], ledger: [], month: '2026-11', now });
    expect(nov.toComeCents).toBe(10_000); // Nov 3, Nov 17
  });

  it('leaves archived costs out but still counts the payments filed under them', () => {
    const old = cost({ id: 'old', name: 'Old plan', category: 'utilities', amount: 9_000, cadence: 'monthly', start_date: '2026-10-01', archived: true });
    const paidToOld = row({ vendor: 'Power Co', costItemId: 'old', outCents: 12_000 });
    const m = costMonth({ items: [old], ledger: [paidToOld], month: '2026-10', now });
    expect(m.paidCents).toBe(12_000);
    expect(m.toComeCents).toBe(0);
  });

  it('takes a price change from its date on', () => {
    const net = { ...internet, price_changes: [{ from: '2026-11-01', amount: 9_000 }] };
    expect(costPriceOn(net, new Date(2026, 9, 28))).toBe(8_500);
    expect(costPriceOn(net, new Date(2026, 10, 28))).toBe(9_000);
    const dec = costMonth({ items: [net], ledger: [], month: '2026-12', now });
    expect(dec.toComeCents).toBe(9_000);
  });

  it('keeps money in apart: pay is income, a refund from a known shop takes its category down', () => {
    const m = costMonth({
      items: [coles],
      ledger: [
        ...ledger,
        row({ vendor: 'Coles', inCents: 4_000, count: 0 }),
        row({ vendor: 'ACME Payroll', inCents: 550_000, count: 0 }),
      ],
      month: '2026-10',
      now,
    });
    expect(m.categories.find((c) => c.category === 'grocery_estimate')!.paidCents).toBe(42_200);
    expect(m.incomeCents).toBe(550_000);
    expect(m.income!.lines[0].name).toBe('ACME Payroll');
    expect(m.categories.some((c) => c.category === 'income')).toBe(false);
  });

  it('takes money out of an income line off the income', () => {
    const pay = cost({ id: 'pay', name: 'Employer', category: 'income', cadence: 'monthly', amount: 500_000, start_date: '2026-06-15' });
    const m = costMonth({ items: [pay], ledger: [row({ month: '2026-09', vendor: 'Employer', costItemId: 'pay', outCents: 1_000, inCents: 500_000 })], month: '2026-09', now });
    expect(m.incomeCents).toBe(499_000);
    expect(m.paidCents).toBe(0);
  });

  it('counts an Income cost added by hand as income, not spending', () => {
    const salary = cost({ id: 'pay', name: 'Salary', category: 'income', amount: 600_000, cadence: 'monthly', start_date: '2026-06-15' });
    const m = costMonth({ items: [salary], ledger: [], month: '2026-10', now });
    expect(m.paidCents).toBe(0);
    expect(m.incomeCents).toBe(600_000);
    expect(m.incomeExpectedCents).toBe(600_000);
  });

  it('expects income only from regular payers, never from a one-off lump sum', () => {
    const m = costMonth({
      items: [],
      ledger: [
        row({ month: '2026-08', vendor: 'ACME Payroll', inCents: 500_000 }),
        row({ month: '2026-09', vendor: 'ACME Payroll', inCents: 520_000 }),
        row({ month: '2026-09', vendor: 'Savings move', inCents: 2_500_000 }),
        row({ month: '2026-10', vendor: 'ACME Payroll', inCents: 200_000 }),
      ],
      month: '2026-10',
      now,
    });
    expect(m.incomeCents).toBe(200_000);
    // Median of 500,000 and 520,000 is 510,000, less 200,000 already in.
    expect(m.incomeExpectedCents).toBe(510_000);
  });

  it("falls back to the bank's category when a payment's cost line is gone", () => {
    const m = costMonth({ items: [], ledger: [row({ vendor: 'Thieves Coffee', costItemId: 'deleted-line', sourceCategory: 'restaurants-and-cafes', outCents: 3_800 })], month: '2026-10', now });
    expect(m.categories.map((c) => c.category)).toEqual(['outing']);
  });

  it('puts payments with no category in their own group first', () => {
    const m = costMonth({ items: [coles], ledger: [...ledger, row({ vendor: 'Mystery', outCents: 1_000 })], month: '2026-10', now });
    expect(m.categories[0].category).toBeNull();
  });

  it("files a payment moved on its own under its pick, outside its bill", () => {
    const m = costMonth({ items: [internet, coles], ledger: [row({ vendor: 'Aussie Broadband', costItemId: 'net', category: 'insurance', outCents: 2_000 })], month: '2026-10', now });
    const ins = m.categories.find((c) => c.category === 'insurance')!;
    expect(ins.lines[0]).toMatchObject({ kind: 'shop', name: 'Aussie Broadband', paidCents: 2_000 });
    expect(m.categories.find((c) => c.category === 'internet')!.lines[0]).toMatchObject({ kind: 'recurring', paidCents: 0 });
  });
});

describe('costLineItemIds (HOUP-894)', () => {
  it('lists each cost line once, income included, shops left out', () => {
    const line = (kind: string, id?: string) => ({ kind, item: id ? { id } : undefined, lines: [] }) as never;
    const month = {
      categories: [{ lines: [line('cost', 'b'), line('shop', 's'), line('recurring', 'a'), line('usual')] }, { lines: [line('cost', 'a')] }],
      income: { lines: [line('cost', 'pay')] },
    } as never;
    expect(costLineItemIds(month)).toEqual(['a', 'b', 'pay']);
  });
});

describe("a shop's row and the payments behind it", () => {
  let n = 0;
  const pay = (description: string, amount_cents: number, overrides: Partial<BankTransaction> = {}): BankTransaction =>
    ({
      id: `t${++n}`, group_id: 'g', user_id: 'u', source: 'up', external_id: `e${n}`, account_id: 'a', account_name: 'Spending', description,
      message: null, amount_cents, currency: 'AUD', category: null, parent_category: null, status: 'SETTLED', is_transfer: false, hidden: false,
      note: null, tags: [], occurred_at: '2026-10-10T01:00:00Z', settled_at: null, cost_item_id: null, cost_category: null, ...overrides,
    }) as BankTransaction;
  const shop = cost({ id: 'late', name: 'Late Shop', category: 'other', bank_source: 'up', start_date: '2026-10-01' });
  const gym = cost({ id: 'gym', name: 'Gym', category: 'subscription', cadence: 'monthly', start_date: '2026-10-01' });
  const items = [shop, gym];
  const payments = [
    pay('Late Shop', -1_000, { cost_item_id: 'late' }),
    pay('Late Shop', -3_000, { cost_item_id: 'late', cost_category: 'purchase' }),
    // Nobody filed this one: it follows the shop's others, not the bank's category.
    pay('LATE SHOP\\', -500, { category: 'restaurants-and-cafes' }),
    pay('Late Shop', 200, { cost_item_id: 'late' }),
    pay('Late Shop', -9_900, { hidden: true }),
    pay('Gym', -2_000, { cost_item_id: 'gym' }),
    pay('Gym', -700, { cost_item_id: 'gym', cost_category: 'purchase' }),
  ];
  const ledger = ledgerRows(payments, 'UTC');
  const itemById = new Map(items.map((i) => [i.id, i]));
  const shops = shopCategories(ledger, itemById);
  const views = payments.map((p) => bankTransactionView(p, 'u'));
  const rows = costMonth({ items, ledger, month: '2026-10', now }).categories.flatMap((c) => c.lines).filter((l) => l.kind === 'shop');

  it('lists exactly the payments the row adds up', () => {
    expect(rows.map((l) => [l.name, l.category, l.paidCents]).sort()).toEqual([['Gym', 'purchase', 700], ['Late Shop', 'other', 1_300], ['Late Shop', 'purchase', 3_000]]);
    for (const l of rows) {
      const listed = views.filter((t) => paymentOnShopRow(l, t, itemById, shops));
      expect(listed.reduce((s, t) => s - t.amountCents, 0)).toBe(l.paidCents);
    }
  });

  it('gives a payment the category of the row it is in', () => {
    expect(views.map((t) => paymentCategory(t, itemById, shops))).toEqual(['other', 'purchase', 'other', 'other', 'other', 'subscription', 'purchase']);
  });

  it('files nothing under a deleted line', () => {
    const gone = new Map([['late', { ...shop, deleted: true }]]);
    expect(paymentCategory({ category: 'groceries', costItemId: 'late' }, gone)).toBe('grocery_estimate');
  });
});

describe('an estimate and the spending it was a guess at (HOUP-1147)', () => {
  const plan = cost({ id: 'plan', name: 'Groceries', category: 'grocery_estimate', amount: 64_000, cadence: 'monthly', is_estimate: true });
  const trip = (id: string, amount: number, day: string) => cost({ id, name: `Groceries · ${day}`, category: 'grocery_estimate', amount, start_date: day, linked_section: 'groceries' });
  const groceries = (items: CostItem[], month = '2026-10') => {
    const m = costMonth({ items, ledger: [], month, now });
    return { m, c: m.categories.find((x) => x.category === 'grocery_estimate')! };
  };

  it('counts the plan once while the trips are under it, and names the trips', () => {
    const { m, c } = groceries([plan, trip('a', 15_500, '2026-10-03'), trip('b', 10_000, '2026-10-17')]);
    expect(m.expectedCents).toBe(64_000);
    expect(c.planSpentCents).toBe(25_500);
    expect(categoryMeta(c, m.when)).toBe('$255 in trips so far');
    expect(categoryAmounts(c)).toEqual({ cents: 64_000, toComeCents: 0 });
    expect(c.lines.find((l) => l.item?.id === 'plan')).toMatchObject({ paidCents: 38_500, planCents: 64_000 });
    expect(c.lines).toHaveLength(3);
  });

  it('does not move the month when a trip is logged', () => {
    expect(groceries([plan]).m.expectedCents).toBe(64_000);
    expect(groceries([plan, trip('a', 15_500, '2026-10-03')]).m.expectedCents).toBe(64_000);
  });

  it('counts the trips once they pass the plan', () => {
    const { m, c } = groceries([plan, trip('a', 40_000, '2026-10-03'), trip('b', 30_000, '2026-10-17')]);
    expect(m.paidCents).toBe(70_000);
    expect(m.expectedCents).toBe(70_000);
    expect(c.planSpentCents).toBeUndefined();
    expect(c.lines.find((l) => l.item?.id === 'plan')).toMatchObject({ kind: 'target', paidCents: 0, toComeCents: 0 });
    expect(categoryMeta(c, m.when)).toBe('3 costs');
  });

  it('works the same in a finished month and ahead of a planned trip', () => {
    const past = groceries([plan, trip('a', 25_500, '2026-09-03')], '2026-09');
    expect(past.m.paidCents).toBe(64_000);
    expect(categoryMeta(past.c, 'past')).toBe('$255 in trips');
    expect(groceries([plan, trip('a', 25_500, '2026-10-30')]).m.expectedCents).toBe(64_000);
  });

  it('keeps what is still to come of a weekly plan to come', () => {
    const weekly = cost({ ...plan, amount: 10_000, cadence: 'weekly', start_date: '2026-10-01' });
    // 1, 8, 15, 22 and 29 Oct: four passed, one ahead.
    const { m } = groceries([weekly, trip('a', 12_000, '2026-10-05')]);
    expect(m).toMatchObject({ paidCents: 40_000, toComeCents: 10_000 });
  });

  it('spreads the spending over two plans of one category, never twice', () => {
    const second = cost({ ...plan, id: 'plan2', amount: 10_000 });
    expect(groceries([plan, second, trip('a', 70_000, '2026-10-05')]).m.expectedCents).toBe(74_000);
  });

  it('counts other money in on top of an income estimate', () => {
    const pay = cost({ id: 'pay', name: 'Pay', category: 'income', amount: 500_000, cadence: 'monthly', is_estimate: true });
    const refund = cost({ id: 'tax', name: 'Tax refund', category: 'income', amount: 80_000, start_date: '2026-10-05' });
    expect(costMonth({ items: [pay, refund], ledger: [], month: '2026-10', now }).incomeCents).toBe(580_000);
  });

  it("leaves a bill category's usual spend past one bill's estimate", () => {
    const water = cost({ id: 'water', name: 'Water', category: 'utilities', amount: 5_000, cadence: 'monthly', is_estimate: true });
    const ledger = ['2026-07', '2026-08', '2026-09'].map((month) => row({ vendor: 'Origin', sourceCategory: 'utilities', month, outCents: 20_000 }));
    expect(costMonth({ items: [water], ledger, month: '2026-10', now }).expectedCents).toBe(20_000);
  });

  it('leaves a category with no plan alone', () => {
    const m = costMonth({ items: [trip('a', 25_500, '2026-10-03')], ledger: [], month: '2026-10', now });
    expect(m.expectedCents).toBe(25_500);
  });
});

describe('an archived cost (HOUP-1148)', () => {
  const internet = cost({ id: 'net', name: 'Internet', category: 'internet', amount: 7_900, cadence: 'monthly', start_date: '2026-06-10', archived: true, archived_on: '2026-10-22' });
  const paid = (item: CostItem, month: string) => costMonth({ items: [item], ledger: [], month, now }).expectedCents;

  it('keeps the months up to the day it was archived and leaves the ones after', () => {
    expect(['2026-08', '2026-09', '2026-10', '2026-11'].map((m) => paid(internet, m))).toEqual([7_900, 7_900, 7_900, 0]);
  });

  it('leaves out a date later in the same month', () => {
    expect(paid({ ...internet, start_date: '2026-06-28' }, '2026-10')).toBe(0);
    expect(paid({ ...internet, start_date: '2026-06-22' }, '2026-10')).toBe(7_900);
  });

  it('says when it ended', () => {
    const line = costMonth({ items: [internet], ledger: [], month: '2026-09', now }).categories[0].lines[0];
    expect(lineMeta(line, 'September', now)).toBe('Ended 22 Oct');
  });

  it('is due no more once archived, but keeps the payments the bank saw', () => {
    const ledger = [row({ vendor: 'Aussie Broadband', costItemId: 'net', month: '2026-09', outCents: 7_900 })];
    expect(costMonth({ items: [internet], ledger, month: '2026-10', now }).toComeCents).toBe(0);
    expect(costMonth({ items: [internet], ledger, month: '2026-09', now }).paidCents).toBe(7_900);
  });

  it('counts nowhere on a server that keeps no day', () => {
    expect(paid({ ...internet, archived_on: undefined }, '2026-09')).toBe(0);
  });
});

describe("a bill the bank pays, before the bank's payments begin (HOUP-1149)", () => {
  const rent = cost({ id: 'rent', name: 'Rent', category: 'rent', amount: 200_000, cadence: 'monthly', start_date: '2026-05-01' });
  const ledger = [row({ vendor: 'Ray White', costItemId: 'rent', month: '2026-09', outCents: 200_000 })];
  const month = (key: string, items = [rent], l = ledger) => costMonth({ items, ledger: l, month: key, now, since: '2026-08' });

  it('shows the amount typed, marked as planned', () => {
    const m = month('2026-07');
    expect(m.paidCents).toBe(200_000);
    expect(m.categories[0].lines[0]).toMatchObject({ planned: true, source: 'manual' });
    expect(lineMeta(m.categories[0].lines[0], 'July', now)).toBe('Planned, before your bank data');
    expect(lineMetaTone(m.categories[0].lines[0])).toBe('plain');
    expect(lineMetaTone(month('2026-09').categories[0].lines[0])).toBe('paid');
  });

  it('shows nothing before the bill itself began, nor in a covered month with no payment', () => {
    expect(month('2026-04').categories).toEqual([]);
    expect(month('2026-08').paidCents).toBe(0);
  });

  it('never adds the plan to a payment that did come through', () => {
    const early = [...ledger, row({ vendor: 'Ray White', costItemId: 'rent', month: '2026-07', outCents: 190_000 })];
    expect(month('2026-07', [rent], early).paidCents).toBe(190_000);
  });

  it("stands in for a weekly bill's payments from before the data began", () => {
    // 2, 9, 16, 23 and 30 July; the bank holds the last two.
    const weekly = cost({ ...rent, amount: 50_000, cadence: 'weekly', start_date: '2026-05-07' });
    const some = [row({ vendor: 'Ray White', costItemId: 'rent', month: '2026-07', outCents: 100_000, count: 2 })];
    const m = month('2026-07', [weekly], some);
    expect(m.paidCents).toBe(250_000);
    expect(m.categories[0].lines[0].planned).toBe(true);
  });
});
