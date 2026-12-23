// @vitest-environment jsdom
// Every write of a gift idea, with its Shopper watch and Budget line, keeps
// the surprise its occasion is.
import { observable, type Observable } from '@legendapp/state';
import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { CostItem } from '../../types';
import type { ShopperWant } from '../shopper/shopper';
import { buildGiftIdea, buildOccasion, buildWishlistItem, type GiftIdea, type Occasion } from './occasions';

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

// eslint-disable-next-line import/first
import { useOccasions } from './use-occasions';

const rows = <T extends { deleted: boolean }>(table: Table) => Object.values((stores[table].peek() ?? {}) as unknown as Record<string, T>).filter((r) => !r.deleted);
const put = (table: Table, row: { id: string }) => (stores[table] as unknown as Observable<Record<string, object>>)[row.id].set(row);

const party = buildOccasion({ id: 'party', groupId: 'g', title: 'Surprise party', kind: 'other', date: '2027-01-30', hiddenFrom: ['noa'], createdBy: 'ava' });
const caterer = buildGiftIdea({ id: 'i', groupId: 'g', title: 'Caterer', occasionId: 'party', priceCents: 30000, hiddenFrom: [], createdBy: 'ava' });
const open = () => renderHook(() => useOccasions('g', 'ava', { costs: true, shopper: true }));

beforeEach(() => {
  for (const t of ['occasions', 'ideas', 'wishes', 'costs', 'wants'] as const) stores[t] = observable({}) as never;
});

it('an idea under a surprise, its watch and its Budget line give nothing away, whatever the form sent', () => {
  put('occasions', party);
  const { result } = open();
  act(() => void result.current.saveIdea(caterer, { inBudget: true, watch: true }));
  expect(rows<GiftIdea>('ideas')).toMatchObject([{ title: 'Caterer', hidden_from: ['noa'] }]);
  expect(rows<ShopperWant>('wants')).toMatchObject([{ title: 'Caterer', hidden_from: ['noa'] }]);
  expect(rows<CostItem>('costs')).toMatchObject([{ name: 'Gift', provider: null }]);
});

it('keeping an occasion from someone keeps what is already under it from them too', () => {
  const shared: Occasion = { ...party, hidden_from: [] };
  put('occasions', shared);
  const { result } = open();
  act(() => void result.current.saveIdea(caterer, { inBudget: true, watch: true }));
  expect(rows<CostItem>('costs')[0].name).toBe('Caterer');
  act(() => result.current.saveOccasion(party));
  // The old row goes while Noa can still see it, so their device drops it.
  expect((stores.ideas.peek() as unknown as Record<string, GiftIdea>).i.deleted).toBe(true);
  expect(rows<GiftIdea>('ideas')).toMatchObject([{ title: 'Caterer', hidden_from: ['noa'], status: 'watching' }]);
  expect(rows<ShopperWant>('wants')).toMatchObject([{ hidden_from: ['noa'] }]);
  expect(rows<CostItem>('costs')).toMatchObject([{ name: 'Gift' }]);
  expect(rows<Occasion>('occasions')).toMatchObject([{ hidden_from: ['noa'] }]);
});

it('keeping an occasion from someone leaves what was edited in Costs alone', () => {
  const shared: Occasion = { ...party, hidden_from: [] };
  put('occasions', shared);
  const { result } = open();
  act(() => void result.current.saveIdea(caterer, { inBudget: true, watch: false }));
  const line = rows<CostItem>('costs')[0];
  // The deposit was paid first, and the idea's price went away.
  act(() => {
    put('costs', { ...line, amount: 12000, notes: 'Deposit', start_date: '2026-12-01' } as CostItem);
    put('ideas', { ...rows<GiftIdea>('ideas')[0], price_cents: null } as GiftIdea);
  });
  act(() => result.current.saveOccasion(party));
  expect(rows<CostItem>('costs')).toMatchObject([{ id: line.id, name: 'Gift', amount: 12000, notes: 'Deposit', start_date: '2026-12-01' }]);
  expect(rows<GiftIdea>('ideas')).toMatchObject([{ cost_item_id: line.id, hidden_from: ['noa'] }]);
});

it('taking a wish keeps it from its owner and from whoever that birthday is kept from', () => {
  put('occasions', buildOccasion({ id: 'b', groupId: 'g', title: "Noa's birthday", kind: 'birthday', date: '1990-03-01', personId: 'noa', hiddenFrom: ['mia'], createdBy: 'ava' }));
  const { result } = open();
  act(() => void result.current.takeWish(buildWishlistItem({ id: 'w', groupId: 'g', userId: 'noa', title: 'Robe' })));
  expect(rows<GiftIdea>('ideas')).toMatchObject([{ title: 'Robe', occasion_id: 'b', hidden_from: ['noa', 'mia'] }]);
});
