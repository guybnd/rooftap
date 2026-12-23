'use client';

// Cars module (HOUP-873): the household's cars, what is assigned to them, and
// the writes both apps' screens make. "Assigned to this car" is the shared
// asset link layer (asset-links/use-asset-links.ts), the same one Places uses.
// Screens call these and render; they hold no data logic.

import { useCallback, useMemo } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { cars$ } from '../../data/stores';
import { useReconnectSync, useStoreHelpers } from '../../data/create-group-store';
import { useStoreLoaded } from '../../data/use-store-loaded';
import { useRows } from '../../data/use-rows';
import { envRandomUUID } from '../../data/store-environment';
import { todayISO } from '../../date-utils';
import { useModules } from '../../modules-store';
import { dialog } from '../../dialog-store';
import { assignedRows, linkedCostName } from '../../asset-links/asset-links';
import { useAssetLinks } from '../../asset-links/use-asset-links';
import { useEntityContacts } from '../contacts/use-contacts';
import { contactShortLabel } from '../contacts/contacts';
import { useEntityFiles } from '../documents/use-entity-files';
import { formatMoney } from '../../money-format';
import { carCareDue, carCostsValue, carFacts, carFile, carHero, carName, carPlate, carServiceJob, sortCars, type Car } from './cars';
import { useToday } from '../../hooks/use-today';

/** The cross-module feature each kind of assignment needs on a car (module-features.ts). */
export const CAR_LINK_FEATURES = {
  cost_item: 'cars.costs',
  insurance_policy: 'cars.insurance',
  care_job: 'cars.care',
} as const;

export interface CarInput {
  name: string;
  plate: string | null;
}

/** `groupId` undefined opens the inert store (the module is off). */
export function useCars(groupId: string | undefined, currentUserId: string | null | undefined) {
  const store$ = cars$(groupId);
  useReconnectSync(store$);
  const loaded = useStoreLoaded(store$);
  const rows = useRows(store$);
  const items = useMemo(() => sortCars(rows), [rows]);
  const helpers = useStoreHelpers(store$, currentUserId);

  const add = useCallback(
    (input: CarInput) => {
      const name = carName(input.name);
      if (!groupId || !name) return null;
      const id = envRandomUUID();
      helpers.writeRow({
        id,
        group_id: groupId,
        name,
        plate: carPlate(input.plate),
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
    (id: string, patch: Partial<CarInput>) => {
      const next: Partial<Car> = {};
      if (patch.name !== undefined) {
        const name = carName(patch.name);
        if (!name) return;
        next.name = name;
      }
      if (patch.plate !== undefined) next.plate = carPlate(patch.plate);
      helpers.patchRow(id, next);
    },
    [helpers],
  );

  /** Deletes the car and returns its undo. Its links stay, so the undo brings them back. */
  const remove = useCallback(
    (id: string) => {
      helpers.softDeleteRow(id);
      return () => helpers.patchRow(id, { deleted: false });
    },
    [helpers],
  );

  return { loaded, items, add, update, remove };
}

export type CarsApi = ReturnType<typeof useCars>;

/**
 * One car's page: the Hero, the facts, "Assigned to this car" and the writes
 * behind them. Every date comes from a linked file or care job (Guy's reuse
 * rule), never from a field on the car.
 */
export function useCar({
  groupId,
  currentUserId,
  carId,
  getClient,
}: {
  groupId: string | null | undefined;
  currentUserId: string | null | undefined;
  carId: string | null | undefined;
  getClient: () => SupabaseClient;
}) {
  const modules = useModules();
  const gid = groupId && carId ? groupId : undefined;
  const car = useRows(cars$(gid)).find((c) => c.id === carId) ?? null;
  const today = useToday();

  const assets = useAssetLinks({ groupId: gid, currentUserId, assetType: 'car', assetId: carId, features: CAR_LINK_FEATURES, today });
  const { costRows, linked, policies, careJobs } = assets;
  const { costs: costsOn, policies: policiesOn, care: careOn } = assets.enabled;
  const filesOn = modules.feature('cars.documents') && modules.server('documents.entity-files');
  const contactsOn = modules.feature('contacts.cars');

  const files = useEntityFiles({ groupId: gid, entityType: 'car', entityId: carId, getClient, enabled: filesOn });
  const contacts = useEntityContacts({ groupId: gid, currentUserId, entityType: 'car', entityId: carId, enabled: contactsOn });

  const jobs = useMemo(() => careJobs.filter((j) => !j.deleted && linked.care_job.has(j.id)), [careJobs, linked]);
  const rego = useMemo(() => carFile(files.files, 'rego'), [files.files]);
  const warranty = useMemo(() => carFile(files.files, 'warranty'), [files.files]);

  const serviceJob = useMemo(() => carServiceJob(jobs), [jobs]);

  const view = useMemo(() => {
    if (!car) return null;
    const visiblePolicies = policies.filter((p) => !p.deleted && linked.insurance_policy.has(p.id));
    return {
      hero: carHero({ car, rego, warranty, careJobs: jobs, today }),
      facts: carFacts({ rego, warranty, service: serviceJob, today }),
      assigned: assignedRows({
        // Named, as the car mock: "Car insurance", "Manual, service book".
        policies: policiesOn ? visiblePolicies.map((p) => p.title) : null,
        files: filesOn ? files.files.map((f) => f.title || f.filename) : null,
        filesLabel: 'Files',
        contacts: contactsOn ? contacts.linked.map(contactShortLabel) : null,
        // The service job is the Service fact, so it is not listed twice (the mock lists only the oil check).
        careJobs: careOn ? jobs.filter((j) => j.id !== serviceJob?.id).map((j) => ({ id: j.id, title: j.title, due: carCareDue(j, today) })) : null,
        costNames: costsOn ? costRows.map(linkedCostName) : null,
        costValue: costsOn ? carCostsValue(costRows, (m) => formatMoney(m)) : null,
      }),
    };
  }, [car, rego, warranty, jobs, serviceJob, today, policies, linked, policiesOn, filesOn, files.files, contactsOn, contacts.linked, careOn, costsOn, costRows]);

  return {
    car,
    view,
    lists: assets.lists,
    /** The care job behind the Service fact, if any (its row opens it). */
    serviceJobId: serviceJob?.id ?? null,
    /** The car's files, for its Files row too, so linking a rego paper updates the Hero at once. */
    files,
    enabled: { costs: costsOn, policies: policiesOn, care: careOn, files: filesOn, contacts: contactsOn },
    assignOptions: assets.assignOptions,
    assign: assets.assign,
    assignKey: assets.assignKey,
    unassign: assets.unassign,
  };
}

export type CarApi = ReturnType<typeof useCar>;

/** Asks for a name (the app's own dialog, Hearth M4), then adds the car. */
export async function promptAddCar(add: (input: CarInput) => string | null): Promise<string | null> {
  const name = await dialog.prompt({ title: 'Add a car', placeholder: 'Mazda CX-5', confirmLabel: 'Add' });
  return name ? add({ name, plate: null }) : null;
}
