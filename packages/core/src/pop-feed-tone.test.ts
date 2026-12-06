import { describe, expect, it } from 'vitest';
import { MEMBER_COLORS, feedGroupTone, memberColor, memberColors, stripedBandCss } from './pop-theme';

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
  it('hands out colours in sorted household order, the same on every device', () => {
    expect(memberColor('a', ids)).toBe(MEMBER_COLORS[0].day);
    expect(memberColor('c', ['b', 'c', 'a'])).toBe(MEMBER_COLORS[2].day);
    expect(memberColor('b', ids, true)).toBe(MEMBER_COLORS[1].night);
  });
  it('gives no colour to nobody or a stranger', () => {
    expect(memberColor(null, ids)).toBeNull();
    expect(memberColor('z', ids)).toBeNull();
  });
});

describe('memberColors', () => {
  const ids = ['a', 'b', 'c'];
  it('gives one colour per person on a shared row, in added order', () => {
    expect(memberColors({ assignedTo: 'b', assignees: ['b', 'a'] }, ids)).toEqual([MEMBER_COLORS[1].day, MEMBER_COLORS[0].day]);
    expect(memberColors({ assignedTo: 'c', assignees: ['c', 'z'] }, ids, true)).toEqual([MEMBER_COLORS[2].night]);
  });
  it('falls back to the one person, or none', () => {
    expect(memberColors({ assignedTo: 'a' }, ids)).toEqual([MEMBER_COLORS[0].day]);
    expect(memberColors({ assignedTo: null, assignees: [] }, ids)).toEqual([]);
  });
});

describe('stripedBandCss', () => {
  it('is a plain colour for one person and stripes for several', () => {
    expect(stripedBandCss([])).toBeNull();
    expect(stripedBandCss(['#111'])).toBe('#111');
    expect(stripedBandCss(['#111', '#222'], 6)).toBe('repeating-linear-gradient(to bottom, #111 0px 6px, #222 6px 12px)');
  });
});
