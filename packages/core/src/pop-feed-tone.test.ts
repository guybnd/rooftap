import { describe, expect, it } from 'vitest';
import { feedGroupTone, popPersonColour, memberColor, memberColors, blockBandCss } from './pop-theme';

describe('feedGroupTone', () => {
  it('colours overdue and today only', () => {
    expect(feedGroupTone('earlier', '2026-12-06')).toBe('late');
    expect(feedGroupTone('2026-12-06', '2026-12-06')).toBe('today');
    expect(feedGroupTone('2026-12-07', '2026-12-06')).toBeNull();
    expect(feedGroupTone('none', '2026-12-06')).toBeNull();
  });
});

describe('memberColor', () => {
  const ids = ['c', 'a', 'b'];
  it('matches the person avatar colour, day and night', () => {
    expect(memberColor('a', ids)).toBe(popPersonColour('a'));
    expect(memberColor('b', ids, true)).toBe(popPersonColour('b'));
  });
  it('gives no colour to nobody or a stranger', () => {
    expect(memberColor(null, ids)).toBeNull();
    expect(memberColor('z', ids)).toBeNull();
  });
});

describe('memberColors', () => {
  const ids = ['a', 'b', 'c'];
  it('gives one colour per person on a shared row, in added order', () => {
    expect(memberColors({ assignedTo: 'b', assignees: ['b', 'a'] }, ids)).toEqual([popPersonColour('b'), popPersonColour('a')]);
    expect(memberColors({ assignedTo: 'c', assignees: ['c', 'z'] }, ids, true)).toEqual([popPersonColour('c')]);
  });
  it('falls back to the one person, or none', () => {
    expect(memberColors({ assignedTo: 'a' }, ids)).toEqual([popPersonColour('a')]);
    expect(memberColors({ assignedTo: null, assignees: [] }, ids)).toEqual([]);
  });
});

describe('blockBandCss', () => {
  it('is a plain colour for one person and ink-lined blocks for several', () => {
    expect(blockBandCss([], '#000')).toBeNull();
    expect(blockBandCss(['#111'], '#000')).toBe('#111');
    expect(blockBandCss(['#111', '#222'], '#000')).toBe(
      'linear-gradient(to bottom, #111 0% calc(50% - 1px), #000 calc(50% - 1px) calc(50% + 1px), #222 calc(50% + 1px) 100%)',
    );
  });
});
