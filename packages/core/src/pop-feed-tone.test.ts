import { describe, expect, it } from 'vitest';
import { PERSON_COLOURS } from './pop-palette';
import { feedGroupTone, popPersonColour, setHouseholdMembers, memberColor, memberColors, blockBandCss } from './pop-theme';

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
    expect(memberColor('b', ids)).toBe(popPersonColour('b'));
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
    expect(memberColors({ assignedTo: 'c', assignees: ['c', 'z'] }, ids)).toEqual([popPersonColour('c')]);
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

describe('popPersonColour', () => {
  it('hands out mint, purple, pink, yellow, cyan in joining order', () => {
    setHouseholdMembers([
      { user_id: 'tegan', joined_at: '2026-02-01' },
      { user_id: 'guy', joined_at: '2026-01-01' },
      { user_id: 'ana', joined_at: '2026-03-01' },
    ]);
    expect(popPersonColour('guy')).toBe(PERSON_COLOURS[0]);
    expect(popPersonColour('tegan')).toBe(PERSON_COLOURS[1]);
    expect(popPersonColour('ana')).toBe(PERSON_COLOURS[2]);
    expect(PERSON_COLOURS).toContain(popPersonColour('former-member'));
    setHouseholdMembers([]);
  });
});
