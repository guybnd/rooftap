import { describe, expect, it } from 'vitest';
import { MEMBER_COLORS, feedGroupTone, memberColor } from './pop-theme';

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
