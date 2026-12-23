import { describe, expect, it } from 'vitest';
import type { GroupStore } from './create-group-store';
import { liveRow, mergeEdit } from './edited-row';

type Row = { id: string; group_id: string; deleted: boolean; name?: string; start?: string | null; end?: string | null; on?: boolean };
const row: Row = { id: 'a', group_id: 'g1', deleted: false, name: 'Rent', start: '09:00', end: '10:00' };
const store = (rows: Record<string, Row>) => ((gid: string) => ({ peek: () => (gid === 'g1' ? rows : {}) })) as unknown as GroupStore<Row>;

describe('liveRow', () => {
  it('is the store row, or the one given when the store has none or it was deleted', () => {
    expect(liveRow(store({ a: { ...row, name: 'Rent 2' } }), row).name).toBe('Rent 2');
    expect(liveRow(store({}), row)).toBe(row);
    expect(liveRow(store({ a: { ...row, deleted: true } }), row)).toBe(row);
  });
});

describe('mergeEdit', () => {
  it('writes only the fields the form changed', () => {
    expect(mergeEdit({ ...row, name: 'Theirs' }, row, { ...row, end: '11:00' })).toEqual({ ...row, name: 'Theirs', end: '11:00' });
  });

  it('an empty field is not a change, and false and 0 are values', () => {
    expect(mergeEdit({ ...row, start: 'theirs' }, { ...row, start: null }, { ...row, start: '' }).start).toBe('theirs');
    expect(mergeEdit({ ...row }, row, { ...row, on: false }).on).toBe(false);
  });

  it('saves a whole set when one of it changed', () => {
    const theirs = { ...row, start: '12:00', end: '13:00' };
    expect(mergeEdit(theirs, row, { ...row, end: '11:00' }, [['start', 'end']])).toMatchObject({ start: '09:00', end: '11:00' });
    expect(mergeEdit(theirs, row, { ...row, name: 'x' }, [['start', 'end']])).toMatchObject({ start: '12:00', end: '13:00' });
  });
});
