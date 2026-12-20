import { describe, expect, it } from 'vitest';
import { WARM_TABS, warmTabOrder } from './warm-tabs';

const s = (id: string) => ({ id, basePath: `/${id}` });

describe('warmTabOrder', () => {
  it('opens the bar first, then the recent ones', () => {
    expect(warmTabOrder([s('home'), s('tasks'), s('groceries')], [s('costs'), s('recipes')], 'home', new Set(), 4)).toEqual([
      '/tasks',
      '/groceries',
      '/costs',
      '/recipes',
    ]);
  });

  it('skips the page you are on, pages already open and repeats', () => {
    expect(warmTabOrder([s('home'), s('tasks'), s('costs')], [s('costs'), s('bins')], 'home', new Set(['/tasks']))).toEqual(['/costs', '/bins']);
  });

  it('opens three pages at most by default: each one stays live and holds the JS thread as it opens', () => {
    expect(WARM_TABS.max).toBe(3);
    expect(warmTabOrder([s('home'), s('tasks'), s('groceries')], [s('costs'), s('recipes')], 'home', new Set())).toEqual(['/tasks', '/groceries', '/costs']);
  });

  it('stops at max', () => {
    expect(warmTabOrder([s('a'), s('b'), s('c')], [s('d')], 'x', new Set(), 2)).toEqual(['/a', '/b']);
  });
});
