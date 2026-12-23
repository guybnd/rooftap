// @vitest-environment jsdom
// HOUP-1188: the Shopper list (core useShopperPage) and one item's page
// (useShopperItem), once for the phone and the web.
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { overrideScoutRun } from '../../archive-undo';
import { setAppToast, type AppToastOptions } from '../../app-toast';
import type { ShopperOffer, ShopperWant } from './shopper';
import type { ShopperSearch } from './shopper-scout';

type Rows = Record<string, { id: string; deleted?: boolean }[]>;
type Writes = { writeRow: ReturnType<typeof vi.fn>; patchRow: ReturnType<typeof vi.fn>; softDeleteRow: ReturnType<typeof vi.fn> };
const state = vi.hoisted(() => ({
  ids: 0,
  rows: {} as Rows,
  writes: {} as Record<string, Writes>,
  on: {} as Record<string, boolean>,
  scout: true,
  confirm: vi.fn(async (_: unknown) => true),
  sync: vi.fn(),
}));
const store = (name: string) => () => ({ name, get: () => Object.fromEntries((state.rows[name] ?? []).map((r) => [r.id, r])) });
vi.mock('../../data/stores', () => ({
  shopperWants$: store('wants'),
  shopperOffers$: store('offers'),
  shopperPriceSnapshots$: store('snaps'),
  shopperSearches$: store('searches'),
  householdTasks$: store('tasks'),
  costItems$: store('costs'),
}));
vi.mock('../../data/create-group-store', () => ({
  useReconnectSync: () => {},
  syncStoreNow: state.sync,
  useStoreHelpers: (s: { name: string }) => (state.writes[s.name] ??= { writeRow: vi.fn(), patchRow: vi.fn(), softDeleteRow: vi.fn() }),
}));
const NONE: never[] = [];
vi.mock('../../data/use-rows', () => ({
  useRows: (s: { name: string }, keep?: (row: never) => boolean, options?: { includeDeleted?: boolean }) => {
    const rows = state.rows[s.name] ?? NONE;
    if (!keep && !rows.some((r) => r.deleted)) return rows;
    return rows.filter((r) => (options?.includeDeleted || !r.deleted) && (!keep || keep(r as never)));
  },
}));
vi.mock('../../data/use-store-loaded', () => ({ useStoreLoaded: () => true, useStoreAnswered: () => true }));
vi.mock('../../data/store-environment', async (original) => ({ ...(await original<object>()), envRandomUUID: () => `id-${++state.ids}` }));
vi.mock('../../modules-store', () => ({ useModules: () => ({ feature: (id: string) => !!state.on[id], server: () => state.scout, enabled: {} }) }));
vi.mock('../../store-modules', () => ({ syncedGroupId: () => 'g' }));
vi.mock('../../currency', async (original) => ({ ...(await original<object>()), useHouseholdCurrency: () => 'AUD' }));
vi.mock('../../dialog-store', () => ({ dialog: { confirm: state.confirm } }));
vi.mock('@legendapp/state/react', () => ({ use$: (read: () => unknown) => read() }));

const { useShopperPage } = await import('./use-shopper-page');
const { useShopperItem, useManualPriceForm, offerMeta } = await import('./use-shopper-item');

const JUST_NOW = new Date().toISOString();
const want = (id: string, over: Partial<ShopperWant> = {}) =>
  ({ id, group_id: 'g', title: id, status: 'watching', best_cents: null, target_cents: null, best_store: null, last_checked_at: JUST_NOW, bought_at: null, hidden_from: [], deleted: false, ...over }) as ShopperWant;
const offer = (id: string, price_cents: number, over: Partial<ShopperOffer> = {}) =>
  ({ id, want_id: 'kettle', group_id: 'g', store: id, price_cents, source_id: 'shops', in_stock: null, distance_m: null, url: null, deleted: false, ...over }) as ShopperOffer;
const run = (id: string, created_at: string, over: Partial<ShopperSearch> = {}) => ({ id, group_id: 'g', created_at, thread_id: null, archived_at: null, deleted: false, ...over }) as ShopperSearch;

const says = { message: vi.fn(), success: vi.fn(), error: vi.fn() };
/** Passes the options on only when there are some, so a plain message reads as one. */
const say = (kind: keyof typeof says) => (text: string, options?: AppToastOptions) => (options ? says[kind](text, options) : says[kind](text));
const toast = { message: say('message'), success: say('success'), error: say('error') };
const api = {
  shopperSources: vi.fn(async () => [{ id: 'shops', name: 'Shops', capabilities: ['offers'], attribution: 'Shops Inc', homepage: '', enabled: true }]),
  lookupWhenSynced: vi.fn(async (_: string): Promise<{ offers: number; sources: string[]; failed: string[] } | null> => ({ offers: 0, sources: ['shops'], failed: [] })),
  wantDeals: vi.fn(async (_: string) => [{ title: 'Kettle sale', url: 'https://deal', source: 'Deals' }] as never),
  addManualPrice: vi.fn(async (_: unknown) => {}),
  removeManualPrice: vi.fn(async (_: string, __: string) => {}),
};

async function openList(over: { isOnline?: boolean } = {}) {
  const hook = renderHook(() => useShopperPage({ groupId: 'g', currentUserId: 'me', isOnline: over.isOnline ?? true, api, exitMs: 0 }));
  await act(async () => {});
  return { ...hook, page: () => hook.result.current };
}
async function openItem(over: { isOnline?: boolean } = {}) {
  const leave = vi.fn();
  const hook = renderHook(() => useShopperItem({ id: 'kettle', groupId: 'g', currentUserId: 'me', isOnline: over.isOnline ?? true, api, leave, exitMs: 0 }));
  await act(async () => {});
  return { ...hook, leave, page: () => hook.result.current };
}

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(state, { ids: 0, rows: {}, writes: {}, on: { 'shopper.tasks': true, 'shopper.costs': true }, scout: true });
  setAppToast(toast);
});
afterEach(() => setAppToast(null));

describe('useShopperPage', () => {
  it('counts the good prices, and sorts each tab its own way', async () => {
    state.rows.wants = [
      want('Zebra lamp', { best_cents: 900, target_cents: 1000 }),
      want('Bed'),
      want('Tent', { status: 'idea' }),
      want('Chair', { status: 'idea' }),
      want('First', { status: 'bought', bought_at: '2026-01-01' }),
      want('Last', { status: 'bought', bought_at: '2026-02-01' }),
    ];
    const { page } = await openList();
    expect(page().hero).toEqual({ value: 1, label: 'at a good price now', caption: '2 watching · 1 hit your target' });
    const titles = () => page().rows.map((r) => r.want.title);
    expect(titles()).toEqual(['Zebra lamp', 'Bed']);
    act(() => page().setTab('idea'));
    expect(titles()).toEqual(['Chair', 'Tent']);
    act(() => page().setTab('bought'));
    expect(titles()).toEqual(['Last', 'First']);
  });

  it('says when this server cannot look prices up, and nothing while offline', async () => {
    api.shopperSources.mockResolvedValueOnce([]);
    expect((await openList()).page().hero.caption).toBe('0 watching · prices by hand on this server');
    expect((await openList({ isOnline: false })).page().hero.caption).toBe('0 watching');
  });

  it('looks up a new watched thing, and says when no price was found', async () => {
    const { page } = await openList();
    await act(async () => page().save(want('Bed'), true));
    expect(state.writes.wants.writeRow).toHaveBeenCalledTimes(1);
    expect(says.message).toHaveBeenCalledWith('No prices found for Bed yet.');
    await act(async () => page().save(want('Bed'), false));
    await act(async () => page().save(want('Tent', { status: 'idea' }), true));
    expect(api.lookupWhenSynced).toHaveBeenCalledTimes(1);
  });

  it('marks bought with an Undo, and asks before a delete', async () => {
    const { page } = await openList();
    act(() => page().setBought(want('Bed'), true));
    expect(state.writes.wants.patchRow.mock.lastCall).toEqual(['Bed', { status: 'bought', bought_at: expect.any(String) }]);
    const [text, options] = says.message.mock.lastCall as [string, AppToastOptions];
    expect(text).toBe('Marked Bed as bought.');
    act(() => options.action?.run());
    expect(state.writes.wants.patchRow.mock.lastCall).toEqual(['Bed', { status: 'watching', bought_at: null }]);
    // An idea goes back to Ideas, not to the watchlist.
    act(() => page().setBought(want('Lamp', { status: 'idea' }), true));
    act(() => (says.message.mock.lastCall as [string, AppToastOptions])[1].action?.run());
    expect(state.writes.wants.patchRow.mock.lastCall).toEqual(['Lamp', { status: 'idea', bought_at: null }]);

    state.confirm.mockResolvedValueOnce(false);
    await act(async () => page().remove(want('Bed')));
    expect(state.writes.wants.softDeleteRow).not.toHaveBeenCalled();
    await act(async () => page().remove(want('Bed')));
    expect(state.writes.wants.softDeleteRow).toHaveBeenCalledWith('Bed');
  });

  it('shows the last three Scout searches, and an archive or an undone delete at once', async () => {
    state.rows.searches = ['1', '2', '3', '4'].map((n) => run(n, `2026-12-0${n}`));
    const { page } = await openList();
    const ids = () => page().scout.recent.map((r) => r.id);
    expect(ids()).toEqual(['4', '3', '2']);
    expect(page().scout.archived).toBeNull();
    act(() => overrideScoutRun('4', { archived: true }));
    expect(ids()).toEqual(['3', '2', '1']);
    expect(page().scout.archived).toBe('1 search');
  });

  it('brings a deleted search back on Undo before sync does', async () => {
    state.rows.searches = [run('gone', '2026-12-01', { deleted: true })];
    const { page } = await openList();
    expect(page().scout.recent).toEqual([]);
    act(() => overrideScoutRun('gone', { deleted: false }));
    expect(page().scout.recent.map((r) => r.id)).toEqual(['gone']);
  });

  it('holds a brief from another section until Scout is known to be on', async () => {
    state.scout = false;
    const { page, rerender } = await openList();
    act(() => page().scout.openWith({ text: 'A sofa', upTo: '900' }));
    expect(page().scout.sheet.open).toBe(false);
    state.scout = true;
    rerender();
    expect(page().scout.sheet).toMatchObject({ open: true, value: { prefill: { text: 'A sofa', upTo: '900' } } });
    act(() => page().scout.sheet.hide());
    act(() => page().scout.open());
    expect(page().scout.sheet.value).toEqual({ prefill: null });
  });
});

describe('useShopperItem', () => {
  beforeEach(() => {
    state.rows = {
      wants: [want('kettle', { best_cents: 4000, target_cents: 4500 })],
      offers: [offer('Far shop', 5000), offer('Near shop', 4000, { distance_m: 800, in_stock: true }), offer('Mine', 4600, { source_id: 'manual' }), offer('Other', 1, { want_id: 'bed' })],
    };
  });

  it('leads with the cheapest price, and lists every store with its words', async () => {
    const { page } = await openItem();
    expect(page().hero).toMatchObject({ value: '$40', label: 'cheapest nearby', caption: undefined });
    expect(page().verdictLine?.className).toBe('text-success');
    expect(page().offers.map((o) => [o.offer.store, o.price, o.meta, !!o.onRemove])).toEqual([
      ['Near shop', '$40', '800 m · in stock', false],
      ['Mine', '$46', 'added by you', true],
      ['Far shop', '$50', '', false],
    ]);
    expect(page().sourcesLine).toMatch(/^Prices from Shops Inc, added by you · checked /);
    expect(page().deals).toHaveLength(1);
    act(() => page().offers[1].onRemove?.());
    expect(api.removeManualPrice).toHaveBeenCalledWith('kettle', 'Mine');
    api.removeManualPrice.mockRejectedValueOnce(new Error('No connection'));
    await act(async () => page().offers[1].onRemove?.());
    expect(says.error).toHaveBeenCalledWith('No connection');
  });

  it('checks a stale item once when it opens, and says nothing about it', async () => {
    state.rows.wants = [want('kettle', { last_checked_at: null })];
    const { page, rerender } = await openItem();
    rerender();
    expect(api.lookupWhenSynced).toHaveBeenCalledTimes(1);
    expect(says.message).not.toHaveBeenCalled();
    expect(page().hero).toMatchObject({ value: '–', caption: 'Not checked yet' });
  });

  it('says what a check by hand found, and which shops failed', async () => {
    const { page } = await openItem();
    expect(api.lookupWhenSynced).not.toHaveBeenCalled();
    api.lookupWhenSynced.mockResolvedValueOnce({ offers: 1, sources: ['shops'], failed: [] });
    await act(async () => page().check.run());
    expect(says.message).toHaveBeenLastCalledWith('Found 1 price.');
    api.lookupWhenSynced.mockResolvedValueOnce({ offers: 0, sources: ['shops'], failed: ['Shops'] });
    await act(async () => page().check.run());
    expect(says.error).toHaveBeenLastCalledWith("Shops didn't answer. Try again later.");
    expect(page().check.busy).toBe(false);
  });

  it('plans to buy with a to-do and a cost, or with the one that is on', async () => {
    const { page, rerender } = await openItem();
    act(() => page().buttons?.main.run());
    expect(state.writes.tasks.writeRow).toHaveBeenCalledTimes(1);
    expect(state.writes.costs.writeRow).toHaveBeenCalledTimes(1);
    expect(says.success).toHaveBeenLastCalledWith('Added a to-do and a planned cost.');
    state.on = { 'shopper.costs': true };
    rerender();
    act(() => page().buttons?.main.run());
    expect(says.success).toHaveBeenLastCalledWith('Added a planned cost.');
    expect(state.writes.tasks.writeRow).toHaveBeenCalledTimes(1);
  });

  it('offers an alert and Mark bought with neither linked, and no buttons once bought', async () => {
    state.on = {};
    const { page, rerender } = await openItem();
    expect([page().buttons?.second.label, page().buttons?.main.label]).toEqual(['Set an alert', 'Mark bought']);
    act(() => page().buttons?.second.run());
    expect(page().editSheet.open).toBe(true);
    state.rows.wants = [want('kettle', { status: 'bought' })];
    rerender();
    expect(page().buttons).toBeNull();
    expect(page().check.canRun).toBe(false);
  });

  it('saves a price by hand and closes the form, and keeps it open when that failed', async () => {
    const { page } = await openItem();
    act(() => page().priceForm.toggle());
    api.addManualPrice.mockRejectedValueOnce(new Error('No connection'));
    await act(async () => page().priceForm.form.onSubmit('Corner', 3900, null));
    expect(says.error).toHaveBeenCalledWith('No connection');
    expect(page().priceForm.open).toBe(true);
    await act(async () => page().priceForm.form.onSubmit('Corner', 3900, null));
    expect(api.addManualPrice).toHaveBeenLastCalledWith({ wantId: 'kettle', store: 'Corner', price_cents: 3900, url: null });
    expect(page().priceForm.open).toBe(false);
  });

  it('goes back to the list after a delete, and knows a deleted item is gone', async () => {
    const { page, leave, rerender } = await openItem();
    act(() => page().remove(want('kettle')));
    expect(state.writes.wants.softDeleteRow).toHaveBeenCalledWith('kettle');
    expect(leave).toHaveBeenCalled();
    state.rows.wants = [want('kettle', { deleted: true })];
    rerender();
    expect(page()).toMatchObject({ want: null, ready: true });
  });
});

describe('a price typed in by hand', () => {
  it('needs a store and a price, and trims what it sends', async () => {
    const onSubmit = vi.fn(async () => {});
    const { result } = renderHook(() => useManualPriceForm({ disabled: false, onSubmit }));
    act(() => result.current.setStore(' Corner '));
    expect(result.current.canSave).toBe(false);
    await act(async () => result.current.submit());
    expect(onSubmit).not.toHaveBeenCalled();
    act(() => result.current.setPrice('39'));
    await act(async () => result.current.submit());
    expect(onSubmit).toHaveBeenCalledWith('Corner', 3900, null);
  });

  it('says when a shop is out of stock', () => {
    expect(offerMeta({ distance_m: null, in_stock: false, source_id: 'shops' })).toBe('out of stock');
  });
});
