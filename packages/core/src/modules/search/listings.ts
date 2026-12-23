'use client';

// What the web and phone do to a home search listing: sort the list, delete
// one with its viewings, and change an address. One copy, so the two can't
// differ on what goes with a listing.

import { useMemo } from 'react';
import { readableRows } from '../../data/use-rows';
import { apartments$, appointments$ } from '../../data/stores';
import { createdAtSortValue } from '../../relative-time';
import type { Apartment, ApartmentWithScore, Appointment } from '../../types';
import type { ApartmentSort } from './homesearch-parts';

/** The listings in the picked order. Newest is by the day added, newest first. */
export function sortListings<T extends Pick<ApartmentWithScore, 'created_at' | 'preliminaryAvg' | 'score' | 'rent_per_week'>>(
  listings: readonly T[],
  sortBy: ApartmentSort,
): T[] {
  const order: Record<ApartmentSort, (a: T, b: T) => number> = {
    newest: (a, b) => createdAtSortValue(b.created_at) - createdAtSortValue(a.created_at),
    prelim: (a, b) => (b.preliminaryAvg ?? -1) - (a.preliminaryAvg ?? -1),
    score: (a, b) => (b.score?.percentage ?? -1) - (a.score?.percentage ?? -1),
    'rent-asc': (a, b) => (a.rent_per_week ?? Infinity) - (b.rent_per_week ?? Infinity),
    'rent-desc': (a, b) => (b.rent_per_week ?? 0) - (a.rent_per_week ?? 0),
  };
  return [...listings].sort(order[sortBy]);
}

type Deletable = Record<string, { assign: (patch: { deleted: boolean }) => void }>;

/** Deletes a listing with its viewings: one left behind counted on Home and in Appointments with nothing to open. */
export function deleteListing(groupId: string | null | undefined, apartmentId: string): void {
  const viewings$ = appointments$(groupId);
  for (const viewing of readableRows(viewings$.peek())) {
    if (viewing.apartment_id === apartmentId) (viewings$ as unknown as Deletable)[viewing.id].assign({ deleted: true });
  }
  const listings$ = apartments$(groupId);
  if (listings$.peek()?.[apartmentId]) (listings$ as unknown as Deletable)[apartmentId].assign({ deleted: true });
}

/** The viewings whose listing is still there. Older apps deleted a listing and left its viewings. */
export function viewingsWithListing(viewings: Appointment[], listings: readonly Pick<Apartment, 'id'>[]): Appointment[] {
  const ids = new Set(listings.map((l) => l.id));
  const kept = viewings.filter((v) => ids.has(v.apartment_id));
  return kept.length === viewings.length ? viewings : kept;
}

/** Every screen reads its viewings through this (viewings-reads.test.ts): `useViewings(useRows(appts$), apartments)`. */
export function useViewings(viewings: Appointment[], listings: readonly Pick<Apartment, 'id'>[]): Appointment[] {
  return useMemo(() => viewingsWithListing(viewings, listings), [viewings, listings]);
}

type Point = { lat: number; lng: number };
type Distances = Pick<Apartment, 'nearest_supermarket_m' | 'nearest_transport_m'>;

/**
 * Saves one field of a listing. A new address or suburb drops the old map pin
 * and distances at once, then fills them in when the new place is found, so a
 * listing never shows another address's pin. Resolves once the lookup is done;
 * the distances follow on their own.
 */
export async function saveListingField<K extends keyof Apartment>(input: {
  id: string;
  field: K;
  value: Apartment[K];
  /** The listing as it is now: read again after the lookup. */
  read: () => Apartment | undefined;
  patch: (id: string, patch: Partial<Apartment>) => void;
  geocode: (address: string, suburb: string | null) => Promise<Point | null>;
  nearby: (lat: number, lng: number) => Promise<Distances>;
}): Promise<void> {
  const { id, field, value, read, patch, geocode, nearby } = input;
  const change = { [field]: value } as Partial<Apartment>;
  if ((field !== 'address' && field !== 'suburb') || read()?.[field] === value) {
    patch(id, change);
    return;
  }
  patch(id, { ...change, lat: null, lng: null, nearest_supermarket_m: null, nearest_transport_m: null });
  const place = read();
  if (!place) return;
  /** Changed again while a lookup ran: the later change has its own. */
  const moved = () => read()?.address !== place.address || read()?.suburb !== place.suburb;
  const point = await geocode(place.address, place.suburb).catch(() => {
    // No lookup, no pin: the listing is saved without one, as for an address nobody finds.
    return null;
  });
  if (!point || moved()) return;
  patch(id, { lat: point.lat, lng: point.lng });
  void nearby(point.lat, point.lng)
    .then((distances) => {
      if (moved() || (distances.nearest_supermarket_m == null && distances.nearest_transport_m == null)) return;
      patch(id, distances);
    })
    .catch(() => {
      // Only the distances are missing then, and the listing shows none.
    });
}

export interface DayViewing<A> {
  appointment: Appointment;
  apartment: A;
  /** Its number on the day's route; null for one that isn't booked. */
  stop: number | null;
  /** The way to the next stop: a leg of the route over `routePoints`, 'no-place' when either has no map pin, null after the last. */
  leg: number | 'no-place' | null;
}

/** A day's viewings in order, each with the leg to the next. A listing that isn't on the map keeps its card and only misses its legs. */
export function dayViewings<A extends Pick<Apartment, 'id' | 'lat' | 'lng'>>(
  appointments: readonly Appointment[],
  apartments: readonly A[],
): { viewings: DayViewing<A>[]; stops: DayViewing<A>[]; routePoints: Point[] } {
  const viewings: DayViewing<A>[] = [];
  for (const appointment of appointments) {
    const apartment = apartments.find((a) => a.id === appointment.apartment_id);
    if (apartment) viewings.push({ appointment, apartment, stop: null, leg: null });
  }
  const stops = viewings.filter((v) => v.appointment.status === 'scheduled');
  const routePoints: Point[] = [];
  stops.forEach((v, i) => {
    v.stop = i;
    const { lat, lng } = v.apartment;
    const next = stops[i + 1]?.apartment;
    const placed = lat != null && lng != null;
    if (next) v.leg = placed && next.lat != null && next.lng != null ? routePoints.length : 'no-place';
    if (placed) routePoints.push({ lat, lng });
  });
  return { viewings, stops, routePoints };
}
