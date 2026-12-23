// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';
import type { Agent, ApartmentWithScore } from '../../types';
import { useSortedListings } from './use-sorted-listings';

const listing = (id: string, rent: number) => ({ id, rent_per_week: rent, created_at: '2026-12-01T00:00:00Z' }) as ApartmentWithScore;
const listings = [listing('a', 700), listing('b', 500), listing('c', 600)];
const agentsOf = new Map([['a', [{ id: 'kim' } as Agent]], ['c', [{ id: 'kim' } as Agent, { id: 'lee' } as Agent]]]);

it('draws the picked agents only, in the picked order', () => {
  const ids = (filter?: string[]) => renderHook(() => useSortedListings(listings, 'rent-asc', filter, agentsOf)).result.current.map((l) => l.id);
  expect(ids()).toEqual(['b', 'c', 'a']);
  expect(ids([])).toEqual(['b', 'c', 'a']);
  expect(ids(['kim'])).toEqual(['c', 'a']);
  expect(ids(['lee'])).toEqual(['c']);
  // The caller's list keeps its own order.
  expect(listings.map((l) => l.id)).toEqual(['a', 'b', 'c']);
});
