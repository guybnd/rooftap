// @vitest-environment jsdom
// A tile's number is the length of the list it opens (HOUP-1146).
import { renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';
import { QUICK_FILTER_KEYS, useQuickFilter } from './use-quick-filter';

const listing = (id: string, disposition: 'to_book' | 'skipped' | 'rebook' | null = null) => ({ id, disposition });

it('counts what each tile opens, for this person and the listings on the page', () => {
  const input = {
    listings: [listing('a', 'to_book'), listing('b'), listing('c', 'skipped')],
    // Two viewings of one listing, and one of a listing that is archived and not on the page.
    appointments: [
      { apartment_id: 'a', status: 'scheduled' as const },
      { apartment_id: 'a', status: 'scheduled' as const },
      { apartment_id: 'gone', status: 'scheduled' as const },
    ],
    scores: [
      { apartment_id: 'a', user_id: 'noa' },
      { apartment_id: 'b', user_id: 'ava' },
    ],
    me: 'ava',
  };
  const of = (filter: (typeof QUICK_FILTER_KEYS)[number]) => renderHook(() => useQuickFilter({ ...input, filter })).result.current;
  for (const key of QUICK_FILTER_KEYS) expect([key, of(key).counts[key]]).toEqual([key, of(key).listings.length]);
  expect(of('all').counts).toEqual({ all: 3, 'to-book': 1, 'has-appointment': 1, viewed: 0, rebook: 0, 'needs-score': 2, skipped: 1 });
});
