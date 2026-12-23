// @vitest-environment jsdom
// HOUP-1190: the Checklists section (core useChecklistsPage), a new list
// (useNewChecklist) and one list's page (useChecklistPage), once for the phone
// and the web.
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAppToast, type AppToastOptions } from '../../app-toast';
import type { Checklist, ChecklistTaskItem, ChecklistTemplate, ChecklistTemplateItem } from '../../types';

type Writes = { writeRow: ReturnType<typeof vi.fn>; patchRow: ReturnType<typeof vi.fn>; softDeleteRow: ReturnType<typeof vi.fn> };
const state = vi.hoisted(() => ({
  rows: {} as Record<string, { id: string }[]>,
  writes: {} as Record<string, Writes>,
  on: {} as Record<string, boolean>,
  confirm: vi.fn(async (_: unknown) => true),
  feel: vi.fn(),
  saved: vi.fn(),
  deleted: vi.fn(),
  dated: vi.fn(),
  renamed: vi.fn((_: unknown, title: string) => !!title.trim()),
  again: vi.fn((list: Checklist) => ({ ...list, id: 'copy' })),
  renewed: vi.fn((list: Checklist): Checklist | null => ({ ...list, id: 'next' })),
  item: { toggleItem: vi.fn(), setItemsDone: vi.fn(), syncAfterClear: vi.fn(), addItems: vi.fn(), restoreItems: vi.fn(), renameItem: vi.fn(), repriceItem: vi.fn() },
}));
const store = (name: string) => () => ({ name });
vi.mock('../../data/stores', () => ({
  checklists$: store('lists'),
  checklistItems$: store('items'),
  checklistTemplates$: store('templates'),
  checklistTemplateItems$: store('templateItems'),
  householdTasks$: store('tasks'),
  costItems$: store('costs'),
}));
vi.mock('../../data/create-group-store', () => ({
  useReconnectSync: () => {},
  useStoreHelpers: (s: { name: string }) => (state.writes[s.name] ??= { writeRow: vi.fn(), patchRow: vi.fn(), softDeleteRow: vi.fn() }),
}));
const NONE: never[] = [];
vi.mock('../../data/use-rows', () => ({
  useRows: (s: { name: string }, keep?: (row: never) => boolean) => {
    const rows = state.rows[s.name] ?? NONE;
    return keep ? rows.filter((r) => keep(r as never)) : rows;
  },
}));
vi.mock('../../data/use-store-loaded', () => ({ useStoreLoaded: () => true, useStoreAnswered: () => true }));
vi.mock('../../modules-store', () => ({ useModules: () => ({ feature: (id: string) => !!state.on[id] }) }));
vi.mock('../../dialog-store', () => ({ dialog: { confirm: state.confirm } }));
vi.mock('../../feel', () => ({ feel: state.feel }));
vi.mock('./starter-templates', () => ({ useStarterTemplates: () => {} }));
vi.mock('./use-checklist-item-actions', () => ({ useChecklistItemActions: () => state.item }));
vi.mock('./checklist-runs', () => ({
  saveNewChecklist: state.saved,
  deleteChecklist: state.deleted,
  setChecklistDate: state.dated,
  renameChecklist: state.renamed,
  startChecklistAgain: state.again,
  renewChecklist: state.renewed,
}));

const { useChecklistsPage } = await import('./use-checklists-page');
const { useNewChecklist } = await import('./use-new-checklist');
const { useChecklistPage } = await import('./use-checklist-page');

const list = (id: string, over: Partial<Checklist> = {}) =>
  ({ id, group_id: 'g', title: id, type: 'plain', scheduled_date: null, completed_at: null, repeat_cadence_days: null, repeat_renewal_mode: null, created_at: '2026-01-01', deleted: false, ...over }) as Checklist;
const item = (id: string, order: number, over: Partial<ChecklistTaskItem> = {}) =>
  ({ id, checklist_id: 'trip', group_id: 'g', label: id, order, is_done: false, cost_cents: null, deleted: false, ...over }) as ChecklistTaskItem;
const says = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(state, { rows: {}, writes: {}, on: { 'tasks.checklists': true, 'costs.from-checklists': true } });
  setAppToast({ message: says, success: vi.fn(), error: vi.fn() });
});
afterEach(() => setAppToast(null));

describe('useChecklistsPage', () => {
  function open() {
    const openList = vi.fn();
    const { result } = renderHook(() => useChecklistsPage({ groupId: 'g', currentUserId: 'me', openList }));
    return { page: () => result.current, openList };
  }

  it('lists the newest first, apart from the finished ones, each with its items', () => {
    state.rows = { lists: [list('old'), list('new', { created_at: '2026-02-01' }), list('done', { completed_at: '2026-01-02' })], items: [item('a', 0, { checklist_id: 'new' })] };
    const { page } = open();
    expect(page().active.map((l) => l.id)).toEqual(['new', 'old']);
    expect(page().completed.map((l) => l.id)).toEqual(['done']);
    expect(page().hero).toEqual({ value: 2, label: 'active', caption: '1 done' });
    expect(page().itemsOf('new').map((i) => i.id)).toEqual(['a']);
    expect(page().itemsOf('old')).toBe(page().itemsOf('done'));
  });

  it('marks done and back, asks before a delete, and opens the fresh copy', async () => {
    const { page, openList } = open();
    act(() => page().setDone(list('trip'), true));
    act(() => page().setDone(list('trip'), false));
    expect(state.writes.lists.patchRow.mock.calls).toEqual([['trip', { completed_at: expect.any(String) }], ['trip', { completed_at: null }]]);
    state.confirm.mockResolvedValueOnce(false);
    await act(async () => page().remove(list('trip')));
    expect(state.deleted).not.toHaveBeenCalled();
    await act(async () => page().remove(list('trip')));
    expect(state.deleted).toHaveBeenCalledTimes(1);
    act(() => page().startAgain(list('trip')));
    expect(state.again).toHaveBeenCalledWith(expect.objectContaining({ id: 'trip' }), { linkTasks: true, userId: 'me' });
    expect(openList).toHaveBeenCalledWith('copy');
  });
});

describe('useNewChecklist', () => {
  function open(linkDate?: string) {
    const openList = vi.fn();
    const { result } = renderHook(() => useNewChecklist({ groupId: 'g', currentUserId: 'me', linkDate, openList }));
    return { page: () => result.current, openList };
  }

  it('makes a list from scratch, and needs a title and the date it says it has', () => {
    const { page, openList } = open();
    act(() => page().create());
    expect(state.saved).not.toHaveBeenCalled();
    act(() => page().setTitle('Camping'));
    act(() => page().setDated(true));
    expect(page().canCreate).toBe(false);
    act(() => page().setDate('2026-12-24'));
    act(() => page().create());
    const [made, items, options] = state.saved.mock.calls[0];
    expect(made).toMatchObject({ title: 'Camping', type: 'plain', scheduled_date: '2026-12-24', created_by: 'me' });
    expect([items, options]).toEqual([[], { linkTasks: true }]);
    expect(openList).toHaveBeenCalledWith(made.id);
  });

  it('starts on the day a link asks for, and ignores a day that is not one', () => {
    expect(open('2026-12-24').page()).toMatchObject({ dated: true, date: '2026-12-24' });
    expect(open('tomorrow').page()).toMatchObject({ dated: false, date: '' });
  });

  it('copies a template with its own items only', () => {
    const template = (id: string) => ({ id, group_id: 'g', title: id, default_type: 'shopping', deleted: false }) as ChecklistTemplate;
    const line = (id: string, template_id: string) => ({ id, template_id, group_id: 'g', label: id, order: 0, deleted: false }) as ChecklistTemplateItem;
    state.rows = { templates: [template('Zoo'), template('Beach')], templateItems: [line('hat', 'Beach'), line('map', 'Zoo'), line('towel', 'Beach')] };
    const { page } = open();
    expect(page().templates.map((t) => [t.template.id, t.meta])).toEqual([['Beach', 'Shopping · 2 items'], ['Zoo', 'Shopping · 1 item']]);
    act(() => page().createFrom(page().templates[0].template));
    expect(state.saved.mock.calls[0][1].map((i: ChecklistTaskItem) => i.label)).toEqual(['hat', 'towel']);
  });
});

describe('useChecklistPage', () => {
  function open(items: ChecklistTaskItem[], over: Partial<Checklist> = {}) {
    state.rows = { lists: [list('trip', over)], items };
    const openList = vi.fn();
    const leave = vi.fn();
    const { result } = renderHook(() => useChecklistPage({ checklistId: 'trip', groupId: 'g', currentUserId: 'me', userSettings: null, openList, leave }));
    return { page: () => result.current, openList, leave };
  }
  const orders = () => state.writes.items.patchRow.mock.calls;

  it('moves items and writes only the rows whose place changed', () => {
    const { page } = open([item('c', 2), item('a', 0), item('b', 1), item('d', 3)]);
    expect(page().orderedItems.map((i) => i.id)).toEqual(['a', 'b', 'c', 'd']);
    act(() => page().items.moveTo(page().orderedItems[1], 2));
    expect(orders()).toEqual([['c', { order: 1 }], ['b', { order: 2 }]]);
    act(() => page().items.moveTo(page().orderedItems[0], -1));
    act(() => page().items.reorder(['a', 'b', 'c', 'd']));
    expect(orders()).toHaveLength(2);
  });

  it('moves an item past one with the same order (two people added at once)', () => {
    const { page } = open([item('a', 0), item('b', 1), item('c', 1)]);
    act(() => page().items.moveTo(page().orderedItems[2], 1));
    expect(orders()).toEqual([['b', { order: 2 }]]);
  });

  it('clears the finished items in one go, with one Undo for all of them', () => {
    const { page } = open([item('a', 0, { is_done: true }), item('b', 1), item('c', 2, { is_done: true })]);
    expect([page().openCount, page().doneCount]).toEqual([1, 2]);
    act(() => page().clearCompleted());
    expect(state.writes.items.softDeleteRow.mock.calls).toEqual([['a'], ['c']]);
    expect(state.item.syncAfterClear).toHaveBeenCalledTimes(1);
    expect(state.item.syncAfterClear.mock.calls[0][0].map((i: ChecklistTaskItem) => i.id)).toEqual(['b']);
    const [text, options] = says.mock.lastCall as [string, AppToastOptions];
    expect(text).toBe('2 items deleted');
    act(() => options.action?.run());
    expect(state.item.restoreItems).toHaveBeenCalledTimes(1);
    expect(state.item.restoreItems.mock.calls[0][0]).toHaveLength(2);
  });

  it('celebrates the tick that finishes the list, and not the others', () => {
    const { page } = open([item('a', 0, { is_done: true }), item('b', 1), item('c', 2)]);
    act(() => page().items.toggle(page().orderedItems[1]));
    expect(state.feel).toHaveBeenLastCalledWith('tick');
    act(() => page().items.toggle(page().orderedItems[0]));
    expect(state.feel).toHaveBeenLastCalledWith('select');
    const last = open([item('a', 0, { is_done: true }), item('b', 1)]);
    act(() => last.page().items.toggle(last.page().orderedItems[1]));
    expect(state.feel).toHaveBeenLastCalledWith('celebrate');
  });

  it('counts the money of a shopping list, and hides it with no prices', () => {
    const { page } = open([item('a', 0, { is_done: true, cost_cents: 500 }), item('b', 1, { cost_cents: 1500 })], { type: 'shopping' });
    expect(page().spend).toEqual({ spent: '$5.00', total: '$20.00' });
    expect(page().logsCosts).toBe(true);
    expect(open([item('a', 0)], { type: 'shopping' }).page().spend).toBeNull();
    expect(open([item('a', 0, { cost_cents: 500 })]).page().spend).toBeNull();
  });

  it('names its date for where it shows, and an empty date clears it', () => {
    const { page } = open([]);
    expect(page().date).toMatchObject({ label: 'Date on dashboard', value: '', text: 'Add date', className: 'text-muted-foreground' });
    act(() => page().date.set(''));
    expect(state.dated).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'trip' }), null, { linkTasks: true, userId: 'me' });
    state.on = {};
    expect(open([]).page().date.label).toBe('Date');
  });

  it('offers the next cycle only once it is due, and opens the copy in its place', () => {
    const due = { type: 'repeating', scheduled_date: '2020-01-01', repeat_cadence_days: 7 } as const;
    const { page, openList } = open([], due);
    expect(page().renewal).toMatchObject({ button: 'Start next cycle' });
    act(() => page().renewal?.run());
    expect(openList).toHaveBeenLastCalledWith('next', { replace: true });

    const reset = open([], { ...due, repeat_renewal_mode: 'reset' });
    expect(reset.page().renewal).toMatchObject({ button: 'Reset for next cycle' });
    state.renewed.mockImplementationOnce((l) => l);
    act(() => reset.page().renewal?.run());
    expect(reset.openList).not.toHaveBeenCalled();
    expect(open([], { ...due, scheduled_date: '2999-01-01' }).page().renewal).toBeNull();
    expect(open([], { ...due, completed_at: '2020-01-02' }).page().renewal).toBeNull();
  });

  it('leaves the page only after a delete that someone confirmed', async () => {
    const { page, leave } = open([]);
    state.confirm.mockResolvedValueOnce(false);
    await act(async () => page().remove());
    expect(leave).not.toHaveBeenCalled();
    await act(async () => page().remove());
    expect(state.deleted).toHaveBeenCalledTimes(1);
    expect(leave).toHaveBeenCalledTimes(1);
  });

  it('knows a list that is gone', () => {
    state.rows = {};
    const { result } = renderHook(() => useChecklistPage({ checklistId: 'gone', groupId: 'g', currentUserId: 'me', userSettings: null, openList: vi.fn(), leave: vi.fn() }));
    expect(result.current).toMatchObject({ checklist: null, ready: true });
  });
});
