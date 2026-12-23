// @vitest-environment jsdom

// The rewards cards at the checkout in Groceries, on web and phone.
import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { LoyaltyCard } from '../../types';
import { buildRewardScheme, type RewardScheme } from './rewards';

const h = vi.hoisted(() => ({
  cards: [] as unknown[],
  schemes: [] as unknown[],
  writes: [] as unknown[],
}));

vi.mock('../../data/stores', () => ({ loyaltyCards$: () => 'cards', rewardSchemes$: () => 'schemes' }));
vi.mock('../../store-modules', () => ({ syncedGroupId: (_: unknown, id: string) => id }));
vi.mock('../../modules-store', () => ({ useModules: () => ({ enabled: [] }) }));
vi.mock('../../data/use-rows', () => ({ useRows: (store: string) => (store === 'cards' ? h.cards : h.schemes) }));
vi.mock('../../data/create-group-store', () => ({
  useReconnectSync: () => {},
  useStoreHelpers: (store: string) => ({
    writeRow: (row: unknown) => h.writes.push([store, row]),
    patchRow: (id: string, patch: unknown) => h.writes.push([store, id, patch]),
    softDeleteRow: (id: string) => h.writes.push([store, id, 'deleted']),
  }),
}));

import { useLoyaltyWallet } from './use-loyalty-wallet';

const card = (id: string, name: string, schemeId: string | null): LoyaltyCard => ({
  id,
  group_id: 'g1',
  created_by: 'u1',
  name,
  number: '12345678',
  format: 'code128',
  scheme_id: schemeId,
  private: false,
  created_at: 'x',
  updated_at: 'x',
  deleted: false,
});
const scheme: RewardScheme = buildRewardScheme({ id: 's1', groupId: 'g1', name: 'Flybuys family' });
const wallet = () => renderHook(() => useLoyaltyWallet('g1', 'u1')).result;

beforeEach(() => {
  h.cards = [card('c1', 'Flybuys', 's1'), card('c2', 'Corner shop', null)];
  h.schemes = [scheme];
  h.writes = [];
});

it('shows a card by the name its scheme has in Rewards now', () => {
  expect(wallet().current.cards.map((c) => c.name).sort()).toEqual(['Corner shop', 'Flybuys family']);
});

it('keeps the card name when Rewards is off and no scheme is read', () => {
  h.schemes = [];
  expect(wallet().current.cards.map((c) => c.name).sort()).toEqual(['Corner shop', 'Flybuys']);
});

it('renames the scheme when a linked card is renamed in Groceries', () => {
  const result = wallet();
  const linked = result.current.cards.find((c) => c.id === 'c1')!;
  act(() => result.current.saveCard({ ...linked, name: 'Flybuys mum' }));
  expect(h.writes).toEqual([
    ['schemes', 's1', { name: 'Flybuys mum' }],
    ['cards', { ...linked, name: 'Flybuys mum' }],
  ]);
});

it('leaves the scheme alone when only the number changed', () => {
  const result = wallet();
  const linked = result.current.cards.find((c) => c.id === 'c1')!;
  act(() => result.current.saveCard({ ...linked, number: '999' }));
  expect(h.writes).toEqual([['cards', { ...linked, number: '999' }]]);
});
