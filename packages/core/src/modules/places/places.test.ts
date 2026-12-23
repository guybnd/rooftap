import { describe, expect, it } from 'vitest';
import type { CostItem } from '../../types';
import {
  isTenantRole,
  leaseEndLabel,
  placeFacts,
  placeHero,
  placeLease,
  placeMeta,
  placesLede,
  rentThisMonthLine,
  rentYearCells,
  rentMonthId,
  rentDefaultDay,
  rentLastDay,
  shiftMonthISO,
  clampRentDay,
  sortPlaces,
  type Place,
  type PlaceRentMonth,
} from './places';
import { assignedRows, linkedCostName, linkedCosts, linksForAsset, type AssetLink } from '../../asset-links/asset-links';

const place = (over: Partial<Place> = {}): Place => ({
  id: 'p1',
  group_id: 'g',
  name: 'Tel Aviv flat',
  country: 'IL',
  role: 'we_are_paid',
  sort_order: 0,
  created_by: 'u1',
  created_at: '',
  updated_at: '',
  deleted: false,
  ...over,
});

const month = (m: string, over: Partial<PlaceRentMonth> = {}): PlaceRentMonth => ({
  id: `r-${m}`,
  group_id: 'g',
  place_id: 'p1',
  month: m,
  status: 'in',
  came_in_on: null,
  created_by: 'u1',
  created_at: '',
  updated_at: '',
  deleted: false,
  ...over,
});

const link = (entity_id: string, over: Partial<AssetLink> = {}): AssetLink => ({
  id: `l-${entity_id}`,
  group_id: 'g',
  asset_type: 'place',
  asset_id: 'p1',
  entity_type: 'cost_item',
  entity_id,
  link_role: null,
  created_by: 'u1',
  created_at: '',
  updated_at: '',
  deleted: false,
  ...over,
});

const cost = (id: string, amount: number, over: Partial<CostItem> = {}): CostItem =>
  ({ id, group_id: 'g', name: id, category: 'other', amount, cadence: 'monthly', archived: false, deleted: false, ...over }) as CostItem;

describe('rent month grid (pick rentlog A)', () => {
  it('shows the twelve months up to this one: in, late, missing', () => {
    const cells = rentYearCells(
      [month('2026-07-01', { came_in_on: '2026-07-02' }), month('2026-09-01', { status: 'late', came_in_on: '2026-09-09' }), month('2026-10-01', { deleted: true })],
      'p1',
      '2026-12-15',
    );
    expect(cells).toHaveLength(12);
    expect(cells[0]!.month).toBe('2026-01-01');
    expect(cells.map((c) => c.label).slice(6)).toEqual(['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']);
    expect(cells[6]).toMatchObject({ state: 'in', day: '2', description: 'July, came in on Jul 2' });
    expect(cells[7]).toMatchObject({ state: 'missing', day: '' });
    expect(cells[8]).toMatchObject({ state: 'late', day: '9', description: 'September, came in late on Sep 9' });
    expect(cells[9]!.state).toBe('missing');
    expect(cells[10]!.state).toBe('missing');
    expect(cells[11]!.state).toBe('missing');
  });

  it('rolls over the new year, so last December can still be logged', () => {
    const cells = rentYearCells([month('2025-12-01', { came_in_on: '2025-12-03' })], 'p1', '2026-01-10');
    expect(cells.map((c) => c.month).slice(-2)).toEqual(['2025-12-01', '2026-01-01']);
    expect(cells[10]).toMatchObject({ state: 'in', day: '3' });
    expect(cells[0]!.month).toBe('2025-02-01');
  });

  it('gives one month one id on every device', () => {
    const a = rentMonthId('3f2a1c9e-0b4d-4e8f-9a7b-1c2d3e4f5a6b', '2026-12-01');
    expect(a).toBe(rentMonthId('3F2A1C9E-0B4D-4E8F-9A7B-1C2D3E4F5A6B', '2026-12-01'));
    expect(a).not.toBe(rentMonthId('3f2a1c9e-0b4d-4e8f-9a7b-1c2d3e4f5a6b', '2026-11-01'));
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  });

  it('lets late rent take a day after the month ends', () => {
    expect(rentLastDay('2026-11-01', 'in', '2026-12-11')).toBe('2026-11-30');
    expect(rentLastDay('2026-11-01', 'late', '2026-12-11')).toBe('2026-12-11');
    expect(shiftMonthISO('2026-01-15', -1)).toBe('2025-12-01');
  });

  it('pulls a late day back to the month end when switched to in', () => {
    expect(clampRentDay('2026-11-01', 'in', '2026-12-09', '2026-12-11')).toBe('2026-11-30');
    expect(clampRentDay('2026-11-01', 'late', '2026-12-09', '2026-12-11')).toBe('2026-12-09');
    expect(clampRentDay('2026-11-01', 'in', '2026-10-20', '2026-12-11')).toBe('2026-11-01');
    expect(clampRentDay('2026-11-01', 'in', null, '2026-12-11')).toBeNull();
  });

  it('leaves the day of a late past month open, since it was not the 1st', () => {
    const today = '2026-12-11';
    expect(rentDefaultDay('2026-11-01', 'in', null, today)).toBe('2026-11-01');
    expect(rentDefaultDay('2026-11-01', 'late', null, today)).toBeNull();
    // Marked in first, which took the 1st, then corrected to late.
    expect(rentDefaultDay('2026-11-01', 'late', '2026-11-01', today)).toBeNull();
    expect(rentDefaultDay('2026-11-01', 'late', '2026-11-09', today)).toBe('2026-11-09');
    expect(rentDefaultDay('2026-12-01', 'late', null, today)).toBe(today);
    const late = month('2026-11-01', { status: 'late', came_in_on: rentDefaultDay('2026-11-01', 'late', null, today) });
    expect(rentYearCells([late], 'p1', today)[10]!.description).toBe('November, came in late');
  });

  it('ignores another place and keeps no amounts', () => {
    const cells = rentYearCells([month('2026-07-01', { place_id: 'p2' })], 'p1', '2026-12-01');
    expect(cells[6]!.state).toBe('missing');
    expect(Object.keys(cells[0]!)).not.toContain('amount');
  });

  it('says how this month went under the Hero', () => {
    expect(rentThisMonthLine([month('2026-12-01', { came_in_on: '2026-12-02' })], 'p1', '2026-12-11', 'we_are_paid')).toBe('December came in on Dec 2');
    expect(rentThisMonthLine([month('2026-12-01', { status: 'late', came_in_on: '2026-12-09' })], 'p1', '2026-12-11', 'we_are_paid')).toBe('December came in late on Dec 9');
    expect(rentThisMonthLine([], 'p1', '2026-12-11', 'we_are_paid')).toBe('December not in yet');
    expect(rentThisMonthLine([], 'p1', '2026-12-11', 'we_pay')).toBe('December not paid yet');
  });
});

describe('the Hero reads linked Costs lines, in the household currency', () => {
  const links = [link('rent', { link_role: 'rent' }), link('mort', { link_role: 'mortgage' }), link('fees', { link_role: 'building_fees' })];
  const costs = [cost('rent', 400000), cost('mort', 260000), cost('fees', 120000, { cadence: 'yearly' })];

  it('a place we are paid for shows its rent line a month', () => {
    const rows = linkedCosts(links, costs);
    expect(placeHero(place(), rows)).toEqual({ amount: 400000, label: 'Rent a month' });
  });

  it('a place we pay for adds its lines up', () => {
    const rows = linkedCosts(links, costs);
    expect(placeHero(place({ role: 'we_pay' }), rows)).toEqual({ amount: 400000 + 260000 + 10000, label: 'Costs a month' });
  });

  it('shows no amount with nothing linked, and skips archived or unseen lines', () => {
    expect(placeHero(place(), linkedCosts(links, [cost('rent', 1, { archived: true })])).amount).toBeNull();
    expect(linkedCosts([link('gone')], costs)).toEqual([]);
  });

  it('names a line by its role', () => {
    const rows = linkedCosts([...links, link('water')], [...costs, cost('water', 5000, { name: 'Water' })]);
    expect(rows.map(linkedCostName)).toEqual(['Rent', 'Mortgage', 'Building fees', 'Water']);
  });
});

describe('facts card', () => {
  it('fills Mortgage, Lease and Tenants from links, in the mock order', () => {
    const rows = linkedCosts([link('mort', { link_role: 'mortgage' })], [cost('mort', 314000)]);
    const facts = placeFacts({ costs: rows, lease: { expiry: '2027-07-20' }, tenantCount: 2, today: '2026-12-11', formatMoney: (m) => `A$${m / 100}` });
    expect(facts).toEqual([
      { id: 'mortgage', label: 'Mortgage', value: '-A$3140 a month' },
      { id: 'lease', label: 'Lease', value: 'Ends in 7 months' },
      { id: 'tenants', label: 'Tenants', value: '2' },
    ]);
  });

  it('leaves a value empty when nothing is linked', () => {
    const facts = placeFacts({ costs: [], lease: null, tenantCount: 0, today: '2026-12-11', formatMoney: String });
    expect(facts.map((f) => f.value)).toEqual([null, null, null]);
  });

  it('labels a lease end', () => {
    expect(leaseEndLabel('2027-07-20', '2026-12-11')).toBe('Ends in 7 months');
    expect(leaseEndLabel('2027-01-05', '2026-12-11')).toBe('Ends Jan 5');
    expect(leaseEndLabel('2026-12-30', '2026-12-11')).toBe('Ends this month');
    expect(leaseEndLabel('2027-01-11', '2026-12-11')).toBe('Ends in 1 month');
    expect(leaseEndLabel('2026-03-04', '2026-12-11')).toBe('Ended Mar 4');
  });

  it('finds the lease among the files: a lease by name first, else the one that ends last', () => {
    const files = [
      { id: 'a', title: 'Building policy', expiry_date: '2028-01-01' },
      { id: 'b', title: 'Lease 2026', expiry_date: '2027-07-20' },
      { id: 'c', title: 'Floor plan', expiry_date: null },
    ];
    expect(placeLease(files)?.id).toBe('b');
    expect(placeLease(files.filter((f) => f.id !== 'b'))?.id).toBe('a');
    expect(placeLease([files[2]!])).toBeNull();
  });

  it('knows a tenant by role', () => {
    expect(isTenantRole('Tenant')).toBe(true);
    expect(isTenantRole('Insurance broker')).toBe(false);
    expect(isTenantRole(null)).toBe(false);
  });
});

describe('assigned to this place', () => {
  it('lists rows in the mock order and leaves out modules that are off', () => {
    const rows = assignedRows({ policies: 2, files: 14, contacts: ['Mira Levi, broker', 'Avi, agent'], openTodos: 3, costNames: ['Rent', 'Mortgage'] });
    expect(rows.map((r) => [r.label, r.value])).toEqual([
      ['Policies', '2'],
      ['Files and contracts', '14'],
      ['Contacts', 'Mira Levi, broker; Avi, agent'],
      ['To-dos', '3 open'],
      ['Cost lines', 'Rent, Mortgage'],
    ]);
    expect(assignedRows({ policies: null, files: null, contacts: null, openTodos: 0, costNames: null }).map((r) => r.value)).toEqual(['None open']);
  });

  it('keeps one live link per item and only this place', () => {
    const links = [link('a'), link('a', { id: 'dup' }), link('b', { deleted: true }), link('c', { asset_id: 'p2' })];
    expect(linksForAsset(links, 'place', 'p1').map((l) => l.id)).toEqual(['l-a']);
  });
});

describe('list', () => {
  it('sorts by order then name, and sums up countries', () => {
    const rows = sortPlaces([place({ id: 'b', name: 'Sydney unit', country: 'AU', sort_order: 1 }), place({ id: 'a' })]);
    expect(rows.map((p) => p.id)).toEqual(['a', 'b']);
    expect(placesLede(rows)).toEqual({ value: 2, label: 'places', caption: 'Australia · Israel' });
    expect(placesLede([]).caption).toBe('Nothing here yet');
    expect(placeMeta(place())).toBe('We are paid for it · Israel');
  });
});
