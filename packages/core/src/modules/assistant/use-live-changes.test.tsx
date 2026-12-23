// @vitest-environment jsdom
// What a reply changed or offers, and the box under a chat, once for both apps.
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GroceryItem } from '../../types';
import type { AssistantChange, AssistantMessage } from './assistant-api';
import type { AssistantThread } from './assistant-thread';
import type { ChangeGroup, SuggestGroup } from './assistant-view';
import { briefSectionView } from '../../use-helper-brief';
import type { BriefSection } from '../../module-helpers';
import { changeHref, liveNeeds, undoAddedOf, useChangeCard, useSuggestedGroceries, type LiveStores } from './use-live-changes';
import { useThreadFooter } from './use-thread-footer';

const store = vi.hoisted(() => ({ items: [] as unknown[], writeRow: vi.fn(), patchRow: vi.fn() }));
vi.mock('../../modules-store', () => ({ useModules: () => ({ server: () => true, feature: () => true, isEnabled: () => true, enabled: new Set(['groceries', 'setup']) }) }));
vi.mock('../../data/create-group-store', async (real) => ({ ...(await real<object>()), useReconnectSync: () => {}, useStoreHelpers: () => store }));
vi.mock('../../data/use-rows', async (real) => ({ ...(await real<object>()), useRows: () => store.items }));
vi.mock('../../data/stores', () => ({ groceryItems$: Object.assign(() => ({}), { collection: 'grocery_items' }) }));

const change = (id: string, patch: Partial<AssistantChange> = {}) => ({ id, verb: 'added', summary: id, ...patch }) as unknown as AssistantChange;
const tasks = (n: number, patch: Partial<ChangeGroup> = {}) =>
  ({ key: 't', module: 'household', label: 'Tasks', rowKind: 'tasks', href: '/tasks', changes: Array.from({ length: n }, (_, i) => change(`t${i}`)), ...patch }) as unknown as ChangeGroup;

beforeEach(() => {
  store.items = [];
  vi.clearAllMocks();
});

describe('useChangeCard', () => {
  it('folds past three, shows all when asked, and Undo runs once', () => {
    const onUndo = vi.fn();
    const { result } = renderHook(() => useChangeCard({ group: tasks(5), renderRow: () => 'row', onUndo }));
    expect([result.current.shown.length, result.current.hidden, result.current.total]).toEqual([3, 2, 5]);
    act(() => result.current.showAll());
    expect(result.current.hidden).toBe(0);
    act(() => result.current.undo?.());
    expect(onUndo).toHaveBeenCalledTimes(1);
    expect([result.current.caption, result.current.undo]).toEqual(['Undone', undefined]);
  });

  it('a shown group lists only what this person has, and is empty without any', () => {
    const shown = tasks(3, { title: 'Overdue' });
    const some = renderHook(() => useChangeCard({ group: shown, renderRow: (r) => (r.id === 't1' ? 'row' : null) }));
    expect(some.result.current.shown.map((c) => c.id)).toEqual(['t1']);
    expect(renderHook(() => useChangeCard({ group: shown, renderRow: () => null })).result.current.empty).toBe(true);
  });
});

describe('undoAddedOf', () => {
  const stores = { softDeleteTask: vi.fn(), softDeleteGrocery: vi.fn() } as unknown as LiveStores;

  it('takes back each added item, and is not offered for anything else', () => {
    undoAddedOf(tasks(2), stores)?.();
    expect(vi.mocked(stores.softDeleteTask).mock.calls).toEqual([['t0'], ['t1']]);
    expect(undoAddedOf(tasks(1, { changes: [change('t0', { verb: 'changed' } as never)] }), stores)).toBeUndefined();
    expect(undoAddedOf(tasks(1, { title: 'Overdue' }), stores)).toBeUndefined();
  });

  it('a removed item has nothing to open', () => {
    expect(changeHref(change('a', { verb: 'removed', href: '/x' } as never), tasks(1))).toBeNull();
    expect(changeHref(change('a'), tasks(1))).toBe('/tasks');
  });
});

it('liveNeeds opens nothing for a chat with no changes', () => {
  const said = (patch: object) => ({ id: 'm', role: 'assistant', text: 'ok', ...patch }) as unknown as AssistantMessage;
  expect(liveNeeds([said({}), said({ role: 'user', changes: [change('a')] })])).toEqual({ rows: false, groceries: false, setup: false });
});

describe('useSuggestedGroceries', () => {
  const group = { key: 's', title: 'For tacos', items: [{ name: 'Limes', quantity: 2 }, { name: 'Corn', note: 'fresh' }] } as unknown as SuggestGroup;
  const use = () => renderHook(() => useSuggestedGroceries({ group, groupId: 'g1', currentUserId: 'me' }));

  it('adds one or all, and a row that is swiped away goes', () => {
    const { result } = use();
    expect(result.current.rows.map((r) => [r.name, r.meta])).toEqual([['Limes', '2'], ['Corn', 'fresh']]);
    act(() => result.current.addAll?.());
    expect(store.writeRow.mock.calls.map((c) => (c[0] as GroceryItem).name)).toEqual(['Limes', 'Corn']);
    act(() => result.current.rows[0].dismiss());
    expect(result.current.rows.map((r) => r.name)).toEqual(['Corn']);
    expect(result.current.addAll).toBeUndefined();
  });

  it('leaves out what is on the list already', () => {
    store.items = [{ id: 'i1', name: 'Limes', status: 'needed' }];
    expect(use().result.current.rows.map((r) => r.name)).toEqual(['Corn']);
  });
});

describe('briefSectionView', () => {
  const state = { brief: null, add: vi.fn(), act: vi.fn(), all: vi.fn(() => 2), dismiss: vi.fn() };

  it('a suggested row adds, a row with an action acts, and a fact only shows', () => {
    const section = {
      id: 'dinners',
      title: 'Dinners',
      allLabel: 'Add all',
      dismissLabel: 'Have it',
      rows: [{ kind: 'suggest', key: 'egg', title: 'Eggs' }, { kind: 'item', id: 'i1', title: 'Milk', action: 'readd' }, { kind: 'item', id: 'n1', title: 'Tonight' }],
    } as unknown as BriefSection;
    const view = briefSectionView(section, state);
    view.rows.slice(0, 2).forEach((r) => r.add());
    expect([state.add.mock.calls, state.act.mock.calls]).toEqual([[['egg']], [['i1']]]);
    expect(view.rows.map((r) => !!r.info)).toEqual([false, false, true]);
    view.all?.run();
    expect(state.all).toHaveBeenCalledWith(section);
    expect([view.rowExtra('i1').needAgain, view.rowExtra('n1').needAgain]).toEqual([true, false]);
  });
});

describe('useThreadFooter', () => {
  const thread = (patch: Partial<AssistantThread>) => ({ conversation: null, kind: 'quick', blocked: null, helper: null, closed: false, messages: [], loading: false, ...patch }) as unknown as AssistantThread;
  const footer = (patch: Partial<AssistantThread>, offline = false) =>
    renderHook(() => useThreadFooter({ thread: thread(patch), offline, groupMembers: [], memberProfiles: {}, currentUserId: 'me' })).result.current;

  it('says whom the chat is with', () => {
    expect(footer({}).placeholder).toBe('Ask Rooftap anything');
    expect(footer({ kind: 'household' }).placeholder).toContain('@Rooftap');
    expect(footer({ kind: 'household', helper: 'groceries' }).placeholder).toContain('everyone at home');
  });

  it('the household chat still works with no Assistant set up, a quick ask does not', () => {
    expect(footer({ kind: 'household', blocked: 'assistant_not_configured' } as never).disabled).toBe(false);
    expect(footer({ blocked: 'assistant_not_configured' } as never)).toMatchObject({ disabled: true, notice: 'assistant_not_configured' });
    expect(footer({ blocked: 'assistant_conversation_closed' } as never)).toMatchObject({ closed: true, notice: null });
    expect(footer({}, true).disabled).toBe(true);
  });
});
