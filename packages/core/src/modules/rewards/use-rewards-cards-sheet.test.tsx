// @vitest-environment jsdom

import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { LoyaltyCard } from '../../types';
import { useRewardsCardsSheet, useTillCardForm } from './use-rewards-cards-sheet';

const state = vi.hoisted(() => ({ live: null as unknown }));
vi.mock('../../data/edited-row', async (real) => ({ ...(await real<object>()), liveRow: (_: unknown, row: object) => state.live ?? row }));
vi.mock('../../data/stores/loyalty-cards-store', () => ({ loyaltyCards$: {} }));
vi.mock('../../data/store-environment', async (real) => ({ ...(await real<object>()), envRandomUUID: () => 'new-id' }));
vi.mock('../../feel', () => ({ feel: vi.fn() }));

const card = (id: string, extra: Partial<LoyaltyCard> = {}) =>
  ({ id, group_id: 'g', name: 'Gym', number: '12345678', format: 'code128', deleted: false, ...extra }) as LoyaltyCard;

describe('useRewardsCardsSheet', () => {
  it('opens on the form with no cards, on the list with some, and on the card it is given', () => {
    const on = (cards: LoyaltyCard[], initialCardId?: string) =>
      renderHook(() => useRewardsCardsSheet({ open: true, cards, groupId: 'g', initialCardId, onSave: vi.fn(), onDelete: vi.fn() })).result.current.view;
    expect(on([])).toEqual({ kind: 'edit', id: null });
    expect(on([card('a')])).toEqual({ kind: 'list' });
    expect(on([card('a')], 'a')).toEqual({ kind: 'show', id: 'a' });
  });

  it('keeps what someone else changed on the card meanwhile', () => {
    const onSave = vi.fn();
    const { result, rerender } = renderHook(({ cards }) => useRewardsCardsSheet({ open: true, cards, groupId: 'g', onSave, onDelete: vi.fn() }), {
      initialProps: { cards: [card('a')] },
    });
    act(() => result.current.edit(card('a')));
    // The list and the store change together.
    state.live = card('a', { number: '99999999' });
    rerender({ cards: [state.live as LoyaltyCard] });
    act(() => result.current.form.onSubmit({ name: 'My gym', number: '12345678', format: 'code128' }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ id: 'a', name: 'My gym', number: '99999999' }));
    expect(result.current.view).toEqual({ kind: 'show', id: 'a' });
    state.live = null;
  });
});

describe('a card that someone removes while its form is open', () => {
  it('goes back to the list', () => {
    const { result, rerender } = renderHook(({ cards }) => useRewardsCardsSheet({ open: true, cards, groupId: 'g', onSave: vi.fn(), onDelete: vi.fn() }), {
      initialProps: { cards: [card('a'), card('b')] },
    });
    act(() => result.current.edit(card('a')));
    rerender({ cards: [card('b')] });
    act(() => result.current.form.onBack());
    expect(result.current.view).toEqual({ kind: 'list' });
  });
});

describe('useTillCardForm', () => {
  it('says what is missing only once Save was tried', () => {
    const onSubmit = vi.fn();
    const { result } = renderHook(() => useTillCardForm({ onSubmit }));
    expect(result.current.nameError).toBeNull();
    act(() => result.current.submit());
    expect(result.current.nameError).toBe('Give the card a name');
    expect(onSubmit).not.toHaveBeenCalled();
    act(() => result.current.setName(' Gym '));
    act(() => result.current.setNumber('1234 5678'));
    act(() => result.current.submit());
    expect(onSubmit).toHaveBeenCalledWith({ name: 'Gym', number: '12345678', format: 'code128' });
  });
});
