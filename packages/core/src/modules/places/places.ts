// Places module (HOUP-836): flats and houses the household pays for or is
// paid for.
//
// Guy's reuse rule (Dec 11): a place keeps only its name, country and role.
// Its rent, mortgage and building fees are Costs lines, its lease is a
// Documents file with an expiry, its tenants and agents are contacts, and its
// policies and to-dos are linked. The only data of its own is the rent month
// log (in or late and the day, no amounts).
//
// The pure part of the module: the row types and the view helpers both apps'
// screens and the Assistant's tools use. Hooks are in use-places.ts.
import type { RowMenu } from '../../row-actions';
import type { CostItem, Document } from '../../types';
import { compareStrings } from '../../sort';
import { monthlyAmount } from '../costs/costs';
import { countryName } from '../insurance/insurance';
import { POP_INK, VAPOR } from '../../pop-theme';

export type PlaceRole = 'we_pay' | 'we_are_paid';

export interface Place {
  id: string;
  group_id: string;
  name: string;
  /** ISO country code ('AU', 'IL'), or null. */
  country: string | null;
  role: PlaceRole;
  sort_order: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  deleted: boolean;
}

/** What an asset (a place, later a car) can have assigned to it. */
export type AssetEntityType = 'cost_item' | 'insurance_policy' | 'household_task';
export const ASSET_ENTITY_TYPES: readonly AssetEntityType[] = ['cost_item', 'insurance_policy', 'household_task'];

/** What a cost line is for the place. Null for any other line. */
export type AssetLinkRole = 'rent' | 'mortgage' | 'building_fees';
export const ASSET_LINK_ROLES: readonly AssetLinkRole[] = ['rent', 'mortgage', 'building_fees'];

export const ASSET_LINK_ROLE_LABEL: Record<AssetLinkRole, string> = {
  rent: 'Rent',
  mortgage: 'Mortgage',
  building_fees: 'Building fees',
};

export type AssetType = 'place';

export interface AssetLink {
  id: string;
  group_id: string;
  asset_type: AssetType;
  asset_id: string;
  entity_type: AssetEntityType;
  entity_id: string;
  link_role: AssetLinkRole | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  deleted: boolean;
}

export type RentStatus = 'in' | 'late';

export interface PlaceRentMonth {
  id: string;
  group_id: string;
  place_id: string;
  /** The first day of the month, 'YYYY-MM-01'. */
  month: string;
  status: RentStatus;
  /** The day it came in, 'YYYY-MM-DD', or null when not known. */
  came_in_on: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  deleted: boolean;
}

export const PLACE_ROLE_LABEL: Record<PlaceRole, string> = {
  we_are_paid: 'We are paid for it',
  we_pay: 'We pay for it',
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const collator = new Intl.Collator('en', { sensitivity: 'base' });

/** In the household's order, then by name. */
export function sortPlaces(rows: readonly Place[]): Place[] {
  return rows.slice().sort((a, b) => a.sort_order - b.sort_order || collator.compare(a.name, b.name) || compareStrings(a.id, b.id));
}

/** A place's name, trimmed, or null when empty. */
export function placeName(input: string): string | null {
  const name = input.trim();
  return name ? name.slice(0, 120) : null;
}

/** The first day of the month a date falls in: '2026-12-11' to '2026-12-01'. */
export function monthStartISO(dateISO: string): string {
  return `${dateISO.slice(0, 7)}-01`;
}

/** The last day of the month a date falls in: '2026-02-01' to '2026-02-28'. */
export function monthEndISO(dateISO: string): string {
  const y = Number(dateISO.slice(0, 4));
  const m = Number(dateISO.slice(5, 7));
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const last = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1] ?? 31;
  return `${dateISO.slice(0, 7)}-${String(last).padStart(2, '0')}`;
}

/** "Dec 2" from '2026-12-02'. Read from the string, so no time zone moves it. */
export function shortDayLabel(dateISO: string): string {
  const m = Number(dateISO.slice(5, 7));
  const d = Number(dateISO.slice(8, 10));
  return `${MONTHS[m - 1] ?? ''} ${d}`;
}

/** The live log rows of one place, by month. */
export function rentByMonth(rows: readonly PlaceRentMonth[], placeId: string): Map<string, PlaceRentMonth> {
  const out = new Map<string, PlaceRentMonth>();
  for (const r of rows) if (!r.deleted && r.place_id === placeId) out.set(r.month.slice(0, 10), r);
  return out;
}

export type RentCellState = 'in' | 'late' | 'missing' | 'upcoming';

/**
 * The rent grid's look, ported from the mock (pick rentlog A): a 6-column
 * grid, 7px apart; each month a 10px-round sticker with a 2px ink edge,
 * 11px label and a 12px heading-face day. In is lime, late yellow, missing a
 * dashed white sticker. Night (Vapor) takes the matching night colours.
 */
export const RENT_GRID_LOOK = {
  columns: 6,
  gap: 7,
  radius: 10,
  border: 2,
  padY: 5,
  padX: 2,
  labelSize: 11,
  daySize: 12,
  ink: POP_INK,
  fill: {
    in: { day: '#C4F030', night: VAPOR.mint },
    late: { day: '#FFE566', night: VAPOR.lemon },
    missing: { day: '#FFFFFF', night: 'transparent' },
    upcoming: { day: '#FFFFFF', night: 'transparent' },
  },
} as const;

/** The day fill of a picked chip on a place (mock: "We are paid for it" and In in lime, Late in yellow). */
export function placeChipFill(state: RentCellState | 'role'): string {
  return state === 'role' ? RENT_GRID_LOOK.fill.in.day : RENT_GRID_LOOK.fill[state].day;
}

export interface RentCell {
  /** 'YYYY-MM-01'. */
  month: string;
  /** "Jul". */
  label: string;
  state: RentCellState;
  /** The bold line: the day it came in ("2"), or '' when not known. */
  day: string;
  /** For screen readers and the month sheet: "July, came in on Jul 2". */
  description: string;
}

/** The month `n` months after the one a date falls in, as 'YYYY-MM-01' (n may be negative). */
export function shiftMonthISO(dateISO: string, n: number): string {
  const total = Number(dateISO.slice(0, 4)) * 12 + Number(dateISO.slice(5, 7)) - 1 + n;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}-01`;
}

/**
 * The rent grid (pick rentlog A): twelve stickers, the twelve months up to
 * and including this one, so last December can still be logged in January.
 * In = lime, late = yellow, missing = dashed.
 */
export function rentYearCells(rows: readonly PlaceRentMonth[], placeId: string, today: string): RentCell[] {
  const thisMonth = monthStartISO(today);
  const byMonth = rentByMonth(rows, placeId);
  return Array.from({ length: 12 }, (_, k) => {
    const month = shiftMonthISO(thisMonth, k - 11);
    const i = Number(month.slice(5, 7)) - 1;
    const row = byMonth.get(month);
    const state: RentCellState = row ? row.status : month > thisMonth ? 'upcoming' : 'missing';
    const day = row?.came_in_on ? String(Number(row.came_in_on.slice(8, 10))) : '';
    const long = MONTHS_LONG[i];
    const when = row?.came_in_on ? ` on ${shortDayLabel(row.came_in_on)}` : '';
    const description =
      state === 'in' ? `${long}, came in${when}` : state === 'late' ? `${long}, came in late${when}` : state === 'missing' ? `${long}, not in` : `${long}, not due yet`;
    return { month, label: MONTHS[i]!, state, day, description };
  });
}

/**
 * A rent month's row id: the same on every device and in the Assistant's
 * tool for one place and month, so two writes of one month meet on one row
 * (the store upserts by id) instead of clashing on the one-row-a-month index.
 */
export function rentMonthId(placeId: string, month: string): string {
  const hex = placeId.replace(/-/g, '').toLowerCase().padEnd(32, '0');
  const ym = (Number(month.slice(0, 4)) * 100 + Number(month.slice(5, 7))).toString(16).padStart(8, '0');
  const h = hex.slice(0, 24) + ym;
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}

/** The latest day "came in on" may be: the month's end when on time, today when late (late rent comes next month). */
export function rentLastDay(month: string, status: RentStatus, today: string): string {
  const end = monthEndISO(month);
  return status === 'late' && today > end ? today : end;
}

/**
 * "Came in on" kept inside the month's own range: not before the 1st, and
 * not after rentLastDay. Switching late back to in pulls a next-month day
 * back to the month's end.
 */
export function clampRentDay(month: string, status: RentStatus, day: string | null, today: string): string | null {
  if (!day) return null;
  const first = monthStartISO(month);
  const last = rentLastDay(first, status, today);
  return day < first ? first : day > last ? last : day;
}

/** The day a newly logged month came in: today for this month, else the 1st. */
export function rentDefaultDay(month: string, today: string): string {
  return month.slice(0, 7) === today.slice(0, 7) ? today : monthStartISO(month);
}

/** The Hero's line under the number: "December came in on Dec 2". */
export function rentThisMonthLine(rows: readonly PlaceRentMonth[], placeId: string, today: string, role: PlaceRole): string {
  const month = monthStartISO(today);
  const row = rentByMonth(rows, placeId).get(month);
  const name = MONTHS_LONG[Number(month.slice(5, 7)) - 1];
  const verb = role === 'we_pay' ? 'went out' : 'came in';
  if (!row) return `${name} not ${role === 'we_pay' ? 'paid' : 'in'} yet`;
  const when = row.came_in_on ? ` on ${shortDayLabel(row.came_in_on)}` : '';
  return row.status === 'late' ? `${name} ${verb} late${when}` : `${name} ${verb}${when}`;
}

/** One place's links, live and one per item. */
export function linksForAsset(links: readonly AssetLink[], assetType: AssetType, assetId: string): AssetLink[] {
  const seen = new Set<string>();
  const out: AssetLink[] = [];
  for (const l of links) {
    if (l.deleted || l.asset_type !== assetType || l.asset_id !== assetId) continue;
    const key = `${l.entity_type}|${l.entity_id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(l);
  }
  return out;
}

export interface LinkedCost {
  item: CostItem;
  /** Past its end date: still listed, left out of the Hero and the facts. */
  ended: boolean;
  role: AssetLinkRole | null;
  /** Minor units a month, in the household currency. */
  monthly: number;
}

/** The place's cost lines that this person can see, with their role. */
export function linkedCosts(links: readonly AssetLink[], costs: readonly CostItem[], today = '0000-00-00'): LinkedCost[] {
  const byId = new Map(costs.filter((c) => !c.deleted).map((c) => [c.id, c]));
  const out: LinkedCost[] = [];
  for (const l of links) {
    if (l.entity_type !== 'cost_item') continue;
    const item = byId.get(l.entity_id);
    if (item) out.push({ item, ended: item.archived || (!!item.end_date && item.end_date < today), role: l.link_role, monthly: Math.round(monthlyAmount(item)) });
  }
  return out;
}

export interface PlaceHero {
  /** Minor units a month, in the household currency, or null with no line linked. */
  amount: number | null;
  /** "Rent a month", "A month". */
  label: string;
}

/**
 * The Hero (Hearth H1). A place we are paid for shows its linked rent line;
 * a place we pay for shows its linked lines added up. The amount is what
 * reaches or leaves the account, in the household currency (Costs never mixes
 * currencies, Guy's decision on Dec 11).
 */
export function placeHero(place: Pick<Place, 'role'>, all: readonly LinkedCost[]): PlaceHero {
  const costs = all.filter((c) => !c.ended);
  if (place.role === 'we_are_paid') {
    const rent = costs.filter((c) => c.role === 'rent');
    return { amount: rent.length ? rent.reduce((s, c) => s + c.monthly, 0) : null, label: 'Rent a month' };
  }
  // A place we pay for: what leaves the account, so income lines stay out.
  const out = costs.filter((c) => c.item.category !== 'income');
  return { amount: out.length ? out.reduce((s, c) => s + c.monthly, 0) : null, label: 'Costs a month' };
}

/** Whole months from today to a date, at least 0. */
function monthsUntil(today: string, dateISO: string): number {
  const months = (Number(dateISO.slice(0, 4)) - Number(today.slice(0, 4))) * 12 + Number(dateISO.slice(5, 7)) - Number(today.slice(5, 7));
  return Math.max(0, Number(dateISO.slice(8, 10)) < Number(today.slice(8, 10)) ? months - 1 : months);
}

/** "Ends in 7 months", "Ends this month", "Ended Mar 4". */
export function leaseEndLabel(expiryISO: string, today: string): string {
  if (expiryISO < today) return `Ended ${shortDayLabel(expiryISO)}`;
  const months = monthsUntil(today, expiryISO);
  if (months === 0) return expiryISO.slice(0, 7) === today.slice(0, 7) ? 'Ends this month' : `Ends ${shortDayLabel(expiryISO)}`;
  return `Ends in ${months} ${months === 1 ? 'month' : 'months'}`;
}

/**
 * The lease: a file linked to the place that has an expiry date. A file
 * named like a lease or contract wins; otherwise the one that ends last.
 */
export function placeLease(files: readonly Pick<Document, 'id' | 'title' | 'expiry_date'>[]): { id: string; title: string; expiry: string } | null {
  const dated = files.filter((f): f is typeof f & { expiry_date: string } => !!f.expiry_date);
  if (!dated.length) return null;
  const named = dated.filter((f) => /lease|contract|tenancy/i.test(f.title ?? ''));
  const pool = named.length ? named : dated;
  const best = pool.reduce((a, b) => (b.expiry_date > a.expiry_date ? b : a));
  return { id: best.id, title: best.title ?? '', expiry: best.expiry_date };
}

/** A contact's role names them as a tenant. */
export function isTenantRole(role: string | null | undefined): boolean {
  return /tenant|renter|lodger/i.test(role ?? '');
}

export type PlaceFactId = 'mortgage' | 'lease' | 'tenants';

export interface PlaceFact {
  id: PlaceFactId;
  label: string;
  /** The value, or null when nothing is linked yet (the row offers to link one). */
  value: string | null;
}

/**
 * The facts card, in the mock's order: Mortgage, Lease, Tenants. Each value
 * comes from a linked item. (The mock's Owners row is left out: a place keeps
 * no owner of its own, Guy's reuse rule.)
 */
export function placeFacts(input: {
  costs: readonly LinkedCost[];
  lease: { expiry: string } | null;
  tenantCount: number;
  today: string;
  formatMoney: (minor: number) => string;
}): PlaceFact[] {
  const mortgage = input.costs.filter((c) => c.role === 'mortgage' && !c.ended);
  const mortgageMonthly = mortgage.reduce((s, c) => s + c.monthly, 0);
  return [
    { id: 'mortgage', label: 'Mortgage', value: mortgage.length ? `-${input.formatMoney(mortgageMonthly)} a month` : null },
    { id: 'lease', label: 'Lease', value: input.lease ? leaseEndLabel(input.lease.expiry, input.today) : null },
    { id: 'tenants', label: 'Tenants', value: input.tenantCount ? String(input.tenantCount) : null },
  ];
}

export type AssignedRowId = 'policies' | 'files' | 'contacts' | 'todos' | 'costs';

export interface AssignedRow {
  id: AssignedRowId;
  label: string;
  value: string;
}

/**
 * "Assigned to this place", in the mock's order: Policies, Files and
 * contracts, Contacts, To-dos, Cost lines. Rows for modules that are off are
 * left out by the caller (null counts).
 */
export function assignedRows(input: {
  policies: number | null;
  files: number | null;
  contacts: readonly string[] | null;
  openTodos: number | null;
  costNames: readonly string[] | null;
}): AssignedRow[] {
  const rows: AssignedRow[] = [];
  if (input.policies != null) rows.push({ id: 'policies', label: 'Policies', value: input.policies ? String(input.policies) : 'None' });
  if (input.files != null) rows.push({ id: 'files', label: 'Files and contracts', value: input.files ? String(input.files) : 'None' });
  if (input.contacts != null) rows.push({ id: 'contacts', label: 'Contacts', value: input.contacts.length ? input.contacts.join('; ') : 'None' });
  if (input.openTodos != null) rows.push({ id: 'todos', label: 'To-dos', value: input.openTodos ? `${input.openTodos} open` : 'None open' });
  if (input.costNames != null) rows.push({ id: 'costs', label: 'Cost lines', value: input.costNames.length ? input.costNames.join(', ') : 'None' });
  return rows;
}

/** A cost line's name on the place: its role when it has one ("Rent"), else its own name. */
export function linkedCostName(c: LinkedCost): string {
  return c.role ? ASSET_LINK_ROLE_LABEL[c.role] : c.item.name;
}

/** The Places list's Hero (Hearth H1): how many places. */
export function placesLede(items: readonly Place[]): { value: number; label: string; caption: string } {
  const countries = [...new Set(items.map((p) => p.country).filter((c): c is string => !!c))].sort();
  return {
    value: items.length,
    label: items.length === 1 ? 'place' : 'places',
    caption: items.length ? (countries.length ? countries.map(countryName).join(' · ') : 'Flats and houses') : 'Nothing here yet',
  };
}

/** The row's second line on the Places list: "We are paid for it · Israel". */
export function placeMeta(p: Pick<Place, 'role' | 'country'>): string {
  return [PLACE_ROLE_LABEL[p.role], p.country ? countryName(p.country) : null].filter(Boolean).join(' · ');
}

export interface PlaceRowHandlers {
  onOpen?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
}

/**
 * The row's menu (Hearth §13.7): web draws it on a right-click
 * (useRowContextMenu), the phone on a long press (useRowMenuSheet).
 */
export function placeRowMenu(p: Place, h: PlaceRowHandlers): RowMenu {
  return {
    title: p.name,
    kind: 'Place',
    actions: [
      h.onOpen && { id: 'open', label: 'Open', group: 'open', icon: 'open', run: h.onOpen },
      h.onEdit && { id: 'edit', label: 'Edit', group: 'edit', icon: 'edit', run: h.onEdit },
      h.onDelete && { id: 'delete', label: 'Delete', group: 'danger', icon: 'delete', run: h.onDelete },
    ],
  };
}

/** A country code from free input: two letters, upper case, or null. */
export function placeCountry(input: string | null | undefined): string | null {
  const code = input?.trim().toUpperCase();
  return code && /^[A-Z]{2}$/.test(code) ? code : null;
}
