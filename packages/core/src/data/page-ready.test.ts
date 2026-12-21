import { describe, expect, it } from 'vitest';
import { pageReady } from './page-ready';

describe('pageReady', () => {
  it('is ready once the stores loaded, rows or not', () => {
    expect(pageReady(true, [])).toBe(true);
    expect(pageReady(true, null)).toBe(true);
  });

  it('waits while nothing loaded and there is nothing to draw', () => {
    expect(pageReady(false, [])).toBe(false);
    expect(pageReady(false, null, undefined, [])).toBe(false);
    expect(pageReady(false)).toBe(false);
  });

  it('draws saved rows or a saved record before the server answers', () => {
    expect(pageReady(false, [{ id: 'a' }])).toBe(true);
    expect(pageReady(false, { id: 'recipe' })).toBe(true);
    expect(pageReady(false, [], [], [{ id: 'event' }])).toBe(true);
  });
});
