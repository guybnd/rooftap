// @vitest-environment jsdom
// useFuzzySearch builds its Fuse index only on the first non-empty query and keeps it while the data
// stays the same. An empty query still hands back the caller's array untouched.
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useFuzzySearch } from './use-fuzzy-search';

afterEach(() => vi.useRealTimers());

describe('useFuzzySearch', () => {
  const items = [
    { id: '1', title: 'Chicken soup' },
    { id: '2', title: 'Beef stew' },
    { id: '3', title: 'Chicken curry' },
  ];

  it('passes the array through with no query, and searches once the query settles', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ q, list }) => useFuzzySearch(list, q, ['title']), {
      initialProps: { q: '', list: items },
    });
    expect(result.current).toBe(items);

    rerender({ q: 'chicken', list: items });
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(result.current.map((i) => i.id).sort()).toEqual(['1', '3']);

    // New data gets a new index.
    const more = [...items, { id: '4', title: 'Chicken pie' }];
    rerender({ q: 'chicken', list: more });
    expect(result.current.map((i) => i.id).sort()).toEqual(['1', '3', '4']);

    rerender({ q: '', list: more });
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(result.current).toBe(more);
  });
});
