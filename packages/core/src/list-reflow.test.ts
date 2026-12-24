import { describe, expect, it } from 'vitest';
import { isLeaving, rowsWithLeaving } from './list-reflow';

const rows = (...ids: string[]) => ids.map((id) => ({ id }));
const tall = () => 60;
const say = (list: { id: string }[]) => list.map((row) => (isLeaving(row) ? `(${row.id})` : row.id)).join(' ');

describe('rowsWithLeaving', () => {
  it('keeps a row that left where it was', () => {
    expect(say(rowsWithLeaving(rows('label', 'a', 'b', 'c'), rows('label', 'b', 'c'), tall))).toBe('label (a) b c');
    expect(say(rowsWithLeaving(rows('a', 'b', 'c', 'd'), rows('a', 'd'), tall))).toBe('a (b) (c) d');
    expect(say(rowsWithLeaving(rows('a', 'b'), rows('b'), tall))).toBe('(a) b');
    expect(say(rowsWithLeaving(rows('a', 'b'), rows('a'), tall))).toBe('a (b)');
  });

  it('keeps one that was leaving already, and its height', () => {
    const first = rowsWithLeaving(rows('a', 'b', 'c'), rows('a', 'c'), tall);
    const second = rowsWithLeaving(first, rows('a'), () => 80);
    expect(second.map((row) => (isLeaving(row) ? row.leaving.height : null))).toEqual([null, 60, 80]);
  });

  it('lets go of one that comes back, and of one with no height', () => {
    const left = rowsWithLeaving(rows('a', 'b'), rows('a'), tall);
    expect(say(rowsWithLeaving(left, rows('a', 'b'), tall))).toBe('a b');
    expect(say(rowsWithLeaving(rows('label', 'a'), rows('a'), () => null))).toBe('a');
  });
});

describe('the foot of a card drawn row by row', () => {
  const card = (...rows: [string, string][]) => rows.map(([id, pos]) => ({ id, pos }));
  const places = (rows: { id: string; pos: string }[]) => rows.map((row) => `${row.id} ${row.pos}`);
  const three = card(['a', 'first'], ['b', 'middle'], ['c', 'last']);

  it('stays on the last row until that is gone', () => {
    expect(places(rowsWithLeaving(three, card(['a', 'first'], ['b', 'last']), () => 72))).toEqual(['a first', 'b middle', 'c last']);
    expect(places(rowsWithLeaving(three, card(['a', 'only']), () => 72))).toEqual(['a first', 'b middle', 'c last']);
  });

  it('goes to no row of another card', () => {
    const two = card(['a', 'only'], ['b', 'first'], ['c', 'last']);
    expect(places(rowsWithLeaving(two, card(['a', 'only'], ['c', 'only']), () => 72))).toEqual(['a only', 'b first', 'c only']);
  });
});
