import { describe, expect, it } from 'vitest';
import { capGroups, capHomeFeed, capRows, HOME_FEED_ROWS, rowsThrough, showMoreLabel } from './capped-list';

type G = { key: string; items: string[] };
const g = (key: string, n: number): G => ({ key, items: Array.from({ length: n }, (_, i) => `${key}${i}`) });
const items = (x: G) => x.items;

describe('capRows', () => {
  const rows = Array.from({ length: 14 }, (_, i) => i);

  it('shows the first rows and counts the rest, or all once opened', () => {
    expect(capRows(rows, 10, false)).toEqual({ shown: rows.slice(0, 10), hidden: 4 });
    expect(capRows(rows, 10, true)).toEqual({ shown: rows, hidden: 0 });
    expect(capRows(rows.slice(0, 10), 10, false)).toEqual({ shown: rows.slice(0, 10), hidden: 0 });
  });

  it('shows a kept row wherever it falls, and counts only the rest as hidden', () => {
    expect(capRows(rows, 10, false, (row) => row === rows[12])).toEqual({ shown: [...rows.slice(0, 10), rows[12]], hidden: 3 });
    expect(capRows(rows, 10, false, (row) => row === rows[2])).toEqual({ shown: rows.slice(0, 10), hidden: 4 });
  });
});

describe('capGroups', () => {
  it('cuts day groups to the cap in all, in order, and counts the rows behind it', () => {
    const groups = [g('today', 6), g('tomorrow', 3), g('mon', 5)];
    const { groups: shown, hidden } = capGroups(groups, items, HOME_FEED_ROWS, false);
    expect(shown.map((s) => [s.group.key, s.items.length])).toEqual([['today', 6], ['tomorrow', 3], ['mon', 1]]);
    expect(hidden).toBe(4);
    expect(capGroups(groups, items, HOME_FEED_ROWS, true).hidden).toBe(0);
  });

  it('keeps the rows it must, however far down', () => {
    const groups = [g('today', 12), g('tomorrow', 2), g('mon', 3)];
    const through = rowsThrough(groups, items, (x) => x.key === 'tomorrow');
    expect(through).toBe(14);
    const { groups: shown, hidden } = capGroups(groups, items, 10, false, { atLeast: through });
    expect(shown.map((s) => s.group.key)).toEqual(['today', 'tomorrow']);
    expect(hidden).toBe(3);
  });

  it('never cuts through a group it must keep whole', () => {
    const groups = [g('today', 8), g('tomorrow', 5), g('mon', 3)];
    const { groups: shown, hidden } = capGroups(groups, items, 10, false, { whole: (x) => x.key === 'tomorrow' });
    expect(shown.map((s) => [s.group.key, s.items.length])).toEqual([['today', 8], ['tomorrow', 5]]);
    expect(hidden).toBe(3);
  });

  it('counts an empty day header as a row for the cut, not for the hidden count', () => {
    const groups = [g('today', 9), g('tomorrow', 0), g('mon', 4)];
    const { groups: shown, hidden } = capGroups(groups, items, 10, false);
    expect(shown.map((s) => s.group.key)).toEqual(['today', 'tomorrow']);
    expect(hidden).toBe(4);
  });
});

describe('showMoreLabel', () => {
  it('says how many wait behind the cut', () => {
    expect(showMoreLabel(1, 'item', 'items')).toBe('Show 1 more item');
    expect(showMoreLabel(12, 'item', 'items')).toBe('Show 12 more items');
  });
});

describe('capHomeFeed', () => {
  const opts = { today: 'today', tomorrow: 'tom', open: false };
  const keys = (r: { groups: G[] }) => r.groups.map((x) => [x.key, x.items.length]);

  it('cuts between later days, never inside one', () => {
    const r = capHomeFeed([g('today', 4), g('tom', 3), g('mon', 6), g('tue', 2)], opts);
    expect(keys(r)).toEqual([['today', 4], ['tom', 3]]);
    expect(r.hidden).toBe(8);
    // The only later day the cap reaches shows whole rather than not at all.
    const one = capHomeFeed([g('today', 4), g('mon', 9), g('tue', 2)], opts);
    expect(keys(one)).toEqual([['today', 4], ['mon', 9]]);
    expect(one.hidden).toBe(2);
  });

  it('always shows overdue and today, however many', () => {
    const r = capHomeFeed([g('earlier', 12), g('today', 3), g('tom', 2)], opts);
    expect(keys(r)).toEqual([['earlier', 12], ['today', 3]]);
    expect(r.hidden).toBe(2);
    expect(keys(capHomeFeed([g('today', 14), g('tom', 1)], opts))).toEqual([['today', 14]]);
  });

  it('draws through a group holding a row that must show (carried, or just added)', () => {
    const groups = [g('today', 11), g('tom', 1), g('fri', 2)];
    const r = capHomeFeed(groups, { ...opts, keepThrough: (x) => x.key === 'tom' });
    expect(keys(r)).toEqual([['today', 11], ['tom', 1]]);
    expect(r.hidden).toBe(2);
    const added = capHomeFeed(groups, { ...opts, keepThrough: (x) => x.items.includes('fri1') });
    expect(keys(added)).toEqual([['today', 11], ['tom', 1], ['fri', 2]]);
  });

  it('shows everything once opened', () => {
    expect(capHomeFeed([g('today', 4), g('mon', 20)], { ...opts, open: true }).hidden).toBe(0);
  });
});

describe('a cut that would only drop empty groups', () => {
  it('shows them all', () => {
    const r = capGroups([g('today', 10), g('mon', 0)], items, 10, false);
    expect(r.groups.map((x) => x.group.key)).toEqual(['today', 'mon']);
    expect(r.hidden).toBe(0);
  });
});
