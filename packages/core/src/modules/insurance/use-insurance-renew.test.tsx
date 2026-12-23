// @vitest-environment jsdom
// Renewing a policy that Costs counts in the household's own currency: only
// the person knows the new amount there, so every Renew button asks for it.
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDialogs, resolveDialog } from '../../dialog-store';
import { buildPolicy, type InsurancePolicy } from './insurance';
import { useInsurance } from './use-insurance';

const store = vi.hoisted(() => ({ patchRow: vi.fn(), writeRow: vi.fn(), softDeleteRow: vi.fn() }));
const modules = vi.hoisted(() => ({ costs: true }));
vi.mock('../../modules-store', () => ({ useModules: () => ({ server: () => true, feature: () => modules.costs, isEnabled: () => true }) }));
vi.mock('../../data/create-group-store', async (real) => ({ ...(await real<object>()), useReconnectSync: () => {}, useStoreHelpers: () => store }));
vi.mock('../../data/use-rows', async (real) => ({ ...(await real<object>()), useRows: () => [] }));
vi.mock('../../data/use-store-loaded', () => ({ useStoreLoaded: () => true }));
vi.mock('../../data/stores', () => ({ insurancePolicies$: () => ({}), costItems$: () => ({}) }));
vi.mock('../../currency', async (real) => ({ ...(await real<object>()), useHouseholdCurrency: () => 'AUD' }));

const life: InsurancePolicy = {
  ...buildPolicy({ id: 'life', groupId: 'g', kind: 'life', title: 'Life', createdBy: 'me', inCosts: true, remind: true }),
  currency: 'ILS',
  premium_cents: 100000,
  renewal_premium_cents: 150000,
  costs_cents: 42000,
  renews_on: '2027-03-01',
};

/** Presses Renew, answers the question if one comes (null = Cancel), and returns what was saved. */
async function renew(policy: InsurancePolicy, answer: string | null = null) {
  const { result } = renderHook(() => useInsurance('g', 'me'));
  await act(async () => {
    const done = result.current.renew(policy);
    const asked = getDialogs()[0];
    if (asked) resolveDialog(asked.id, answer === null ? null : 1, answer ?? '');
    await done;
  });
  return store.patchRow.mock.calls[0]?.[1];
}

describe('renewing a policy in another currency', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2027-02-20T10:00:00'), toFake: ['Date'] });
    vi.clearAllMocks();
    modules.costs = true;
  });
  afterEach(() => vi.useRealTimers());

  it('asks what Costs should count now, with the old amount filled in', async () => {
    const { result } = renderHook(() => useInsurance('g', 'me'));
    let done: Promise<void>;
    act(() => {
      done = result.current.renew(life);
    });
    const [asked] = getDialogs();
    expect(asked).toMatchObject({ title: 'New amount in Costs, in AUD', input: { defaultValue: '420' } });
    expect(asked.message).toMatch(/^Life goes to .*1,500 a year\. Costs counts it as .*420 now\.$/);
    expect(store.patchRow).not.toHaveBeenCalled();
    await act(async () => {
      resolveDialog(asked.id, 1, '630');
      await done;
    });
    expect(store.patchRow).toHaveBeenCalledWith('life', { renews_on: '2028-03-01', premium_cents: 150000, renewal_premium_cents: null, costs_cents: 63000 });
  });

  it('Cancel leaves the policy as it was', async () => {
    expect(await renew(life, null)).toBeUndefined();
  });

  it('an answer with no number in it keeps the old amount', async () => {
    expect(await renew(life, 'same')).toMatchObject({ premium_cents: 150000, costs_cents: 42000 });
  });

  it('does not ask when there is nothing to ask about', async () => {
    const cases: [string, Partial<InsurancePolicy>][] = [
      ['the same price', { renewal_premium_cents: 100000 }],
      ['no new price', { renewal_premium_cents: null }],
      ["the household's currency", { currency: null }],
      ['not in Costs', { in_costs: false }],
      ['no amount in Costs', { costs_cents: null }],
    ];
    for (const [name, over] of cases) {
      vi.clearAllMocks();
      const saved = await renew({ ...life, ...over });
      expect(getDialogs(), name).toEqual([]);
      expect(saved, name).toMatchObject({ renews_on: '2028-03-01' });
      expect(saved, name).not.toHaveProperty('costs_cents');
    }
    modules.costs = false;
    vi.clearAllMocks();
    expect(await renew(life)).not.toHaveProperty('costs_cents');
  });
});
