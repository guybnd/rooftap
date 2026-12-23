// @vitest-environment jsdom

import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { setAppToast } from '../../app-toast';
import type { CostItem } from '../../types';
import { summariseSpending, type BankTransaction, type BankTransactionView, type CostBankDetail, type UpBankApi } from './up-bank';
import {
  costsSummaryAsk,
  moveBankPayment,
  useMoneyTransactions,
  usePaidFromUp,
  usePayeeSearch,
  usePaymentCategory,
  useShopPayments,
  useTransactionSheet,
} from './use-money-view';

function tx(overrides: Partial<BankTransactionView> = {}): BankTransactionView {
  return {
    id: 't1',
    description: 'Woolworths',
    amountCents: -4200,
    category: 'groceries',
    categoryLabel: 'Groceries',
    pending: false,
    occurredAt: '2026-10-20T01:00:00.000Z',
    userId: 'u1',
    accountName: 'Spending',
    message: null,
    tags: [],
    note: null,
    hidden: false,
    costItemId: null,
    costCategory: null,
    linkKind: null,
    isTransfer: false,
    mine: true,
    ...overrides,
  };
}

function fakeApi(overrides: Partial<Record<keyof UpBankApi, unknown>> = {}) {
  return {
    transactions: vi.fn(async () => ({ transactions: [] as BankTransactionView[], next: null })),
    updateTransaction: vi.fn(async (id: string, patch: Partial<BankTransactionView>) => tx({ id, ...patch })),
    changeShop: vi.fn(async () => ({ costItemId: null, ids: [] })),
    costPreview: vi.fn(),
    makeCost: vi.fn(),
    setCostLink: vi.fn(),
    removeCostLink: vi.fn(),
    costLink: vi.fn(),
    mergeCostLine: vi.fn(),
    ...overrides,
  } as unknown as UpBankApi & Record<string, ReturnType<typeof vi.fn>>;
}

vi.mock('../../modules-store', async (original) => ({ ...(await original<object>()), useModules: () => ({ server: () => true, feature: () => true, isEnabled: () => true, enabled: new Set(['costs']) }) }));

const line = { id: 'c1', name: 'Groceries', deleted: false } as CostItem;

describe('usePayeeSearch', () => {
  it('waits for a pause in the typing, and offers what was typed when no payee has that name', async () => {
    const payees = vi.fn(async ({ query }: { query: string }) => [{ match: 'Netflix', label: 'Netflix' }].filter((p) => p.match.toLowerCase().includes(query.toLowerCase())));
    const { result } = renderHook(() => usePayeeSearch({ payees } as never, 'subscription'));
    expect(result.current.payees).toBeNull();
    await waitFor(() => expect(result.current.payees).toHaveLength(1));
    act(() => result.current.setQuery('n'));
    act(() => result.current.setQuery('net '));
    await waitFor(() => expect(payees).toHaveBeenCalledTimes(2));
    expect(payees).toHaveBeenLastCalledWith({ category: 'subscription', query: 'net' });
    expect(result.current.offerTyped).toBe(true);
    act(() => result.current.setQuery('netflix'));
    expect(result.current.offerTyped).toBe(false);
  });
});

describe('costsSummaryAsk', () => {
  it('names the month', () => {
    expect(costsSummaryAsk('October')).toMatch(/^Summarise our costs for October:/);
  });
});

describe('moveBankPayment', () => {
  it('moves one payment, or the whole shop', async () => {
    const api = fakeApi();
    await expect(moveBankPayment(api, tx(), 'grocery_estimate', false)).resolves.toBe('Moved the payment to Groceries');
    expect(api.updateTransaction).toHaveBeenCalledWith('t1', { costCategory: 'grocery_estimate' });
    await expect(moveBankPayment(api, tx(), 'grocery_estimate', true)).resolves.toBe('Moved Woolworths to Groceries');
    expect(api.changeShop).toHaveBeenCalledWith({ vendor: 'Woolworths', category: 'grocery_estimate' });
  });
});

describe('useMoneyTransactions', () => {
  it('reads the month, saves a change, and narrows by direction', async () => {
    const rows = [tx(), tx({ id: 't2', description: 'Pay', amountCents: 300000 })];
    const api = fakeApi({ transactions: vi.fn(async () => ({ transactions: rows, next: null })) });
    const message = vi.fn();
    setAppToast({ message, success: vi.fn(), error: vi.fn(), info: vi.fn(), dismiss: vi.fn() } as never);
    const { result } = renderHook(() => useMoneyTransactions(api, [line], () => 'Sam'));
    await waitFor(() => expect(result.current.rows).toHaveLength(2));
    expect(result.current.shown).toHaveLength(2);

    act(() => result.current.setDirection('in'));
    expect(result.current.shown?.map((r) => r.id)).toEqual(['t2']);

    // Hiding a payment takes it off the spending list.
    await act(() => result.current.apply('t1', { hidden: true }));
    expect(api.updateTransaction).toHaveBeenCalledWith('t1', { hidden: true });
    expect(result.current.rows?.map((r) => r.id)).toEqual(['t2']);

    await act(() => result.current.moveTo(rows[1], 'income', true));
    expect(api.changeShop).toHaveBeenCalledWith({ vendor: 'Pay', category: 'income' });
    expect(message).toHaveBeenCalledWith('Moved Pay to Income', undefined);
  });

  it("a payment's row moves and hides only the person's own spending", async () => {
    const rows = [tx(), tx({ id: 't2', mine: false, userId: 'u2' }), tx({ id: 't3', amountCents: 500 })];
    const api = fakeApi({ transactions: vi.fn(async () => ({ transactions: rows, next: null })) });
    const { result } = renderHook(() => useMoneyTransactions(api, [line], () => 'Sam'));
    await waitFor(() => expect(result.current.days).toHaveLength(1));
    const [own, theirs, moneyIn] = result.current.days[0].rows.map((t) => result.current.paymentRow(t));
    expect([!!own.move, !!own.toggleHidden, !!theirs.move, !!theirs.toggleHidden, !!moneyIn.move, !!moneyIn.toggleHidden]).toEqual([true, true, false, false, false, true]);
    expect(theirs.meta).toContain('Sam');
    act(() => own.sheet());
    expect(result.current.rowSheet).toMatchObject({ amount: '$42', menu: { title: 'Woolworths' } });
    act(() => own.move!());
    await act(async () => result.current.pick!.onPick('outing', false));
    expect(api.updateTransaction).toHaveBeenCalledWith('t1', { costCategory: 'outing' });
  });

  it('says when the read fails', async () => {
    const api = fakeApi({ transactions: vi.fn(async () => Promise.reject(new Error('offline'))) });
    const { result } = renderHook(() => useMoneyTransactions(api, [], () => ''));
    await waitFor(() => expect(result.current.error).toBe('offline'));
    expect(result.current.shown).toBeNull();
  });
});

describe('useTransactionSheet', () => {
  const base = { items: [line], quickMove: true, onPatch: vi.fn(), onMadeCost: vi.fn() };

  it('makes a cost with the typed name, or the suggested one', async () => {
    const made = tx({ costItemId: 'c9' });
    const api = fakeApi({
      costPreview: vi.fn(async () => ({ name: 'Netflix', seen: 3, cadence: 'monthly' })),
      makeCost: vi.fn(async () => ({ transaction: made })),
    });
    const onMadeCost = vi.fn();
    const t = tx({ description: 'NETFLIX.COM' });
    const { result } = renderHook(() => useTransactionSheet(api, { ...base, t, onMadeCost }));
    await act(() => result.current.startMaking());
    expect(result.current.costName).toBe('Netflix');
    expect(result.current.linkPayee).toBe(true);
    act(() => result.current.setCostName('  '));
    await act(() => result.current.saveCost());
    expect(api.makeCost).toHaveBeenCalledWith('t1', { name: 'Netflix', linkPayee: true });
    expect(onMadeCost).toHaveBeenCalledWith(made);
    expect(result.current.making).toBeNull();
  });

  it('moves one payment through onPatch, and only spending can move', async () => {
    const onPatch = vi.fn();
    const api = fakeApi();
    const { result, rerender } = renderHook(({ t }) => useTransactionSheet(api, { ...base, t, onPatch }), { initialProps: { t: tx() } });
    expect(result.current.canMove).toBe(true);
    await act(() => result.current.moveTo('outing'));
    expect(onPatch).toHaveBeenCalledWith({ costCategory: 'outing' });
    expect(api.changeShop).not.toHaveBeenCalled();

    rerender({ t: tx({ id: 't2', isTransfer: true }) });
    expect(result.current.canMove).toBe(false);
  });

  it('starts fresh for another payment', () => {
    const { result, rerender } = renderHook(({ t }) => useTransactionSheet(fakeApi(), { ...base, t }), { initialProps: { t: tx() } });
    act(() => {
      result.current.setNote('half was mine');
      result.current.setWholeShop(true);
    });
    rerender({ t: tx({ id: 't2' }) });
    expect(result.current.note).toBeNull();
    expect(result.current.wholeShop).toBe(false);
  });

  it('finds the line the payment counts toward', () => {
    const { result } = renderHook(() => useTransactionSheet(fakeApi(), { ...base, t: tx({ costItemId: 'c1' }) }));
    expect(result.current.line).toBe(line);
    expect(result.current.paid).toBe(4200);
  });
});

describe('usePaymentCategory', () => {
  it('gives a payment moved on its own its new category in Latest, not its line\'s', () => {
    const items = [{ ...line, category: 'other' } as CostItem];
    const { result } = renderHook(() => usePaymentCategory(items));
    const row = { id: 't', group_id: 'g', user_id: 'u', source: 'up', external_id: 'e', account_name: 'A', description: 'Late Shop', amount_cents: -100, status: 'SETTLED', is_transfer: false, hidden: false, occurred_at: '2026-12-10T01:00:00Z', cost_item_id: 'c1', cost_category: 'purchase', category: null, parent_category: null } as unknown as BankTransaction;
    const [latest] = summariseSpending([row], '2026-12-01').recent;
    expect(result.current(latest)).toBe('purchase');
    expect(result.current({ ...latest, costCategory: null })).toBe('other');
  });
});

describe('useShopPayments', () => {
  it("keeps the shop's own payments, without transfers or hidden ones", async () => {
    const api = fakeApi({
      transactions: vi.fn(async () => ({
        transactions: [
          tx({ id: 'a', description: 'WOOLWORTHS' }),
          tx({ id: 'b', description: 'Coles' }),
          tx({ id: 'c', hidden: true }),
          tx({ id: 'd', isTransfer: true }),
        ],
        next: null,
      })),
    });
    const shop = { name: 'Woolworths', vendor: 'Woolworths', category: 'grocery_estimate' as const };
    const { result } = renderHook(() => useShopPayments(api, shop, '2026-10', []));
    await waitFor(() => expect(result.current.rows?.map((r) => r.id)).toEqual(['a']));
    expect(api.transactions).toHaveBeenCalledWith({ month: '2026-10-01', scope: undefined });
  });

  it("lists only the payments in the row's category when one was moved on its own", async () => {
    const shopLine = { ...line, id: 'late', name: 'Late Shop', category: 'other', cadence: 'one_off' } as CostItem;
    const items = [shopLine];
    const api = fakeApi({
      transactions: vi.fn(async () => ({
        transactions: [
          tx({ id: 'ten', description: 'Late Shop', costItemId: 'late', amountCents: -1000 }),
          tx({ id: 'thirty', description: 'Late Shop', costItemId: 'late', costCategory: 'purchase', amountCents: -3000 }),
        ],
        next: null,
      })),
    });
    const listed = async (category: 'other' | 'purchase') => {
      const row = { name: 'Late Shop', vendor: 'Late Shop', category };
      const { result } = renderHook(() => useShopPayments(api, row, '2026-12', items));
      await waitFor(() => expect(result.current.rows).not.toBeNull());
      return result.current.rows!.map((r) => r.id);
    };
    expect(await listed('other')).toEqual(['ten']);
    expect(await listed('purchase')).toEqual(['thirty']);
  });

  it('reads nothing with no shop open', () => {
    const api = fakeApi();
    renderHook(() => useShopPayments(api, null, '2026-10', []));
    expect(api.transactions).not.toHaveBeenCalled();
  });
});

describe('usePaidFromUp', () => {
  const detail: CostBankDetail = {
    rule: { match: 'NETFLIX', keepAmount: true },
    payments: [
      { ...tx({ id: 'p1', amountCents: 2299 }) },
      { ...tx({ id: 'p2', amountCents: 2099 }) },
      { ...tx({ id: 'p3', amountCents: 1999 }) },
    ],
  };

  it('reads the link and keeps the amount in step', async () => {
    const onAmount = vi.fn();
    const api = fakeApi({ costLink: vi.fn(async () => detail) });
    const { result, rerender } = renderHook(({ estimate }) => usePaidFromUp(api, { show: true, costItemId: 'c1', amountCents: 2299, estimate, onAmount }), {
      initialProps: { estimate: false },
    });
    await waitFor(() => expect(result.current.rule?.match).toBe('NETFLIX'));
    expect(onAmount).not.toHaveBeenCalled();
    // An estimate carries the average of the latest three.
    rerender({ estimate: true });
    expect(onAmount).toHaveBeenCalledWith(2132);
  });

  it('takes the amount the server set after a change', async () => {
    const onAmount = vi.fn();
    const api = fakeApi({ costLink: vi.fn(async () => ({ rule: null, payments: [] })) });
    const { result } = renderHook(() => usePaidFromUp(api, { show: true, costItemId: 'c1', amountCents: 1000, estimate: false, onAmount }));
    await act(() => result.current.change(async () => ({ ...detail, amountCents: 2299 })));
    expect(onAmount).toHaveBeenCalledWith(2299);
    expect(result.current.picking).toBe(false);
  });

  it('stays quiet when hidden, and says when a merge fails', async () => {
    const api = fakeApi({ mergeCostLine: vi.fn(async () => Promise.reject(new Error('nope'))) });
    const onMerged = vi.fn();
    const { result } = renderHook(() => usePaidFromUp(api, { show: false, costItemId: 'c1', amountCents: 0, estimate: false, onAmount: vi.fn(), onMerged }));
    expect(api.costLink).not.toHaveBeenCalled();
    await act(() => result.current.merge(line));
    expect(result.current.error).toBe('nope');
    expect(onMerged).not.toHaveBeenCalled();
  });
});
