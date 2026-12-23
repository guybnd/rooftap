// @vitest-environment jsdom

import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CostItem } from '../../types';
import { resetReachForTests, setDeviceOnline } from '../../data/reach';
import { clearUpOverviewCache, initUpOverviewMemory, UpOverviewProvider, useCurrentCostMonth, useOpeningCostMonth, useUpOverview } from './up-overview';
import type { LedgerRow } from './cost-month';
import { monthStartOf, type UpBankApi } from './up-bank';

const now = new Date();
const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
const rent = { id: 'rent', name: 'Rent', category: 'rent', amount: 400_000, cadence: 'monthly', date: `${monthKey}-01`, deleted: false } as unknown as CostItem;
const shop: LedgerRow = { month: monthKey, vendor: 'Coles', costItemId: null, sourceCategory: 'groceries', outCents: 300_000, inCents: 0, count: 3, lastAt: now.toISOString(), source: 'up' };

function fakeApi(connected = true) {
  let answer: (v: unknown) => void = () => {};
  const overview = new Promise((resolve) => (answer = resolve));
  const api = {
    status: vi.fn(async () => ({ allowed: true, connection: connected ? { shareMode: 'household' } : null })),
    overview: vi.fn(() => overview),
    spending: vi.fn(),
    sync: vi.fn(async () => ({ status: { allowed: true, connection: { shareMode: 'household' } }, saved: 0 })),
  } as unknown as UpBankApi;
  const land = () => answer({ month: monthStartOf(now), spentCents: 300_000, ledger: [shop], links: [], actualsSince: null });
  return { api, land };
}

afterEach(() => {
  cleanup();
  clearUpOverviewCache();
});

describe('this month before and after the bank payments land', () => {
  it('Home gets no total until the bank read is in, then the same one Costs shows', async () => {
    const { api, land } = fakeApi();
    const wrapper = ({ children }: { children: ReactNode }) => createElement(UpOverviewProvider, { api, enabled: true, linking: true, sharing: true, children });
    const { result } = renderHook(() => ({ home: useCurrentCostMonth([rent]), widget: useOpeningCostMonth([rent], true) }), { wrapper });
    expect(result.current.home).toBeNull();
    await waitFor(() => expect(api.overview).toHaveBeenCalled());
    expect(result.current.widget).toBeNull();
    await act(async () => land());
    await waitFor(() => expect(result.current.home).not.toBeNull());
    expect(result.current.home!.paidCents).toBe(700_000);
    // The widget reads the same month outside the provider.
    expect(result.current.widget!.paidCents).toBe(result.current.home!.paidCents);
  });

  it('the widget follows the opening read from outside a provider', async () => {
    const { api, land } = fakeApi();
    const widget = renderHook(() => useOpeningCostMonth([rent], true));
    expect(widget.result.current).toBeNull();
    const wrapper = ({ children }: { children: ReactNode }) => createElement(UpOverviewProvider, { api, enabled: true, linking: true, sharing: true, children });
    renderHook(() => useCurrentCostMonth([rent]), { wrapper });
    await waitFor(() => expect(api.overview).toHaveBeenCalled());
    await act(async () => land());
    await waitFor(() => expect(widget.result.current?.paidCents).toBe(700_000));
  });

  it('without a bank, or with it off, the widget counts the costs added by hand', async () => {
    expect(renderHook(() => useOpeningCostMonth([rent], false)).result.current?.paidCents).toBe(400_000);
    const { api } = fakeApi(false);
    const widget = renderHook(() => useOpeningCostMonth([rent], true));
    const wrapper = ({ children }: { children: ReactNode }) => createElement(UpOverviewProvider, { api, enabled: true, linking: true, sharing: true, children });
    renderHook(() => useCurrentCostMonth([rent]), { wrapper });
    await waitFor(() => expect(widget.result.current?.paidCents).toBe(400_000));
  });

  it('with no bank of their own, a person sees what the household shares, with no Household | Mine switch', async () => {
    const { api, land } = fakeApi(false);
    (api.status as ReturnType<typeof vi.fn>).mockResolvedValue({ allowed: true, connection: null, imported: null, householdShared: true });
    const wrapper = ({ children }: { children: ReactNode }) => createElement(UpOverviewProvider, { api, enabled: true, linking: true, sharing: true, children });
    const { result } = renderHook(() => ({ home: useCurrentCostMonth([rent]), up: useUpOverview() }), { wrapper });
    await waitFor(() => expect(api.overview).toHaveBeenCalledWith(monthStartOf(now), undefined));
    await act(async () => land());
    await waitFor(() => expect(result.current.home?.paidCents).toBe(700_000));
    expect(result.current.up.scope).toBeNull();
    // They have no Up of their own to read.
    expect(api.sync).not.toHaveBeenCalled();
  });

  it('opens on the totals kept from last time, then keeps the new ones', async () => {
    const kv = new Map<string, string>();
    kv.set('homeup:costs-kept-month', JSON.stringify({ connected: true, shareMode: 'all', month: { month: monthKey, paidCents: 650_000, toComeCents: 0, expectedCents: 650_000, incomeCents: 0, incomeExpectedCents: null } }));
    initUpOverviewMemory({ getItem: (k) => kv.get(k) ?? null, setItem: (k, v) => void kv.set(k, v) });
    const { api, land } = fakeApi();
    const wrapper = ({ children }: { children: ReactNode }) => createElement(UpOverviewProvider, { api, enabled: true, linking: true, sharing: true, children });
    const { result } = renderHook(() => ({ home: useCurrentCostMonth([rent]), widget: useOpeningCostMonth([rent], true) }), { wrapper });
    expect(result.current.home?.paidCents).toBe(650_000);
    expect(result.current.widget?.paidCents).toBe(650_000);
    // Seen connected last time: the payments are read alongside the status call.
    await waitFor(() => expect(api.overview).toHaveBeenCalledWith(monthStartOf(now), 'household'));
    await act(async () => land());
    await waitFor(() => expect(result.current.home?.paidCents).toBe(700_000));
    await waitFor(() => expect(JSON.parse(kv.get('homeup:costs-kept-month')!).month.paidCents).toBe(700_000));
    // Sign-out forgets them.
    clearUpOverviewCache();
    expect(JSON.parse(kv.get('homeup:costs-kept-month')!)).toBeNull();
  });
});

describe('a bank read that brings nothing new (HOUP-967)', () => {
  it('keeps the shown data, so Costs and Home do not draw again for it', async () => {
    // Every read answers a new object with the same payments, as the server does.
    const read = () => ({ month: monthStartOf(now), spentCents: 300_000, ledger: [{ ...shop }], links: [], actualsSince: null });
    const api = {
      status: vi.fn(async () => ({ allowed: true, connection: { shareMode: 'household' } })),
      overview: vi.fn(async () => read()),
      spending: vi.fn(),
      sync: vi.fn(async () => ({ status: { allowed: true, connection: { shareMode: 'household' } }, saved: 0 })),
    } as unknown as UpBankApi;
    const wrapper = ({ children }: { children: ReactNode }) => createElement(UpOverviewProvider, { api, enabled: true, linking: true, sharing: true, children });
    // Home reads the bank first.
    const home = renderHook(() => useUpOverview(), { wrapper });
    await waitFor(() => expect(home.result.current.data).not.toBeNull());
    home.unmount();
    // Costs opens on that read, then reads again and gets the same payments.
    const costs = renderHook(() => useUpOverview(), { wrapper });
    const opened = costs.result.current.data;
    const status = costs.result.current.status;
    expect(opened).not.toBeNull();
    await waitFor(() => expect(api.overview).toHaveBeenCalledTimes(2));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(costs.result.current.data).toBe(opened);
    expect(costs.result.current.status).toBe(status);
  });
});

describe('opened with no connection', () => {
  afterEach(() => resetReachForTests());

  it('knows the bank is connected, and reads the payments when the connection is back', async () => {
    const kv = new Map<string, string>([['homeup:costs-kept-month', JSON.stringify({ connected: true, shareMode: 'household', month: null })]]);
    initUpOverviewMemory({ getItem: (k) => kv.get(k) ?? null, setItem: (k, v) => void kv.set(k, v) });
    const { api, land } = fakeApi();
    setDeviceOnline(false);
    (api.status as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new TypeError('Failed to fetch'));
    (api.overview as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const wrapper = ({ children }: { children: ReactNode }) => createElement(UpOverviewProvider, { api, enabled: true, linking: true, sharing: true, children });
    const { result } = renderHook(() => useUpOverview(), { wrapper });
    await waitFor(() => expect(result.current.error).not.toBeNull());
    expect(result.current.connected).toBe(true);
    expect(result.current.data).toBeNull();
    await act(async () => setDeviceOnline(true));
    await act(async () => land());
    await waitFor(() => expect(result.current.data?.spentCents).toBe(300_000));
    expect(result.current.error).toBeNull();
  });
});

describe('the connection returns after something was picked', () => {
  afterEach(() => resetReachForTests());
  const answer = (m: string, scope?: string) => ({ month: m, spentCents: scope === 'mine' ? 1 : 2, ledger: [], links: [], actualsSince: null });
  const lastMonth = monthStartOf(new Date(now.getFullYear(), now.getMonth() - 1, 1));

  async function openedOn(overview: (m: string, scope?: string) => Promise<unknown>, more: Partial<Record<keyof UpBankApi, unknown>> = {}) {
    const { api } = fakeApi();
    Object.assign(api, { overview: vi.fn(overview) }, more);
    const wrapper = ({ children }: { children: ReactNode }) => createElement(UpOverviewProvider, { api, enabled: true, linking: true, sharing: true, children });
    const view = renderHook(() => useUpOverview(), { wrapper });
    return { api, view };
  }

  it('keeps the scope the person picked', async () => {
    const { view } = await openedOn(async (m, s) => answer(m, s), { sync: vi.fn().mockRejectedValue(new Error('down')) });
    await waitFor(() => expect(view.result.current.error).toBe('down'));
    await act(async () => view.result.current.setScope('mine'));
    await waitFor(() => expect(view.result.current.data?.spentCents).toBe(1));
    await act(async () => setDeviceOnline(false));
    await act(async () => setDeviceOnline(true));
    await act(async () => {});
    expect(view.result.current.scope).toBe('mine');
    expect(view.result.current.data?.spentCents).toBe(1);
  });

  it('reads a month picked offline when it is back, and says whose month it holds until then', async () => {
    let down = false;
    const { view } = await openedOn(async (m, s) => {
      if (down) throw new TypeError('Failed to fetch');
      return answer(m, s);
    });
    await waitFor(() => expect(view.result.current.data?.month).toBe(monthStartOf(now)));
    down = true;
    await act(async () => setDeviceOnline(false));
    await act(async () => view.result.current.setMonth(lastMonth));
    await waitFor(() => expect(view.result.current.error).not.toBeNull());
    // Every month's payments are in it, and its own month says the totals are not this one's.
    expect(view.result.current.data?.month).toBe(monthStartOf(now));
    down = false;
    await act(async () => setDeviceOnline(true));
    await waitFor(() => expect(view.result.current.data?.month).toBe(lastMonth));
  });

  it('reads again when the failure comes in after the server is back', async () => {
    let fail: (e: Error) => void = () => {};
    const { api, view } = await openedOn(async (m, s) => answer(m, s));
    view.unmount();
    clearUpOverviewCache();
    (api.status as ReturnType<typeof vi.fn>).mockImplementationOnce(() => new Promise((_, reject) => (fail = reject)));
    const wrapper = ({ children }: { children: ReactNode }) => createElement(UpOverviewProvider, { api, enabled: true, linking: true, sharing: true, children });
    const { result } = renderHook(() => useUpOverview(), { wrapper });
    await act(async () => setDeviceOnline(false));
    await act(async () => setDeviceOnline(true));
    await act(async () => fail(new Error('aborted')));
    await waitFor(() => expect(result.current.data?.month).toBe(monthStartOf(now)));
    expect(result.current.error).toBeNull();
  });

  it('never leaves the household payments under Mine when Mine could not be read', async () => {
    let down = false;
    const { view } = await openedOn(async (m, s) => {
      if (down) throw new TypeError('Failed to fetch');
      return answer(m, s);
    });
    await waitFor(() => expect(view.result.current.data?.spentCents).toBe(2));
    down = true;
    await act(async () => view.result.current.setScope('mine'));
    await waitFor(() => expect(view.result.current.data).toBeNull());
    // Back to the one that is here.
    await act(async () => view.result.current.setScope('household'));
    await waitFor(() => expect(view.result.current.data?.spentCents).toBe(2));
  });

  it('shows the month on screen again after a detour that failed', async () => {
    let down = false;
    const { view } = await openedOn(async (m, s) => {
      if (down) throw new TypeError('Failed to fetch');
      return answer(m, s);
    });
    await waitFor(() => expect(view.result.current.data).not.toBeNull());
    await act(async () => view.result.current.setMonth(lastMonth));
    await waitFor(() => expect(view.result.current.data?.month).toBe(lastMonth));
    await act(async () => view.result.current.setMonth(monthStartOf(now)));
    await waitFor(() => expect(view.result.current.data?.month).toBe(monthStartOf(now)));
    down = true;
    await act(async () => view.result.current.setMonth(lastMonth));
    await act(async () => view.result.current.setMonth(monthStartOf(now)));
    await act(async () => {});
    expect(view.result.current.data?.month).toBe(monthStartOf(now));
  });

  it('asks Up again when its sync was what failed', async () => {
    const sync = vi.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValue({ status: { allowed: true, connection: { shareMode: 'household' } }, saved: 0 });
    const { view } = await openedOn(async (m, s) => answer(m, s), { sync });
    await waitFor(() => expect(view.result.current.error).toBe('down'));
    await act(async () => setDeviceOnline(false));
    await act(async () => setDeviceOnline(true));
    await waitFor(() => expect(view.result.current.error).toBeNull());
    expect(sync).toHaveBeenCalledTimes(2);
  });

  it('does not go on asking a server that answers each read with a slow error', async () => {
    const status = vi.fn(async () => {
      // A slow answer counts as the server gone and back while the read is out.
      setDeviceOnline(false);
      setDeviceOnline(true);
      throw new Error('504');
    });
    const { view } = await openedOn(async (m, s) => answer(m, s), { status });
    await waitFor(() => expect(view.result.current.error).toBe('504'));
    await act(async () => void (await new Promise((r) => setTimeout(r, 100))));
    expect(status.mock.calls.length).toBeLessThanOrEqual(3);
  });
});
