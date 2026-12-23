// @vitest-environment jsdom
// HOUP-1191: the Occasions page (core useOccasionsPage), once for both apps.
import { observable, type Observable } from '@legendapp/state';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addCalendarDays } from '../costs/costs';
import { toISODate } from '../../date-utils';
import { buildGiftIdea, buildOccasion, buildWishlistItem } from './occasions';

type Table = 'occasions' | 'ideas' | 'wishes' | 'costs' | 'wants';
const stores = vi.hoisted(() => ({}) as Record<Table, Observable<Record<string, never>>>);
vi.mock('../../data/stores', () => ({
  occasions$: () => stores.occasions,
  giftIdeas$: () => stores.ideas,
  wishlistItems$: () => stores.wishes,
  costItems$: () => stores.costs,
  shopperWants$: () => stores.wants,
}));
vi.mock('../../data/create-group-store', async (original) => ({ ...(await original<object>()), useReconnectSync: () => {} }));
vi.mock('../../modules-store', () => ({ useModules: () => ({ feature: () => true, server: () => true }) }));
vi.mock('../../use-user-setting', () => ({ useSaveSettings: () => ({ save: async () => true }) }));

const { useOccasionsPage } = await import('./use-occasions-page');

const put = (table: Table, row: { id: string }) => (stores[table] as unknown as Observable<Record<string, object>>)[row.id].set(row);
const row = (table: Table, id: string) => (stores[table].peek() as unknown as Record<string, Record<string, unknown>>)[id];
const inDays = (n: number) => toISODate(addCalendarDays(new Date(), n));
const day = (id: string, days: number, over: object = {}) => put('occasions', { ...buildOccasion({ id, groupId: 'g', title: id, kind: 'other', date: inDays(days), hiddenFrom: [], createdBy: 'ava' }), ...over });
const idea = (id: string, over: object = {}) => put('ideas', { ...buildGiftIdea({ id, groupId: 'g', title: id, occasionId: 'Fete', hiddenFrom: [], createdBy: 'ava' }), ...over });
const wish = (id: string, userId: string, over: object = {}) => put('wishes', { ...buildWishlistItem({ id, groupId: 'g', userId, title: id }), ...over });

const openUrl = vi.fn();
const showList = vi.fn();
const profiles = { ava: { email: 'a@x', name: 'Ava Li', avatar: null }, noa: { email: 'n@x', name: 'Noa Li', avatar: null } };
const mount = () => renderHook(() => useOccasionsPage({ group: { id: 'g' }, currentUserId: 'ava', memberProfiles: profiles, userSettings: {}, loading: false, exitMs: 0, openUrl, showList })).result;

beforeEach(() => {
  for (const t of ['occasions', 'ideas', 'wishes', 'costs', 'wants'] as const) stores[t] = observable({}) as never;
  vi.clearAllMocks();
});
afterEach(cleanup);

describe('useOccasionsPage', () => {
  it('puts the next day in focus, and another once it is picked', () => {
    day('Fete', 10, { budget_cents: 10_000 });
    day('Party', 3);
    idea('Hat', { price_cents: 2_500, status: 'bought' });
    const page = mount();
    expect(page.current.ready).toBe(true);
    expect(page.current.occasions.rows.map((o) => [o.title, o.current])).toEqual([['Party', true], ['Fete', false]]);
    act(() => page.current.openOccasion('Fete'));
    expect(showList).toHaveBeenCalledTimes(1);
    expect(page.current.focus).toMatchObject({ own: false, budget: '$25 of $100', ideas: { rows: [{ title: 'Hat' }], fold: null } });
  });

  it('folds a long list, and says how many more it holds', () => {
    for (let i = 1; i <= 6; i++) day(`Day ${i}`, i);
    const page = mount();
    expect(page.current.occasions.rows).toHaveLength(4);
    expect(page.current.occasions.fold).toMatchObject({ label: 'Show 2 more', open: false });
    act(() => page.current.occasions.fold!.toggle());
    expect(page.current.occasions.rows).toHaveLength(6);
    expect(page.current.occasions.fold).toMatchObject({ label: 'Show less', open: true });
  });

  it("an idea's row opens its card and its menu acts on it", () => {
    day('Fete', 10);
    idea('Hat', { url: 'https://shop/hat' });
    const page = mount();
    const hat = page.current.focus!.ideas.rows[0];
    act(() => hat.open());
    expect(page.current.ideaCard).toMatchObject({ shown: { id: 'Hat' }, open: true });
    act(() => page.current.ideaCard.editAll(row('ideas', 'Hat') as never));
    expect(page.current.ideaCard.shown).toBeNull();
    expect(page.current.ideaSheet).toMatchObject({ open: true, idea: { id: 'Hat' }, occasion: { id: 'Fete' } });

    const actions = Object.fromEntries(hat.menu().actions.flatMap((a) => (a ? [[a.id, a]] : [])));
    act(() => actions.link.run!());
    expect(openUrl).toHaveBeenCalledWith('https://shop/hat');
    act(() => actions.bought.run!());
    expect(row('ideas', 'Hat').status).toBe('bought');
  });

  it('gives each opening of a sheet a fresh form', () => {
    day('Fete', 10);
    const page = mount();
    act(() => page.current.focus!.addIdea());
    const first = page.current.ideaSheet.key;
    expect(page.current.ideaSheet).toMatchObject({ shown: true, idea: undefined, occasion: { id: 'Fete' } });
    act(() => page.current.ideaSheet.close());
    act(() => page.current.focus!.addIdea());
    expect(page.current.ideaSheet.key).not.toBe(first);
    act(() => page.current.addOccasion());
    expect(page.current.occasionSheet).toMatchObject({ shown: true, occasion: undefined, calendar: true });
  });

  it('keeps your wishlist and the others apart, and takes a wish', () => {
    wish('Book', 'ava', { price_cents: 3_000 });
    wish('Lamp', 'noa', { url: 'https://shop/lamp' });
    const page = mount();
    expect(page.current.mine).toMatchObject({ rows: [{ title: 'Book', price: '$30' }], addLabel: 'Add to your wishlist' });
    act(() => page.current.mine.rows[0].open());
    expect(page.current.wishSheet).toMatchObject({ shown: true, item: { id: 'Book' } });
    expect(page.current.others).toMatchObject([{ name: 'Noa', rows: [{ title: 'Lamp', taken: null }] }]);
    act(() => page.current.others[0].rows[0].link!.open());
    expect(openUrl).toHaveBeenCalledWith('https://shop/lamp');
    act(() => page.current.others[0].rows[0].take());
    expect(page.current.others[0].rows[0].taken).toBeTruthy();
  });
});
