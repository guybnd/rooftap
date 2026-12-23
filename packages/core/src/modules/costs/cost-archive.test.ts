import { describe, expect, it } from 'vitest';
import { archivedCostRow, archivedCosts, archivePatch } from './cost-archive';
import type { CostItem } from '../../types';

const item = (o: Partial<CostItem>) => ({ id: 'a', name: 'Internet', amount: 7_900, cadence: 'monthly', archived: true, archived_on: '2026-12-23', deleted: false, ...o }) as CostItem;

describe('archiving a cost', () => {
  it('writes the day, and clears it when the cost comes back', () => {
    expect(archivePatch(true, '2026-12-23')).toEqual({ archived: true, archived_on: '2026-12-23' });
    expect(archivePatch(false, '2026-12-23')).toEqual({ archived: false, archived_on: null });
  });

  it('never sends the day to a server without the column', () => {
    expect(archivePatch(true, null)).toEqual({ archived: true });
  });

  it('lists what ended, the latest first, without shops and deleted lines', () => {
    const list = archivedCosts([
      item({ id: 'old', archived_on: '2026-10-01' }),
      item({ id: 'new' }),
      item({ id: 'live', archived: false, archived_on: null }),
      item({ id: 'gone', deleted: true }),
      item({ id: 'shop', bank_source: 'up', cadence: 'one_off' }),
      item({ id: 'undated', archived_on: undefined }),
    ]);
    expect(list.map((i) => i.id)).toEqual(['new', 'old', 'undated']);
  });

  it('shows the price it ended on', () => {
    expect(archivedCostRow(item({ price_changes: [{ from: '2026-11-01', amount: 8_900 }, { from: '2027-01-01', amount: 9_900 }] }))).toEqual({ meta: 'Ended 23 Dec', amount: '$89/mo' });
  });
});
