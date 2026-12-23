'use client';

// Places module (HOUP-836): the household's places, what is assigned to them
// and the rent month log, with the writes both apps' screens make. Screens
// call these and render; they hold no data logic.

import { useCallback, useMemo } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { placeRentMonths$, places$ } from '../../data/stores';
import { useReconnectSync, useStoreHelpers } from '../../data/create-group-store';
import { useStoreLoaded } from '../../data/use-store-loaded';
import { useRows } from '../../data/use-rows';
import { envRandomUUID } from '../../data/store-environment';
import { assignedRows, linkedCostName } from '../../asset-links/asset-links';
import { useAssetLinks } from '../../asset-links/use-asset-links';
import { todayISO } from '../../date-utils';
import { formatMoney } from '../../money-format';
import { useModules } from '../../modules-store';
import { dialog } from '../../dialog-store';
import { useEntityContacts } from '../contacts/use-contacts';
import { contactShortLabel } from '../contacts/contacts';
import { useEntityFiles } from '../documents/use-entity-files';
import {
  isTenantRole,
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
  type Place,
  type PlaceRole,
  type RentStatus,
} from './places';
import { useToday } from '../../hooks/use-today';

/** The cross-module feature each kind of assignment needs on a place (module-features.ts). */
export const PLACE_LINK_FEATURES = {
  cost_item: 'places.costs',
  insurance_policy: 'places.insurance',
  household_task: 'places.tasks',
} as const;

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
  const today = useToday();

  const assets = useAssetLinks({ groupId: gid, currentUserId, assetType: 'place', assetId: placeId, features: PLACE_LINK_FEATURES, today });
  const { costRows, linked, policies, tasks } = assets;
  const { costs: costsOn, policies: policiesOn, tasks: tasksOn } = assets.enabled;

  const rent$ = placeRentMonths$(gid);
  useReconnectSync(rent$);
  const rentAll = useRows(rent$, undefined, { includeDeleted: true });
  const rent = useMemo(() => rentAll.filter((r) => !r.deleted), [rentAll]);
  const rentHelpers = useStoreHelpers(rent$, currentUserId);

  const filesOn = modules.feature('places.documents') && modules.server('documents.entity-files');
  const contactsOn = modules.feature('contacts.places');

  const files = useEntityFiles({ groupId: gid, entityType: 'place', entityId: placeId, getClient, enabled: filesOn });
  const contacts = useEntityContacts({ groupId: gid, currentUserId, entityType: 'place', entityId: placeId, enabled: contactsOn });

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
    lists: assets.lists,
    /** The place's files, for its Files row too, so linking a lease updates the Lease fact at once. */
    files,
    enabled: { costs: costsOn, policies: policiesOn, tasks: tasksOn, files: filesOn, contacts: contactsOn },
    assignOptions: assets.assignOptions,
    assign: assets.assign,
    /** Assigns a pick from assignOptions. */
    assignKey: assets.assignKey,
    unassign: assets.unassign,
    logRent,
    clearRent,
    rentRow: (month: string) => rent.find((r) => r.place_id === placeId && r.month.slice(0, 10) === monthStartISO(month)) ?? null,
  };
}

export type PlaceApi = ReturnType<typeof usePlace>;
