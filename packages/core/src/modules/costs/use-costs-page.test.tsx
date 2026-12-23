// @vitest-environment jsdom
// HOUP-1191: the Costs page (core useCostsPage), its month view
// (useCostsBoard), the Latest card and To sort, once for the phone and the web.
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAppToast, type AppToastOptions } from '../../app-toast';
import type { CostItem } from '../../types';
import type { LedgerRow } from './cost-month';
import { monthStartOf, type UpBankApi } from './up-bank';
import { clearUpOverviewCache, UpOverviewProvider } from './up-overview';

type Row = { id: string; deleted?: boolean };
const state = vi.hoisted(() => ({
  ids: 0,
  rows: {} as Record<string, Row[]>,
  read: [] as string[],
  off: new Set<string>(),
  oldServer: false,
  loaded: true,
  writes: { writeRow: vi.fn(), patchRow: vi.fn(), softDeleteRow: vi.fn() },
  save: vi.fn(async (_: unknown) => true),
  remind: vi.fn(async (..._: unknown[]) => {}),
  forget: vi.fn(async (..._: unknown[]) => {}),
  popup: vi.fn(() => true),
  comments: vi.fn(),
}));
const NONE: never[] = [];
const store = (name: string) => (groupId?: string) => ({ name: groupId ? name : '' });
vi.mock('../../data/stores', () => ({ costItems$: store('costs'), apartments$: store('homes'), setupItems$: store('setup') }));
vi.mock('../../data/create-group-store', () => ({ useReconnectSync: () => {}, useStoreHelpers: () => state.writes }));
vi.mock('../../data/use-rows', () => ({
  useRows: (s: { name: string }) => state.rows[s.name] ?? NONE,
}));
vi.mock('../../data/use-store-loaded', () => ({ useStoreLoaded: () => state.loaded }));
vi.mock('../../data/store-environment', async (original) => ({
  ...(await original<object>()),
  envRandomUUID: () => `id-${++state.ids}`,
  getStoreEnvironment: () => ({ supabase: 'client' }),
}));
vi.mock('../../modules-store', () => ({
  useModules: () => ({
    feature: (id: string) => !state.off.has(id),
    server: () => !state.oldServer,
    isEnabled: (id: string) => !state.off.has(id),
    enabled: new Set(['costs']),
  }),
}));
vi.mock('../../use-user-setting', () => ({ useSaveSettings: () => ({ save: state.save }) }));
vi.mock('../../reminders', async (original) => ({ ...(await original<object>()), createManualReminder: state.remind }));
vi.mock('./cost-reminders', () => ({ deleteCostReminders: state.forget }));
vi.mock('../../use-helper-on', () => ({ useHelperOn: () => false }));
vi.mock('../../comments-sheet', () => ({ openCommentsSheet: state.comments }));
vi.mock('../../assistant-door', () => ({ askAssistant: (_: unknown, r: unknown) => (state.popup as (r: unknown) => boolean)(r) }));

const { useCostsPage } = await import('./use-costs-page');
const { useCostsBoard } = await import('./use-costs-board');
const { useCostsGlance } = await import('./use-costs-glance');
const { useToSortCard, resetSkippedShopsForTests } = await import('./to-sort');
const { useInsightsCard } = await import('../money-insights/use-insights-card');

const now = new Date();
const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
const cost = (id: string, over: Partial<CostItem> = {}) =>
  ({ id, group_id: 'g', name: id, category: 'utilities', amount: 5_000, cadence: 'one_off', start_date: `${monthKey}-01`, created_at: `${monthKey}-01T00:00:00Z`, deleted: false, ...over }) as CostItem;
const shop = (vendor: string, over: Partial<LedgerRow> = {}): LedgerRow =>
  ({ month: monthKey, vendor, costItemId: null, sourceCategory: 'groceries', outCents: 9_000, inCents: 0, count: 2, lastAt: now.toISOString(), source: 'up', ...over });

let ledger: LedgerRow[] = [];
let recent: unknown[] = [];
const changeShop = vi.fn(async (_: unknown) => ({ costItemId: null, ids: ['t1'] }));
const updateTransaction = vi.fn(async (id: string, patch: object) => ({ id, ...patch }));
const api = {
  status: vi.fn(async () => ({ allowed: true, connection: { shareMode: 'household' } })),
  overview: vi.fn(async () => ({ month: monthStartOf(now), spentCents: 0, ledger, links: [], actualsSince: null, recent, categories: [], accounts: [] })),
  sync: vi.fn(async () => ({ status: { allowed: true, connection: { shareMode: 'household' } }, saved: 0 })),
  transactions: vi.fn(async () => ({ transactions: [], next: null })),
  changeShop,
  updateTransaction,
} as unknown as UpBankApi;
const wrapper = ({ children }: { children: ReactNode }) => createElement(UpOverviewProvider, { api, enabled: true, linking: true, sharing: false, children });

const said = { message: vi.fn(), success: vi.fn(), error: vi.fn() };
const undo = () => (said.message.mock.lastCall![1] as AppToastOptions).action!.run();
const go = vi.fn();

const groupOf = { id: 'g', chosen_apartment_id: 'flat' };
type Settings = NonNullable<Parameters<typeof useCostsPage>[0]['userSettings']>;
const mount = (settings: Settings = {}, extra: Partial<Parameters<typeof useCostsBoard>[0]> = {}) =>
  renderHook(
    () => {
      const page = useCostsPage({ group: groupOf, currentUserId: 'me', memberProfiles: {}, userSettings: settings, loading: false, exitMs: 0 });
      return { page, board: useCostsBoard({ page, focusId: null, api, go, onOpenPayments: null, onOpenSettings: null, ...extra }) };
    },
    { wrapper },
  );
/** The board once the bank's payments are in. */
const ready = async (...args: Parameters<typeof mount>) => {
  const view = mount(...args);
  await waitFor(() => expect(view.result.current.board.ready).toBe(true));
  return view.result;
};

beforeEach(() => {
  setAppToast({ ...said, info: vi.fn(), dismiss: vi.fn() } as never);
  state.rows = { costs: [cost('Power', { cadence: 'monthly', start_date: '2020-01-01' })] };
  state.off = new Set();
  state.oldServer = false;
  state.loaded = true;
  ledger = [];
  recent = [];
  vi.clearAllMocks();
  resetSkippedShopsForTests();
});
afterEach(() => {
  cleanup();
  clearUpOverviewCache();
});

describe('useCostsPage', () => {
  it('suggests the rent of the chosen home and the setup total, and adds each as a line', async () => {
    state.rows.homes = [{ id: 'flat', rent_per_week: 650 } as Row];
    state.rows.setup = [{ id: 'bed', est_price: 900 } as Row, { id: 'desk', est_price: 100 } as Row];
    const view = await ready();
    expect(view.current.page.suggestions.map((s) => [s.id, s.detail])).toEqual([
      ['rent', '$650/wk · chosen home'],
      ['setup', '$1,000 estimated'],
    ]);
    act(() => view.current.page.suggestions[0].add());
    expect(state.writes.writeRow).toHaveBeenCalledWith(expect.objectContaining({ group_id: 'g', created_by: 'me', category: 'rent', amount: 65_000, cadence: 'weekly' }));
    act(() => view.current.page.suggestions[1].add());
    expect(state.writes.writeRow).toHaveBeenLastCalledWith(expect.objectContaining({ amount: 100_000, cadence: 'one_off' }));
  });

  it('a dismiss that did not save brings the suggestions back', async () => {
    state.rows.homes = [{ id: 'flat', rent_per_week: 650 } as Row];
    const view = await ready();
    let answer: (ok: boolean) => void = () => {};
    state.save.mockImplementationOnce(() => new Promise<boolean>((resolve) => (answer = resolve)));
    act(() => view.current.page.dismissSuggestions());
    expect(view.current.page.suggestions).toEqual([]);
    await act(async () => answer(false));
    expect(view.current.page.suggestions).toHaveLength(1);
  });

  it('never reads the homes or the setup list with that suggestion off', async () => {
    state.rows.homes = [{ id: 'flat', rent_per_week: 650 } as Row];
    state.rows.setup = [{ id: 'bed', est_price: 900 } as Row];
    state.off = new Set(['costs.suggest-rent', 'costs.suggest-setup']);
    expect((await ready()).current.page.suggestions).toEqual([]);
  });

  it('opens the sheet fresh each time, and saves, archives and deletes from it', async () => {
    const view = await ready();
    const item = view.current.page.items[0];
    act(() => view.current.page.addCost('rent'));
    const first = view.current.page.sheet.key;
    expect(view.current.page.sheet).toMatchObject({ open: true, item: undefined, category: 'rent' });
    act(() => view.current.page.sheet.close());
    act(() => view.current.page.addCost('rent'));
    // Two adds in a row: the second form starts empty.
    expect(view.current.page.sheet.key).not.toBe(first);

    act(() => view.current.page.openItem(item));
    act(() => view.current.page.sheet.save({ ...item, name: 'Gas' }));
    expect(state.writes.writeRow).toHaveBeenCalledWith(expect.objectContaining({ id: 'Power', name: 'Gas' }));
    expect(view.current.page.sheet.open).toBe(false);

    act(() => view.current.page.openItem(item));
    act(() => view.current.page.sheet.archive!(item, true));
    expect(state.writes.patchRow).toHaveBeenCalledWith('Power', expect.objectContaining({ archived: true }));
    expect(view.current.page.sheet.open).toBe(false);

    act(() => view.current.page.openItem(item));
    act(() => view.current.page.sheet.remove('Power'));
    expect(state.writes.softDeleteRow).toHaveBeenCalledWith('Power');
    expect(state.forget).toHaveBeenCalledWith(item, 'client');
    expect(view.current.page.sheet.open).toBe(false);
  });

  it('adds a reminder to cancel, and says so when it could not', async () => {
    const view = await ready();
    const sub = { name: 'Netflix', item: cost('netflix') } as never;
    await act(async () => view.current.page.insights!.onRemind!(sub));
    expect(state.remind).toHaveBeenCalledWith('client', expect.objectContaining({ groupId: 'g', title: 'Cancel Netflix?', assignedTo: 'me' }));
    expect(said.success).toHaveBeenCalledWith('Reminder added for Netflix', undefined);
    state.remind.mockRejectedValueOnce(new Error('offline'));
    await act(async () => view.current.page.insights!.onRemind!(sub));
    expect(said.error).toHaveBeenCalledWith("Couldn't add the reminder.", undefined);
  });

  it('waits for the lines', () => {
    state.loaded = false;
    state.rows = {};
    expect(mount().result.current.page.ready).toBe(false);
  });
});

const lineOf = (view: { current: ReturnType<typeof mount>['result']['current'] }, name: string) => {
  const row = [...view.current.board.categories, ...(view.current.board.income ? [view.current.board.income] : [])].find((c) => c.category.lines.some((l) => l.name === name))!;
  if (!row.open) act(() => row.toggle());
  return [...view.current.board.categories, ...(view.current.board.income ? [view.current.board.income] : [])].flatMap((c) => c.lines).find((l) => l.line.name === name)!;
};

/** Acts on a line, once its category is open. */
const on = async (view: Parameters<typeof lineOf>[0], name: string, run: (line: ReturnType<typeof lineOf>) => void) => {
  const line = lineOf(view, name);
  await act(async () => run(line));
};

describe('useCostsBoard', () => {
  it('gives a line only what it can do: a shop hides, a cost archives', async () => {
    ledger = [shop('Coles')];
    const view = await ready();
    expect(lineOf(view, 'Coles')).toMatchObject({ away: { kind: 'hide', label: 'Hide' }, move: expect.any(Function) });
    expect(lineOf(view, 'Power')).toMatchObject({ away: { kind: 'archive', label: 'Archive' }, move: expect.any(Function) });
    // A shut category works out no lines.
    act(() => view.current.board.categories[0].toggle());
    expect(view.current.board.categories[0].lines).toEqual([]);
  });

  it('income can be archived with a swipe too', async () => {
    state.rows.costs = [cost('Pay', { category: 'income', amount: 300_000 })];
    const view = await ready();
    const pay = lineOf(view, 'Pay');
    expect(pay.away?.label).toBe('Archive');
    act(() => pay.away!.run());
    expect(state.writes.patchRow).toHaveBeenCalledWith('Pay', expect.objectContaining({ archived: true }));
  });

  it('an older server offers neither', async () => {
    ledger = [shop('Coles')];
    state.oldServer = true;
    const view = await ready();
    expect(lineOf(view, 'Coles')).toMatchObject({ away: null, move: undefined });
    expect(view.current.board).toMatchObject({ movePayment: null, toSort: null, more: { addIncome: null } });
  });

  it('moves a line with Undo back to where it was', async () => {
    const view = await ready();
    await on(view, 'Power', (l) => l.move!());
    expect(view.current.board.pickSheet.pick).toMatchObject({ title: 'Move Power', current: 'utilities' });
    await act(async () => view.current.board.pickSheet.pick!.onPick('internet', false));
    expect(state.writes.patchRow).toHaveBeenLastCalledWith('Power', { category: 'internet' });
    expect(said.message).toHaveBeenCalledWith(expect.stringMatching(/^Moved Power to /), expect.anything());
    await act(async () => undo());
    expect(state.writes.patchRow).toHaveBeenLastCalledWith('Power', { category: 'utilities' });
  });

  it('hides a shop with Undo, and says so when the server could not bring it back', async () => {
    ledger = [shop('Coles')];
    const view = await ready();
    await on(view, 'Coles', (l) => l.away!.run());
    expect(changeShop).toHaveBeenCalledWith(expect.objectContaining({ vendor: 'Coles', hidden: true }));
    changeShop.mockRejectedValueOnce(new Error('offline'));
    await act(async () => undo());
    expect(changeShop).toHaveBeenLastCalledWith({ ids: ['t1'], hidden: false });
    expect(said.error).toHaveBeenCalledWith("Couldn't bring it back.", undefined);
  });

  it('a hold opens the menu, a tap the shop or the cost', async () => {
    ledger = [shop('Coles')];
    const view = await ready();
    await on(view, 'Coles', (l) => l.sheet());
    expect(view.current.board.rowSheet.state?.menu.title).toBe('Coles');
    act(() => view.current.board.rowSheet.close());
    await on(view, 'Coles', (l) => l.open());
    expect(view.current.board.shopSheet.line?.name).toBe('Coles');
    await on(view, 'Power', (l) => l.open());
    expect(view.current.page.sheet.item?.id).toBe('Power');
  });

  it('moves a whole shop from its payments sheet, once that sheet is shut', async () => {
    ledger = [shop('Coles')];
    const view = await ready();
    await on(view, 'Coles', (l) => l.open());
    act(() => view.current.board.shopSheet.move!());
    expect(view.current.board.shopSheet.line).toBeNull();
    await waitFor(() => expect(view.current.board.pickSheet.pick?.title).toBe('Move Coles'));
  });

  it('shows one category alone, open, and all of them again', async () => {
    ledger = [shop('Coles')];
    const view = await ready();
    expect(view.current.board.categories).toHaveLength(2);
    act(() => view.current.board.pickFocus('utilities'));
    expect(view.current.board.categories.map((c) => [c.id, c.open])).toEqual([['utilities', true]]);
    act(() => view.current.board.clearFocus());
    expect(view.current.board.categories).toHaveLength(2);
  });

  it('More shuts before its row acts', async () => {
    const pay = vi.fn();
    const view = await ready({}, { onOpenPayments: pay });
    act(() => view.current.board.more.show());
    act(() => view.current.board.more.payments!());
    expect(view.current.board.more.open).toBe(false);
    expect(pay).toHaveBeenCalled();
    act(() => view.current.board.more.show());
    act(() => view.current.board.more.ask());
    expect(state.popup).toHaveBeenCalledWith({ ask: expect.stringMatching(/^Help me make sense of my costs in /) });
    expect(view.current.board.more).toMatchObject({ open: false, settings: null, addIncome: expect.any(Function) });
  });

  it('moves a payment of the Latest card alone or with its shop', async () => {
    const view = await ready();
    const t = { id: 't9', description: 'Cafe', category: null, amountCents: -900 } as never;
    act(() => view.current.board.movePayment!(t));
    expect(view.current.board.pickSheet.pick?.scope?.label).toBe('Every payment at Cafe');
    await act(async () => view.current.board.pickSheet.pick!.onPick('outing', false));
    expect(updateTransaction).toHaveBeenCalledWith('t9', { costCategory: 'outing' });
    await act(async () => view.current.board.pickSheet.pick!.onPick('outing', true));
    expect(changeShop).toHaveBeenLastCalledWith({ vendor: 'Cafe', category: 'outing' });
  });
});

describe('useToSortCard', () => {
  it('takes a sorted shop off at once and goes to the next one', async () => {
    ledger = [shop('Cafe', { sourceCategory: 'restaurants-and-cafes', outCents: 9_000 }), shop('Bunnings', { sourceCategory: null, outCents: 2_000 })];
    const board = await ready();
    const onSort = vi.fn();
    const onOther = vi.fn();
    const card = renderHook(() => useToSortCard({ month: board.current.board.month, monthName: 'May', choices: board.current.board.choices, onSort, onOther })).result;
    expect(card.current).toMatchObject({ name: 'Cafe', count: '2 new shops', place: '1 of 2', dots: ['now', 'next'] });
    act(() => card.current!.sort(card.current!.guess!));
    expect(onSort).toHaveBeenCalledWith(expect.objectContaining({ name: 'Cafe' }), expect.any(String));
    expect(card.current).toMatchObject({ name: 'Bunnings', count: '1 new shop', place: '2 of 2', dots: ['done', 'now'] });
    act(() => card.current!.skip());
    expect(card.current).toBeNull();
  });
});

describe('useCostsGlance', () => {
  const open = (current = true, marks: Record<string, string> | null = {}) =>
    renderHook(() => useCostsGlance(api, { items: state.rows.costs as CostItem[], goalCents: null, current, marks }), { wrapper }).result;

  it('lists the last three payments, for this month only', async () => {
    recent = [1, 2, 3, 4].map((n) => ({ id: `t${n}`, description: `Shop ${n}`, amountCents: n === 1 ? 5_000 : -1_000, occurredAt: now.toISOString(), pending: n === 2, categoryLabel: 'Groceries', costItemId: n === 3 ? 'Power' : null, category: null }));
    const card = open();
    await waitFor(() => expect(card.current.latest?.rows).toHaveLength(3));
    expect(card.current.latest!.rows.map((r) => r.amount)).toEqual(['+$50', '$10', '$10']);
    expect(card.current.latest!.rows[1].meta).toMatch(/^Pending · .* · Groceries$/);
    expect(card.current.latest!.rows[2].meta).toMatch(/ · Power$/);
    expect(open(false).current.latest).toBeNull();
  });

  it('keeps the insights page away with the module off', () => {
    expect(open(true, null).current.insights).toBeNull();
  });
});

describe('useInsightsCard', () => {
  it('keeps or cancels a subscription, reminds once, and hides with Undo', async () => {
    state.rows.costs = [cost('Netflix', { category: 'subscription', cadence: 'monthly', start_date: '2020-01-01' }), cost('Spotify', { category: 'subscription', cadence: 'monthly', start_date: '2020-01-01' })];
    let marks: Record<string, string> = {};
    const onRemind = vi.fn();
    const props = () => ({ items: state.rows.costs as CostItem[], goalCents: null, marks, onMarks: (change: (cur: typeof marks) => typeof marks) => void (marks = change(marks)), onOpenItem: vi.fn(), onOpenCategory: vi.fn(), onRemind });
    const card = renderHook(() => useInsightsCard(props(), go), { wrapper });
    const review = () => card.result.current.review;
    expect(review().subscriptions.map((s) => [s.sub.name, s.choice])).toEqual([['Netflix', null], ['Spotify', null]]);
    act(() => review().decide(review().subscriptions[0].sub, 'cancel'));
    card.rerender();
    expect(review()).toMatchObject({ decided: 1, subscriptions: [{ choice: 'cancel' }, { choice: null }] });
    act(() => review().decide(review().subscriptions[0].sub, 'cancel'));
    expect(onRemind).toHaveBeenCalledTimes(1);

    const insight = card.result.current.top[0];
    act(() => card.result.current.hide(insight));
    expect(marks).toHaveProperty([insight.key]);
    act(() => undo());
    expect(marks).not.toHaveProperty([insight.key]);
  });
});
