'use client';

// Home search's quick-filter tiles and the list they open, for web and phone.
// One rule per tile gives both its number and its list, so the two can't
// disagree. Web components/dashboard-stats.tsx and phone
// features/homesearch/dashboard-stats.tsx draw the tiles.
import { useMemo } from 'react';
import type { Apartment, ApartmentPreliminaryScore, Appointment } from '../../types';
import type { ApartmentQuickFilter } from './homesearch-parts';

type Listing = Pick<Apartment, 'id' | 'disposition'>;

export const QUICK_FILTER_KEYS: readonly ApartmentQuickFilter[] = ['all', 'to-book', 'has-appointment', 'viewed', 'rebook', 'needs-score', 'skipped'];

/** Whether a listing belongs under a tile. "To score" is what this person has not scored yet. */
export function quickFilterRule(input: {
  appointments: readonly Pick<Appointment, 'apartment_id' | 'status'>[];
  scores: readonly Pick<ApartmentPreliminaryScore, 'apartment_id' | 'user_id'>[];
  me: string | null | undefined;
}): (listing: Listing, filter: ApartmentQuickFilter) => boolean {
  const withStatus = (status: Appointment['status']) => new Set(input.appointments.filter((a) => a.status === status).map((a) => a.apartment_id));
  const booked = withStatus('scheduled');
  const viewed = withStatus('viewed');
  const scored = new Set(input.scores.filter((s) => s.user_id === input.me).map((s) => s.apartment_id));
  return (l, filter) => {
    switch (filter) {
      case 'all':
        return true;
      case 'to-book':
        return l.disposition === 'to_book';
      case 'rebook':
        return l.disposition === 'rebook';
      case 'skipped':
        return l.disposition === 'skipped';
      case 'has-appointment':
        return booked.has(l.id);
      case 'viewed':
        return viewed.has(l.id);
      case 'needs-score':
        return !scored.has(l.id);
    }
  };
}

/** The listings under the picked tile and every tile's number, from the listings on the page now (search and Archived included). */
export function useQuickFilter<T extends Listing>(input: {
  listings: readonly T[];
  filter: ApartmentQuickFilter;
  appointments: Parameters<typeof quickFilterRule>[0]['appointments'];
  scores: Parameters<typeof quickFilterRule>[0]['scores'];
  me: string | null | undefined;
}): { listings: T[]; counts: Record<ApartmentQuickFilter, number> } {
  const { listings, filter, appointments, scores, me } = input;
  const rule = useMemo(() => quickFilterRule({ appointments, scores, me }), [appointments, scores, me]);
  const shown = useMemo(() => listings.filter((l) => rule(l, filter)), [listings, rule, filter]);
  const counts = useMemo(
    () => Object.fromEntries(QUICK_FILTER_KEYS.map((k) => [k, listings.filter((l) => rule(l, k)).length])) as Record<ApartmentQuickFilter, number>,
    [listings, rule],
  );
  return { listings: shown, counts };
}
