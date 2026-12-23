// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CostItem } from '../../types';

const sync = vi.hoisted(() => vi.fn(async () => undefined));
const sheet = vi.hoisted(() => vi.fn());
vi.mock('./cost-reminders', async (original) => ({ ...(await original<object>()), syncCostReminders: sync }));
vi.mock('./up-overview', async (original) => ({ ...(await original<object>()), useCostBankLink: () => undefined }));
vi.mock('../../data/store-environment', async (original) => ({ ...(await original<object>()), getStoreEnvironment: () => ({ supabase: {} }) }));
vi.mock('../../data/use-entity-comments', async (original) => ({ ...(await original<object>()), useEntityCommentCount: () => ({ count: 0, latest: null, refresh: () => {} }) }));
vi.mock('../../data/use-comment-reads', async (original) => ({ ...(await original<object>()), useCommentsUnread: () => false }));
vi.mock('../../comments-sheet', async (original) => ({ ...(await original<object>()), openCommentsSheet: sheet }));

import { costRowNote, useCostRow } from './use-cost-row';

const daysFromNow = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const cost = (over: Partial<CostItem> = {}) =>
  ({ id: 'c1', group_id: 'g1', name: 'Internet', amount: 8900, cadence: 'monthly', category: 'internet', assigned_to: null, end_date: null, discount_end_date: null, created_at: new Date().toISOString(), ...over }) as CostItem;

const row = (item: CostItem) => {
  const onPatch = vi.fn();
  const { result } = renderHook(() => useCostRow({ item, currentUserId: 'u1', memberProfiles: {}, onPatch }));
  return { result, onPatch };
};

beforeEach(() => {
  sync.mockClear();
  sheet.mockClear();
});

describe('useCostRow', () => {
  it('writes only the field that changed, so somebody else’s change to the line stays', () => {
    const { result, onPatch } = row(cost());
    act(() => result.current.patch({ amount: 9500 }));
    expect(onPatch).toHaveBeenCalledWith('c1', { amount: 9500 });
    expect(sync).not.toHaveBeenCalled();
  });

  it('puts the reminders right for a line with an end date', () => {
    const item = cost({ end_date: daysFromNow(90) });
    const { result } = row(item);
    act(() => result.current.patch({ assigned_to: 'u2' }));
    expect(sync).toHaveBeenCalledWith({ ...item, assigned_to: 'u2' }, {}, item);
  });

  it('drops the end dates of a line that becomes a one-off, and its reminders with them', () => {
    const item = cost({ end_date: daysFromNow(90) });
    const { result, onPatch } = row(item);
    act(() => result.current.setCadence('one_off'));
    expect(onPatch).toHaveBeenCalledWith('c1', { cadence: 'one_off', end_date: null, discount_end_date: null });
    expect(sync).toHaveBeenCalledTimes(1);
    act(() => result.current.setCadence('yearly'));
    expect(onPatch).toHaveBeenLastCalledWith('c1', { cadence: 'yearly' });
  });

  it('opens the comments of this line', () => {
    const { result } = row(cost());
    act(() => result.current.comments.open());
    expect(sheet).toHaveBeenCalledWith(expect.objectContaining({ kind: 'cost', entityId: 'c1', title: 'Internet' }));
  });
});

describe('costRowNote', () => {
  it('puts an end date within 30 days first, then the last payment, then the date', () => {
    const paidAt = new Date(Date.now() - 3 * 86_400_000).toISOString();
    expect(costRowNote(cost({ end_date: daysFromNow(10) }), paidAt)?.tone).toBe('warning');
    expect(costRowNote(cost({ end_date: daysFromNow(-2) }), paidAt)?.tone).toBe('danger');
    const paid = costRowNote(cost({ end_date: daysFromNow(60) }), paidAt);
    expect(paid?.tone).toBe('success');
    expect(paid?.text).toMatch(/^Paid /);
    expect(costRowNote(cost(), null)?.tone).not.toBe('success');
  });
});
