// @vitest-environment jsdom
// HOUP-1191: Home's Budget and Bills Spaces, once for the phone and the web.
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CostMonth } from '../modules/costs/cost-month';
import type { CostItem, Group, UserSettings } from '../types';

const state = vi.hoisted(() => ({ month: null as unknown, off: new Set<string>(), oldServer: false, write: vi.fn(), save: vi.fn(async (_: unknown) => true) }));
vi.mock('../data/stores/cost-items-store', () => ({ costItems$: () => ({}) }));
vi.mock('../data/create-group-store', () => ({ useStoreHelpers: () => ({ writeRow: state.write }) }));
vi.mock('../modules-store', () => ({ useModules: () => ({ feature: (id: string) => !state.off.has(id), server: () => !state.oldServer }) }));
vi.mock('../modules/costs/up-overview', () => ({ useCurrentCostMonth: () => state.month, useMonthTotals: () => null }));
vi.mock('../use-user-setting', () => ({ useSaveSettings: () => ({ save: state.save }) }));

const { billsSpace, useBudgetSpace } = await import('./use-money-spaces');

const now = new Date(2026, 9, 19, 9);
const cost = (id: string, over: Partial<CostItem> = {}): CostItem =>
  ({ id, group_id: 'g', name: id, provider: null, category: 'utilities', amount: 5000, cadence: 'monthly', start_date: '2026-10-25', created_at: '2026-01-01', deleted: false, archived: false, ...over }) as unknown as CostItem;
const month = { month: '2026-10', paidCents: 20000, toComeCents: 10000, expectedCents: 30000, categories: [], rows: [] } as unknown as CostMonth;
const openCosts = vi.fn();
const mount = (over: Partial<Parameters<typeof useBudgetSpace>[0]> = {}) =>
  renderHook(() =>
    useBudgetSpace({ group: { id: 'g' } as Group, currentUserId: 'me', costItems: [cost('Power')], budgetCents: 50000, expanded: false, now, settings: {} as UserSettings, openCosts, exitMs: 0, ...over }),
  ).result;

beforeEach(() => {
  state.month = month;
  state.off.clear();
  state.oldServer = false;
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('useBudgetSpace', () => {
  it('shows what is paid out of the goal, with its meter', () => {
    const space = mount().current;
    expect(space.figure).toEqual({ paid: '$200', of: 'of $500' });
    expect(space.meter).toMatchObject({ value: 20000, expected: 30000, total: 50000 });
    expect(space).toMatchObject({ askForGoal: false, bars: [] });
    expect(space.status.length).toBeGreaterThan(0);
  });

  it('with no goal it asks for one, and names the month', () => {
    expect(mount({ budgetCents: null }).current).toMatchObject({ figure: { paid: '$200', of: 'spent in October' }, meter: null, askForGoal: true });
  });

  it('shows no figure, meter, status or bars before the bank\'s payments are in', () => {
    state.month = null;
    expect(mount({ expanded: true }).current).toMatchObject({ figure: null, meter: null, askForGoal: false, status: [], bars: [] });
  });

  it('adds the category bars when it is expanded, and says when a discount ends', () => {
    const space = mount({ expanded: true, costItems: [cost('Power', { provider: 'Origin', discount_end_date: '2026-10-20' })] }).current;
    expect(space.bars).toEqual([{ key: 'utilities', label: expect.any(String), amount: '$50', value: 5000, total: 5000 }]);
    expect(space.discountNote).toBe('Origin discount ends tomorrow.');
  });

  it('the glance card keeps its marks where Costs keeps them, and has no insights with the module off', async () => {
    const space = mount();
    await act(async () => space.current.glance.insights!.onMarks((cur) => ({ ...cur, a: '1' })));
    expect(state.save).toHaveBeenCalledWith({ money_insight_marks: { a: '1' } });
    state.off.add('hub.money-insights');
    expect(mount().current.glance.insights).toBeNull();
  });

  it('saves a new cost and closes, with a fresh form the next time', () => {
    const space = mount();
    act(() => space.current.addCost());
    const first = space.current.sheet.key;
    expect(space.current.sheet.open).toBe(true);
    act(() => space.current.sheet.onSave(cost('new')));
    expect(state.write).toHaveBeenCalledWith(expect.objectContaining({ id: 'new' }));
    expect(space.current.sheet.open).toBe(false);
    act(() => space.current.addCost());
    expect(space.current.sheet.key).not.toBe(first);
  });
});

describe('billsSpace', () => {
  const costs = ['a', 'b', 'c', 'd'].map((id, i) => cost(id, { start_date: `2026-10-2${i}` }));
  it('shows the first three with the rest counted, and all of them when expanded', () => {
    const few = billsSpace(costs, false, now);
    expect(few).toMatchObject({ empty: false, hidden: 1, due: { total: '$200', across: 'due across 4 bills' } });
    expect(few.rows[0]).toMatchObject({ name: 'a', when: 'tomorrow', warn: false, amount: '$50', category: 'utilities' });
    expect(billsSpace(costs, true, now)).toMatchObject({ hidden: 0, rows: { length: 4 } });
  });

  it('says one bill, a discount about to end, and nothing due', () => {
    const one = billsSpace([cost('a', { discount_end_date: '2026-10-21' })], false, now);
    expect(one.due?.across).toBe('due across 1 bill');
    expect(one.rows).toContainEqual(expect.objectContaining({ when: 'Discount ends in 2 days', warn: true, amount: null }));
    expect(billsSpace([], false, now)).toMatchObject({ empty: true, due: null, rows: [] });
  });
});
