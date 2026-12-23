// Assets (HOUP-836 Places, HOUP-873 Cars): what can be assigned to a place or
// a car. One row of asset_links ties an asset to a cost line, a policy, a
// to-do or a care job; files and contacts use their own link tables. Places
// and Cars share these helpers and the use-asset-links hook, so "Assigned to
// this" works the same on both pages (Guy, Dec 11: "connect to and reuse as
// much as possible").
import type { CostItem } from '../types';
import { isCostEnded } from '../modules/costs/cost-dates';
import { monthlyAmount, parseLocalDateOnly } from '../modules/costs/costs';
import { costPricedOn } from '../modules/costs/cost-month';

/** What an asset (a place or a car) can have assigned to it. */
export type AssetEntityType = 'cost_item' | 'insurance_policy' | 'household_task' | 'care_job';
export const ASSET_ENTITY_TYPES: readonly AssetEntityType[] = ['cost_item', 'insurance_policy', 'household_task', 'care_job'];

/** What a cost line is for the asset. Null for any other line. */
export type AssetLinkRole = 'rent' | 'mortgage' | 'building_fees' | 'fuel' | 'rego' | 'service';
export const ASSET_LINK_ROLES: readonly AssetLinkRole[] = ['rent', 'mortgage', 'building_fees', 'fuel', 'rego', 'service'];

export const ASSET_LINK_ROLE_LABEL: Record<AssetLinkRole, string> = {
  rent: 'Rent',
  mortgage: 'Mortgage',
  building_fees: 'Building fees',
  fuel: 'Fuel',
  rego: 'Rego',
  service: 'Service',
};

export type AssetType = 'place' | 'car';

/** The roles a cost line can have on each kind of asset. */
export const ASSET_COST_ROLES: Record<AssetType, readonly AssetLinkRole[]> = {
  place: ['rent', 'mortgage', 'building_fees'],
  car: ['fuel', 'rego', 'service'],
};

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

/** One asset's links, live and one per item. */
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

/** The asset's cost lines that this person can see, with their role. */
export function linkedCosts(links: readonly AssetLink[], costs: readonly CostItem[], today = '0000-00-00'): LinkedCost[] {
  const byId = new Map(costs.filter((c) => !c.deleted).map((c) => [c.id, c]));
  const day = parseLocalDateOnly(today);
  const out: LinkedCost[] = [];
  for (const l of links) {
    if (l.entity_type !== 'cost_item') continue;
    const item = byId.get(l.entity_id);
    if (item) out.push({ item, ended: isCostEnded(item, today), role: l.link_role, monthly: Math.round(monthlyAmount(costPricedOn(item, day))) });
  }
  return out;
}

export type AssignedRowId = 'policies' | 'files' | 'contacts' | 'todos' | 'care' | 'costs';

export interface AssignedRow {
  id: AssignedRowId;
  /** A care job row: the job's id (each job is its own row, as in the car mock). */
  itemId?: string;
  label: string;
  value: string;
}

/**
 * "Assigned to this place" or "to this car", in the mocks' order: Policies,
 * Files, Contacts, To-dos, each care job, Cost lines. Rows for modules that
 * are off (or that the asset does not offer) are left out by the caller
 * (null).
 */
export function assignedRows(input: {
  /** A count (a place: "2"), or names (a car, as its mock: "Car insurance"). */
  policies: number | readonly string[] | null;
  files: number | readonly string[] | null;
  /** "Files and contracts" on a place, "Files" on a car. */
  filesLabel?: string;
  contacts: readonly string[] | null;
  openTodos?: number | null;
  careJobs?: readonly { id: string; title: string; due: string | null }[] | null;
  costNames: readonly string[] | null;
  /** The Cost lines value as a whole, when the page words it itself (a car: "Fuel A$162 a month, rego, service"). */
  costValue?: string | null;
}): AssignedRow[] {
  const rows: AssignedRow[] = [];
  const said = (v: number | readonly string[]) => (typeof v === 'number' ? (v ? String(v) : 'None') : v.length ? v.join(', ') : 'None');
  if (input.policies != null) rows.push({ id: 'policies', label: 'Policies', value: said(input.policies) });
  if (input.files != null) rows.push({ id: 'files', label: input.filesLabel ?? 'Files and contracts', value: said(input.files) });
  if (input.contacts != null) rows.push({ id: 'contacts', label: 'Contacts', value: input.contacts.length ? input.contacts.join('; ') : 'None' });
  if (input.openTodos != null) rows.push({ id: 'todos', label: 'To-dos', value: input.openTodos ? `${input.openTodos} open` : 'None open' });
  for (const job of input.careJobs ?? []) rows.push({ id: 'care', itemId: job.id, label: job.title, value: job.due ?? 'No date' });
  if (input.costNames != null) rows.push({ id: 'costs', label: 'Cost lines', value: input.costValue || (input.costNames.length ? input.costNames.join(', ') : 'None') });
  return rows;
}

/** A cost line's name on the asset: its role when it has one ("Rent"), else its own name. */
export function linkedCostName(c: LinkedCost): string {
  return c.role ? ASSET_LINK_ROLE_LABEL[c.role] : c.item.name;
}


/** An item that can be assigned to an asset, for the Assign picker and the expanded rows. */
export interface AssignableItem {
  id: string;
  title: string;
  /** The right-hand value: a cost line's amount a month, a to-do's due day, "Done". */
  value: string | null;
  href: string;
  /** For cost lines: what it is for the asset. */
  role?: AssetLinkRole | null;
}

/** The items to offer in a phone Assign picker: up to `limit` matching what is typed, else the first ones. */
export function assignablePickerChoices(candidates: readonly AssignableItem[], query: string, limit = 6): AssignableItem[] {
  const q = query.trim().toLowerCase();
  return (q ? candidates.filter((c) => c.title.toLowerCase().includes(q)) : candidates).slice(0, limit);
}

/** The choices of what a place or a car is to the thing it is linked to, "Other" first. */
export const assetRoleChoices = (roles: readonly AssetLinkRole[]) => [{ value: '' as const, label: 'Other' }, ...roles.map((r) => ({ value: r, label: ASSET_LINK_ROLE_LABEL[r] }))];
