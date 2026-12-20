import { describe, expect, it } from 'vitest';
import { DRAW_STEPS, nextDrawCount, takeRows } from './draw-steps';

describe('takeRows', () => {
  const groups = [
    { key: 'today', items: ['a', 'b', 'c'] },
    { key: 'tomorrow', items: [] as string[] },
    { key: 'fri', items: ['d', 'e'] },
  ];
  it('keeps rows in order up to the limit and drops the groups past it', () => {
    expect(takeRows(groups, (g) => g.items, 2).map((g) => [g.group.key, g.items])).toEqual([['today', ['a', 'b']]]);
    expect(takeRows(groups, (g) => g.items, 4).map((g) => [g.group.key, g.items])).toEqual([
      ['today', ['a', 'b', 'c']],
      ['tomorrow', []],
    ]);
    expect(takeRows(groups, (g) => g.items, 99).map((g) => g.items.length)).toEqual([3, 0, 2]);
  });
});

describe('nextDrawCount', () => {
  it('starts with the first step and grows by a step up to the total', () => {
    expect(nextDrawCount(0, 30)).toBe(DRAW_STEPS.first);
    expect(nextDrawCount(DRAW_STEPS.first, 30)).toBe(DRAW_STEPS.first + DRAW_STEPS.step);
    expect(nextDrawCount(28, 30)).toBe(30);
    expect(nextDrawCount(0, 3)).toBe(3);
  });
});
