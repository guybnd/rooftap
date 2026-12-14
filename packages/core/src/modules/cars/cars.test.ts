import { describe, expect, it } from 'vitest';
import { carCareDue, carCostsValue, carDaysLabel, carFacts, carFile, carHero, carName, carPlate, carRowMenu, carServiceJob, carsLede, sortCars, type Car } from './cars';
import type { LinkedCost } from '../../asset-links/asset-links';
import { carsSearchHits } from './slots';

const car = (over: Partial<Car> = {}): Car => ({
  id: 'c1',
  group_id: 'g',
  name: 'Mazda CX-5',
  plate: 'ABC 123',
  sort_order: 0,
  created_by: null,
  created_at: '',
  updated_at: '',
  deleted: false,
  ...over,
});

const file = (title: string, expiry_date: string | null, id = title) => ({ id, title, expiry_date });
const job = (title: string, next_due: string | null, over: Record<string, unknown> = {}) => ({ title, next_due, every_n: 10, every_unit: 'month' as const, season_month: null, ...over });

describe('car page (pick assets B, the car mock)', () => {
  it('leads with the rego, as the mock: "Rego in 23 days"', () => {
    const rego = carFile([file('Rego 2027', '2027-01-03'), file('Manual', null)], 'rego');
    expect(rego).toEqual({ id: 'Rego 2027', title: 'Rego 2027', expiry: '2027-01-03' });
    expect(carHero({ car: car(), rego, warranty: null, careJobs: [], today: '2026-12-11' })).toEqual({
      value: 'Rego in 23 days',
      line: 'Mazda CX-5 · ABC 123 · renews Jan 3',
    });
  });

  it('falls back to the warranty, then the next care job, then nothing', () => {
    expect(carHero({ car: car({ plate: null }), rego: null, warranty: { expiry: '2027-03-01' }, careJobs: [], today: '2027-02-27' }).value).toBe('Warranty ends in 2 days');
    expect(carHero({ car: car(), rego: null, warranty: { expiry: '2025-03-01' }, careJobs: [job('Check the oil', '2026-12-15')], today: '2026-12-11' })).toEqual({
      value: 'Check the oil in 4 days',
      line: 'Mazda CX-5 · ABC 123 · due Dec 15',
    });
    expect(carHero({ car: car(), rego: null, warranty: null, careJobs: [], today: '2026-12-11' })).toEqual({ value: null, line: 'Mazda CX-5 · ABC 123' });
  });

  it('says when rego ran out', () => {
    expect(carHero({ car: car(), rego: { expiry: '2026-12-01' }, warranty: null, careJobs: [], today: '2026-12-11' }).value).toBe('Rego ran out');
  });

  it('reads Rego, Warranty and Service from linked files and care jobs, in the mock order', () => {
    const service = carServiceJob([job('Check the oil', null), job('Service', '2027-04-01', { every_n: 6 })]);
    expect(service?.title).toBe('Service');
    expect(carFacts({ rego: { expiry: '2027-01-03' }, warranty: { expiry: '2025-03-10' }, service, today: '2026-12-11' })).toEqual([
      { id: 'rego', label: 'Rego', value: 'Jan 3' },
      { id: 'warranty', label: 'Warranty', value: 'Ended Mar 2025' },
      { id: 'service', label: 'Service', value: 'Every 6 months' },
    ]);
    expect(carFacts({ rego: null, warranty: null, service: null, today: '2026-12-11' }).map((f) => f.value)).toEqual([null, null, null]);
  });

  it('only counts files with an end date and a matching name', () => {
    expect(carFile([file('Registration', '2027-01-03'), file('Registration 2025', '2025-01-03')], 'rego')?.expiry).toBe('2027-01-03');
    expect(carFile([file('Warranty card', null)], 'warranty')).toBeNull();
    expect(carFile([file('Insurance', '2027-01-03')], 'rego')).toBeNull();
    // Whole words only, and a warranty's registration card is the warranty's.
    expect(carFile([file('Oregon trip', '2027-01-03')], 'rego')).toBeNull();
    expect(carFile([file('car_rego_2027', '2027-01-03')], 'rego')?.expiry).toBe('2027-01-03');
    expect(carFile([file('warranty_card', '2027-01-03')], 'warranty')?.expiry).toBe('2027-01-03');
    expect(carFile([file('Warranty registration card', '2027-01-03')], 'rego')).toBeNull();
    expect(carFile([file('Warranty registration card', '2027-01-03')], 'warranty')?.expiry).toBe('2027-01-03');
  });

  it('words a care job as the mock: "4 days"', () => {
    expect(carCareDue({ next_due: '2026-12-15', season_month: null }, '2026-12-11')).toBe('4 days');
    expect(carCareDue({ next_due: '2026-12-11', season_month: null }, '2026-12-11')).toBe('Today');
    expect(carCareDue({ next_due: null, season_month: null }, '2026-12-11')).toBeNull();
    expect(carDaysLabel(-3)).toBe('3 days ago');
  });
});

describe('cars list', () => {
  it('keeps only a name and a plate', () => {
    expect(carName('  Mazda   CX-5 ')).toBe('Mazda CX-5');
    expect(carName('   ')).toBeNull();
    expect(carPlate(' abc  123 ')).toBe('ABC 123');
    expect(carPlate('')).toBeNull();
  });

  it('sorts, ledes and searches', () => {
    const rows = [car({ id: 'b', name: 'Yaris', plate: null, sort_order: 1 }), car({ id: 'a' })];
    expect(sortCars(rows).map((c) => c.id)).toEqual(['a', 'b']);
    expect(carsLede(rows)).toEqual({ value: 2, label: 'cars', caption: 'ABC 123' });
    expect(carsLede([])).toEqual({ value: 0, label: 'cars', caption: 'Nothing here yet' });
    expect(carsSearchHits(rows)[1]).toMatchObject({ title: 'Mazda CX-5', keywords: 'ABC 123', href: '/cars?open=a' });
  });

  it('builds the row menu from the handlers it has', () => {
    const menu = carRowMenu(car(), { onOpen: () => {}, onDelete: () => {} });
    expect(menu.actions.filter(Boolean).map((a) => a && a.id)).toEqual(['open', 'delete']);
  });
});

describe('the Cost lines row on a car', () => {
  const line = (name: string, role: LinkedCost['role'], monthly: number, ended = false) => ({ item: { id: name, name } as LinkedCost['item'], role, monthly, ended });
  it('reads as the mock: the first with its amount, then the rest by role', () => {
    const money = (m: number) => `A$${m / 100}`;
    expect(carCostsValue([line('Fuel', 'fuel', 16200), line('Rego', 'rego', 6000), line('Service', 'service', 4000)], money)).toBe('Fuel A$162 a month, rego, service');
    expect(carCostsValue([line('Old loan', null, 100, true), line('Fuel', 'fuel', 16200)], money)).toBe('Fuel A$162 a month, Old loan');
    expect(carCostsValue([], money)).toBeNull();
  });
});
