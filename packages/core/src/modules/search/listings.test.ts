// What the web and phone do to a listing: sort it, delete it with its
// viewings, move it to another address, and put it on the day's route.
import { observable, type Observable } from '@legendapp/state';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Apartment, ApartmentWithScore, Appointment } from '../../types';

const stores = vi.hoisted(() => ({}) as Record<'listings' | 'viewings', Observable<Record<string, { id: string; deleted: boolean; apartment_id?: string }>>>);
vi.mock('../../data/stores', () => ({ apartments$: () => stores.listings, appointments$: () => stores.viewings }));

// eslint-disable-next-line import/first
import { APARTMENT_SORT_OPTIONS } from './homesearch-parts';
// eslint-disable-next-line import/first
import { dayViewings, deleteListing, saveListingField, sortListings, viewingsWithListing } from './listings';

const listing = (id: string, patch: Partial<ApartmentWithScore> = {}) => ({ id, address: id, suburb: null, deleted: false, ...patch }) as ApartmentWithScore;
const viewing = (id: string, apartment_id: string, status: Appointment['status'] = 'scheduled') => ({ id, apartment_id, status, deleted: false }) as Appointment;
const ids = (rows: readonly { id: string }[]) => rows.map((r) => r.id);

describe('sortListings', () => {
  const rose = listing('rose', { created_at: '2026-11-20T00:00:00Z', rent_per_week: 700, score: { total: 1, percentage: 40, dealbreakers: [] } });
  const sydney = listing('sydney', { created_at: '2026-12-23T00:00:00Z', rent_per_week: 500, score: null });
  const smith = listing('smith', { created_at: '2026-12-01T00:00:00Z', rent_per_week: 600, score: { total: 1, percentage: 90, dealbreakers: [] }, preliminaryAvg: 4 });
  const orders = { newest: ['sydney', 'smith', 'rose'], prelim: ['smith', 'rose', 'sydney'], score: ['smith', 'rose', 'sydney'], 'rent-asc': ['sydney', 'smith', 'rose'], 'rent-desc': ['rose', 'smith', 'sydney'] };

  it.each(APARTMENT_SORT_OPTIONS.map((o) => o.value))('orders by %s', (sort) => {
    expect(ids(sortListings([rose, sydney, smith], sort))).toEqual(orders[sort]);
  });
});

describe('deleting a listing', () => {
  beforeEach(() => {
    stores.listings = observable({ rose: listing('rose'), smith: listing('smith') }) as never;
    stores.viewings = observable({ sat: viewing('sat', 'rose'), sun: viewing('sun', 'smith') }) as never;
  });

  it('takes its viewings with it and leaves the others', () => {
    deleteListing('g', 'rose');
    const gone = (rows: Record<string, { deleted: boolean }>) => Object.keys(rows).filter((id) => rows[id].deleted);
    expect(gone(stores.listings.peek())).toEqual(['rose']);
    expect(gone(stores.viewings.peek())).toEqual(['sat']);
  });

  it('a viewing an older app left behind is not read', () => {
    expect(ids(viewingsWithListing([viewing('sat', 'gone'), viewing('sun', 'smith')], [listing('smith')]))).toEqual(['sun']);
  });
});

describe('a new address', () => {
  const start = { address: '12 Separation St', suburb: 'Northcote', lat: -37.77, lng: 144.99, nearest_transport_m: 450, nearest_supermarket_m: 300 };
  const empty = { lat: null, lng: null, nearest_transport_m: null, nearest_supermarket_m: null };
  let row: Apartment;
  const save = (field: 'address' | 'suburb' | 'notes', value: string, geocode: Parameters<typeof saveListingField>[0]['geocode']) =>
    saveListingField({
      id: 'a',
      field: field as 'address',
      value,
      read: () => row,
      patch: (_id, patch) => void (row = { ...row, ...patch }),
      geocode,
      nearby: async () => ({ nearest_supermarket_m: 80, nearest_transport_m: 90 }),
    });
  beforeEach(() => void (row = listing('a', start)));

  it('drops the old pin and distances when the new one is not found', async () => {
    await save('address', '1 George St', async () => null);
    expect(row).toMatchObject({ address: '1 George St', ...empty });
    row = listing('a', start);
    await save('address', '1 George St', () => Promise.reject(new Error('offline')));
    expect(row).toMatchObject({ address: '1 George St', ...empty });
  });

  it('fills them in when it is found', async () => {
    await save('address', '1 George St', async () => ({ lat: 1, lng: 2 }));
    await vi.waitFor(() => expect(row).toMatchObject({ address: '1 George St', lat: 1, lng: 2, nearest_supermarket_m: 80, nearest_transport_m: 90 }));
  });

  it('a slow lookup of an earlier address does not win', async () => {
    let answer = (_: { lat: number; lng: number }) => {};
    const first = save('address', '1 George St', () => new Promise((resolve) => (answer = resolve)));
    await save('address', '2 High St', async () => ({ lat: 5, lng: 6 }));
    answer({ lat: 1, lng: 2 });
    await first;
    expect(row).toMatchObject({ address: '2 High St', lat: 5, lng: 6 });
  });

  it('keeps the pin when the address is saved unchanged, or another field is', async () => {
    const lookup = vi.fn(async () => null);
    await save('address', start.address, lookup);
    await save('notes', 'Sunny', lookup);
    expect(row).toMatchObject({ ...start, notes: 'Sunny' });
    expect(lookup).not.toHaveBeenCalled();
  });
});

describe('dayViewings', () => {
  const at = (id: string, lat: number | null) => listing(id, { lat, lng: lat });

  it('keeps the card of a listing with no map pin, and only its legs go', () => {
    const day = dayViewings([viewing('1', 'a'), viewing('2', 'b'), viewing('3', 'c'), viewing('4', 'd')], [at('a', 1), at('b', null), at('c', 3), at('d', 4)]);
    expect(day.viewings.map((v) => [v.apartment.id, v.stop, v.leg])).toEqual([['a', 0, 'no-place'], ['b', 1, 'no-place'], ['c', 2, 1], ['d', 3, null]]);
    expect(day.routePoints).toEqual([{ lat: 1, lng: 1 }, { lat: 3, lng: 3 }, { lat: 4, lng: 4 }]);
  });

  it('shows a cancelled viewing, off the route', () => {
    const day = dayViewings([viewing('1', 'a'), viewing('2', 'b', 'cancelled'), viewing('3', 'c')], [at('a', 1), at('b', 2), at('c', 3)]);
    expect(day.viewings.map((v) => [v.apartment.id, v.stop, v.leg])).toEqual([['a', 0, 0], ['b', null, null], ['c', 1, null]]);
    expect(day.routePoints).toHaveLength(2);
  });
});
