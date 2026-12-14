'use client';

// Places module (HOUP-836): the household's places, what is assigned to them
// and the rent month log, with the writes both apps' screens make. Screens
// call these and render; they hold no data logic.

import { useCallback, useMemo } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { assetLinks$, costItems$, householdTasks$, insurancePolicies$, placeRentMonths$, places$ } from '../../data/stores';
import { useReconnectSync, useStoreHelpers } from '../../data/create-group-store';
import { useStoreLoaded } from '../../data/use-store-loaded';
import { useRows } from '../../data/use-rows';
import { envRandomUUID } from '../../data/store-environment';
import { todayISO } from '../../date-utils';
import { formatMoney } from '../../money-format';
import { useModules } from '../../modules-store';
import { dialog } from '../../dialog-store';
import { useEntityContacts } from '../contacts/use-contacts';
import { contactShortLabel } from '../contacts/contacts';
import { useEntityFiles } from '../documents/use-entity-files';
import {
  assignedRows,
  isTenantRole,
  linkedCostName,
  linkedCosts,
  linksForAsset,
  monthStartISO,
  placeFacts,
  placeHero,
  placeLease,
  placeName,
  placeCountry,
  rentMonthId,
  clampRentDay,
  rentThisMonthLine,
  rentYearCells,
  sortPlaces,
  ASSET_ENTITY_TYPES,
  type AssetEntityType,
  type AssetLink,
  type AssetLinkRole,
  type Place,
  type PlaceRole,
  type RentStatus,
} from './places';

/** The cross-module feature each kind of assignment needs (module-features.ts). */
export const ASSET_LINK_FEATURE = {
  cost_item: 'places.costs',
  insurance_policy: 'places.insurance',
  household_task: 'places.tasks',
} as const satisfies Record<AssetEntityType, string>;

/** `groupId` undefined opens the inert store (the module is off). */
export function usePlaces(groupId: string | undefined, currentUserId: string | null | undefined) {
  const store$ = places$(groupId);
  useReconnectSync(store$);
  const loaded = useStoreLoaded(store$);
  const rows = useRows(store$);
  const items = useMemo(() => sortPlaces(rows), [rows]);
  const helpers = useStoreHelpers(store$, currentUserId);
  const add = useCallback(
    (input: { name: string; role?: PlaceRole; country?: string | null }) => {
      const name = placeName(input.name);
      if (!groupId || !name) return null;
      const id = envRandomUUID();
      helpers.writeRow({
        id,
        group_id: groupId,
        name,
        country: placeCountry(input.country),
        role: input.role ?? 'we_are_paid',
        sort_order: items.length,
        created_by: currentUserId ?? null,
        created_at: '',
        updated_at: '',
        deleted: false,
      });
      return id;
    },
    [groupId, currentUserId, helpers, items.length],
  );

  const update = useCallback(
    (id: string, patch: { name?: string; role?: PlaceRole; country?: string | null }) => {
      const next: Partial<Place> = {};
      if (patch.name !== undefined) {
        const name = placeName(patch.name);
        if (!name) return;
        next.name = name;
      }
      if (patch.role) next.role = patch.role;
      if (patch.country !== undefined) next.country = placeCountry(patch.country);
      helpers.patchRow(id, next);
    },
    [helpers],
  );

  /** Deletes the place and returns its undo. Its links stay, so the undo brings them back. */
  const remove = useCallback(
    (id: string) => {
      helpers.softDeleteRow(id);
      return () => helpers.patchRow(id, { deleted: false });
    },
    [helpers],
  );

  /** Asks for a name (the app's own dialog, Hearth M4), then adds the place. */
  const promptAdd = useCallback(async () => {
    const name = await dialog.prompt({ title: 'Add a place', placeholder: 'Tel Aviv flat', confirmLabel: 'Add' });
    return name ? add({ name }) : null;
  }, [add]);

  const promptRename = useCallback(
    async (p: Place) => {
      const name = await dialog.prompt({ title: 'Rename', defaultValue: p.name });
      if (name?.trim() && name.trim() !== p.name) update(p.id, { name });
    },
    [update],
  );

  return { loaded, items, add, update, remove, promptAdd, promptRename };
}

export type PlacesApi = ReturnType<typeof usePlaces>;

/** An item that can be assigned to a place, for the Assign picker and the expanded rows. */
export interface AssignableItem {
  id: string;
  title: string;
  /** The right-hand value: a cost line's amount a month, a to-do's due day, "Done". */
  value: string | null;
  href: string;
  /** For cost lines: what it is for the place. */
  role?: AssetLinkRole | null;
}

/** The items to offer in a phone Assign picker: up to `limit` matching what is typed, else the first ones. */
export function assignablePickerChoices(candidates: readonly AssignableItem[], query: string, limit = 6): AssignableItem[] {
  const q = query.trim().toLowerCase();
  return (q ? candidates.filter((c) => c.title.toLowerCase().includes(q)) : candidates).slice(0, limit);
}

/**
 * One place's page: the Hero, the facts, "Assigned to this place", the rent
 * grid, and the writes behind them. `enabled` false opens the inert stores.
 */
export function usePlace({
  groupId,
  currentUserId,
  placeId,
  getClient,
}: {
  groupId: string | null | undefined;
  currentUserId: string | null | undefined;
  placeId: string | null | undefined;
  getClient: () => SupabaseClient;
}) {
  const modules = useModules();
  const gid = groupId && placeId ? groupId : undefined;
  const place = useRows(places$(gid)).find((p) => p.id === placeId) ?? null;
  const today = todayISO();

  const links$ = assetLinks$(gid);
  useReconnectSync(links$);
  const allLinks = useRows(links$, undefined, { includeDeleted: true });
  const links = useMemo(() => (placeId ? linksForAsset(allLinks, 'place', placeId) : []), [allLinks, placeId]);
  const linkHelpers = useStoreHelpers(links$, currentUserId);

  const rent$ = placeRentMonths$(gid);
  useReconnectSync(rent$);
  const rentAll = useRows(rent$, undefined, { includeDeleted: true });
  const rent = useMemo(() => rentAll.filter((r) => !r.deleted), [rentAll]);
  const rentHelpers = useStoreHelpers(rent$, currentUserId);

  const costsOn = modules.feature(ASSET_LINK_FEATURE.cost_item);
  const policiesOn = modules.feature(ASSET_LINK_FEATURE.insurance_policy);
  const tasksOn = modules.feature(ASSET_LINK_FEATURE.household_task);
  const filesOn = modules.feature('places.documents') && modules.server('documents.entity-files');
  const contactsOn = modules.feature('contacts.places');

  const costs = useRows(costItems$(costsOn ? gid : undefined));
  const policies = useRows(insurancePolicies$(policiesOn ? gid : undefined));
  const tasks = useRows(householdTasks$(tasksOn ? gid : undefined));
  const files = useEntityFiles({ groupId: gid, entityType: 'place', entityId: placeId, getClient, enabled: filesOn });
  const contacts = useEntityContacts({ groupId: gid, currentUserId, entityType: 'place', entityId: placeId, enabled: contactsOn });

  const linked = useMemo(() => {
    const ids = (t: AssetEntityType) => new Set(links.filter((l) => l.entity_type === t).map((l) => l.entity_id));
    return { cost_item: ids('cost_item'), insurance_policy: ids('insurance_policy'), household_task: ids('household_task') };
  }, [links]);

  const costRows = useMemo(() => linkedCosts(links, costs, today), [links, costs, today]);
  const lease = useMemo(() => placeLease(files.files), [files.files]);
  const tenantCount = contacts.linked.filter((c) => isTenantRole(c.role)).length;

  const view = useMemo(() => {
    if (!place) return null;
    const money = (minor: number) => formatMoney(minor);
    const hero = placeHero(place, costRows);
    const visiblePolicies = policies.filter((p) => !p.deleted && linked.insurance_policy.has(p.id));
    const visibleTasks = tasks.filter((t) => !t.deleted && linked.household_task.has(t.id));
    return {
      hero: { ...hero, value: hero.amount == null ? null : money(hero.amount) },
      heroLine: rentThisMonthLine(rent, place.id, today, place.role),
      facts: placeFacts({ costs: costRows, lease, tenantCount, today, formatMoney: money }),
      assigned: assignedRows({
        policies: policiesOn ? visiblePolicies.length : null,
        files: filesOn ? files.files.length : null,
        contacts: contactsOn ? contacts.linked.map(contactShortLabel) : null,
        openTodos: tasksOn ? visibleTasks.filter((t) => !t.done).length : null,
        costNames: costsOn ? costRows.map(linkedCostName) : null,
      }),
      cells: rentYearCells(rent, place.id, today),
    };
  }, [place, costRows, policies, tasks, linked, rent, today, lease, tenantCount, policiesOn, filesOn, files.files.length, contactsOn, contacts.linked, tasksOn, costsOn]);

  /** The items of one kind on this place, and the ones that could be assigned. */
  const lists = useMemo(() => {
    const money = (minor: number) => formatMoney(minor);
    const costItem = (c: (typeof costs)[number]): AssignableItem => {
      const row = costRows.find((r) => r.item.id === c.id);
      return { id: c.id, title: c.name, value: row ? `${money(row.monthly)} a month` : null, href: `/costs?item=${c.id}`, role: row?.role ?? null };
    };
    const live = <T extends { id: string; deleted: boolean }>(rows: readonly T[], t: AssetEntityType) => ({
      linked: rows.filter((r) => !r.deleted && linked[t].has(r.id)),
      candidates: rows.filter((r) => !r.deleted && !linked[t].has(r.id)),
    });
    const all = live(costs, 'cost_item');
    // An archived line stays on the place (so it can be taken off), but is never offered.
    const c = { linked: all.linked, candidates: all.candidates.filter((x) => !x.archived) };
    const p = live(policies, 'insurance_policy');
    const t = live(tasks, 'household_task');
    return {
      cost_item: { linked: c.linked.map(costItem), candidates: c.candidates.map(costItem) },
      insurance_policy: {
        linked: p.linked.map((x) => ({ id: x.id, title: x.title, value: null, href: `/insurance?policy=${x.id}` })),
        candidates: p.candidates.map((x) => ({ id: x.id, title: x.title, value: null, href: `/insurance?policy=${x.id}` })),
      },
      household_task: {
        linked: t.linked.map((x) => ({ id: x.id, title: x.title, value: x.done ? 'Done' : null, href: `/tasks?focus=${x.id}` })),
        candidates: t.candidates.filter((x) => !x.done).map((x) => ({ id: x.id, title: x.title, value: null, href: `/tasks?focus=${x.id}` })),
      },
    } satisfies Record<AssetEntityType, { linked: AssignableItem[]; candidates: AssignableItem[] }>;
  }, [costs, policies, tasks, linked, costRows]);

  /** "+ Assign": every item that could be assigned, grouped by kind, as `<kind>:<id>`. */
  const assignOptions = useMemo(() => {
    const kinds: { type: AssetEntityType; on: boolean; label: string }[] = [
      { type: 'insurance_policy', on: policiesOn, label: 'Policies' },
      { type: 'household_task', on: tasksOn, label: 'To-dos' },
      { type: 'cost_item', on: costsOn, label: 'Cost lines' },
    ];
    return kinds
      .filter((k) => k.on)
      .flatMap((k) =>
        lists[k.type].candidates.map((c) => ({ value: `${k.type}:${c.id}`, primary: c.title, secondary: c.value, group: { key: k.type, label: k.label } })),
      );
  }, [lists, policiesOn, tasksOn, costsOn]);

  const findLink = useCallback(
    (entityType: AssetEntityType, entityId: string): AssetLink | undefined => {
      const match = allLinks.filter((l) => l.asset_type === 'place' && l.asset_id === placeId && l.entity_type === entityType && l.entity_id === entityId);
      return match.find((l) => !l.deleted) ?? match[0];
    },
    [allLinks, placeId],
  );

  /** Assigns an item to this place; assigning again only changes its role. */
  const assign = useCallback(
    (entityType: AssetEntityType, entityId: string, role: AssetLinkRole | null = null) => {
      if (!gid || !placeId) return;
      const linkRole = entityType === 'cost_item' ? role : null;
      const existing = findLink(entityType, entityId);
      if (existing) {
        linkHelpers.patchRow(existing.id, { deleted: false, link_role: linkRole });
        return;
      }
      linkHelpers.writeRow({
        id: envRandomUUID(),
        group_id: gid,
        asset_type: 'place',
        asset_id: placeId,
        entity_type: entityType,
        entity_id: entityId,
        link_role: linkRole,
        created_by: currentUserId ?? null,
        created_at: '',
        updated_at: '',
        deleted: false,
      });
    },
    [gid, placeId, findLink, linkHelpers, currentUserId],
  );

  const unassign = useCallback(
    (entityType: AssetEntityType, entityId: string) => {
      for (const l of allLinks) {
        if (!l.deleted && l.asset_type === 'place' && l.asset_id === placeId && l.entity_type === entityType && l.entity_id === entityId) linkHelpers.softDeleteRow(l.id);
      }
    },
    [allLinks, placeId, linkHelpers],
  );

  /** Logs a month as in or late, on a day ('YYYY-MM-DD', or null when not known). */
  const logRent = useCallback(
    (month: string, status: RentStatus, day: string | null) => {
      if (!gid || !placeId) return;
      const key = monthStartISO(month);
      const cameInOn = clampRentDay(key, status, day, todayISO());
      const id = rentMonthId(placeId, key);
      if (rentAll.some((r) => r.id === id)) {
        rentHelpers.patchRow(id, { deleted: false, status, came_in_on: cameInOn });
        return;
      }
      rentHelpers.writeRow({
        id,
        group_id: gid,
        place_id: placeId,
        month: key,
        status,
        came_in_on: cameInOn,
        created_by: currentUserId ?? null,
        created_at: '',
        updated_at: '',
        deleted: false,
      });
    },
    [gid, placeId, rentAll, rentHelpers, currentUserId],
  );

  /** Marks a month missing again. */
  const clearRent = useCallback(
    (month: string) => {
      const key = monthStartISO(month);
      for (const r of rentAll) if (!r.deleted && r.place_id === placeId && r.month.slice(0, 10) === key) rentHelpers.softDeleteRow(r.id);
    },
    [rentAll, placeId, rentHelpers],
  );

  return {
    place,
    view,
    lists,
    /** The place's files, for its Files row too, so linking a lease updates the Lease fact at once. */
    files,
    enabled: { costs: costsOn, policies: policiesOn, tasks: tasksOn, files: filesOn, contacts: contactsOn },
    assignOptions,
    assign,
    /** Assigns a pick from assignOptions. */
    assignKey: (key: string) => {
      const [type, id] = key.split(':') as [AssetEntityType, string];
      if (id && (ASSET_ENTITY_TYPES as readonly string[]).includes(type)) assign(type, id);
    },
    unassign,
    logRent,
    clearRent,
    rentRow: (month: string) => rent.find((r) => r.place_id === placeId && r.month.slice(0, 10) === monthStartISO(month)) ?? null,
  };
}

export type PlaceApi = ReturnType<typeof usePlace>;
