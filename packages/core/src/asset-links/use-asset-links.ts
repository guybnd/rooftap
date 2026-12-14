'use client';

// Assets (HOUP-836 Places, HOUP-873 Cars): "Assigned to this" for one place
// or car. Reads the asset's links and the items they point at, and makes the
// writes behind "+ Assign", a row's take-off and a cost line's role. Places'
// usePlace and Cars' useCar both call this, so the two pages assign the same
// way. Screens call these and render; they hold no data logic.

import { useCallback, useMemo } from 'react';
import { assetLinks$, careJobs$, costItems$, householdTasks$, insurancePolicies$ } from '../data/stores';
import { useReconnectSync, useStoreHelpers } from '../data/create-group-store';
import { useRows } from '../data/use-rows';
import { envRandomUUID } from '../data/store-environment';
import { formatMoney } from '../money-format';
import { useModules } from '../modules-store';
import type { ModuleFeatureId } from '../module-features';
import { careDue } from '../modules/home-care/home-care';
import {
  linkedCosts,
  linksForAsset,
  ASSET_ENTITY_TYPES,
  type AssetEntityType,
  type AssetLink,
  type AssetLinkRole,
  type AssetType,
  type AssignableItem,
} from './asset-links';

/** The cross-module feature (module-features.ts) each kind of item needs on this asset; a kind left out is not offered. */
export type AssetLinkFeatures = Partial<Record<AssetEntityType, ModuleFeatureId>>;

/** Each kind's label in the "+ Assign" picker, in the order the picker groups them. */
const PICK_ORDER: { type: AssetEntityType; label: string }[] = [
  { type: 'insurance_policy', label: 'Policies' },
  { type: 'household_task', label: 'To-dos' },
  { type: 'care_job', label: 'Care jobs' },
  { type: 'cost_item', label: 'Cost lines' },
];

export function useAssetLinks({
  groupId,
  currentUserId,
  assetType,
  assetId,
  features,
  today,
}: {
  /** undefined opens the inert stores (the module is off or no asset is open). */
  groupId: string | undefined;
  currentUserId: string | null | undefined;
  assetType: AssetType;
  assetId: string | null | undefined;
  features: AssetLinkFeatures;
  today: string;
}) {
  const modules = useModules();
  const gid = groupId && assetId ? groupId : undefined;

  const links$ = assetLinks$(gid);
  useReconnectSync(links$);
  const allLinks = useRows(links$, undefined, { includeDeleted: true });
  const links = useMemo(() => (assetId ? linksForAsset(allLinks, assetType, assetId) : []), [allLinks, assetType, assetId]);
  const linkHelpers = useStoreHelpers(links$, currentUserId);

  const on = (t: AssetEntityType) => !!features[t] && modules.feature(features[t]!);
  const costsOn = on('cost_item');
  const policiesOn = on('insurance_policy');
  const tasksOn = on('household_task');
  const careOn = on('care_job');

  const costs = useRows(costItems$(costsOn ? gid : undefined));
  const policies = useRows(insurancePolicies$(policiesOn ? gid : undefined));
  const tasks = useRows(householdTasks$(tasksOn ? gid : undefined));
  const careJobs = useRows(careJobs$(careOn ? gid : undefined));

  const linked = useMemo(() => {
    const ids = (t: AssetEntityType) => new Set(links.filter((l) => l.entity_type === t).map((l) => l.entity_id));
    return { cost_item: ids('cost_item'), insurance_policy: ids('insurance_policy'), household_task: ids('household_task'), care_job: ids('care_job') };
  }, [links]);

  const costRows = useMemo(() => linkedCosts(links, costs, today), [links, costs, today]);

  /** The items of one kind on this asset, and the ones that could be assigned. */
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
    // An archived line stays on the asset (so it can be taken off), but is never offered.
    const c = { linked: all.linked, candidates: all.candidates.filter((x) => !x.archived) };
    const p = live(policies, 'insurance_policy');
    const t = live(tasks, 'household_task');
    const j = live(careJobs, 'care_job');
    const careItem = (x: (typeof careJobs)[number]): AssignableItem => ({
      id: x.id,
      title: x.title,
      value: careDue(x, today)?.text ?? null,
      href: `/setup?view=care&focus=${x.id}`,
    });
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
      care_job: { linked: j.linked.map(careItem), candidates: j.candidates.filter((x) => x.state === 'active').map(careItem) },
    } satisfies Record<AssetEntityType, { linked: AssignableItem[]; candidates: AssignableItem[] }>;
  }, [costs, policies, tasks, careJobs, linked, costRows, today]);

  const enabled = { costs: costsOn, policies: policiesOn, tasks: tasksOn, care: careOn };

  /** "+ Assign": every item that could be assigned, grouped by kind, as `<kind>:<id>`. */
  const assignOptions = useMemo(() => {
    const kindOn: Record<AssetEntityType, boolean> = { cost_item: costsOn, insurance_policy: policiesOn, household_task: tasksOn, care_job: careOn };
    return PICK_ORDER.filter((k) => kindOn[k.type]).flatMap((k) =>
      lists[k.type].candidates.map((c) => ({ value: `${k.type}:${c.id}`, primary: c.title, secondary: c.value, group: { key: k.type, label: k.label } })),
    );
  }, [lists, costsOn, policiesOn, tasksOn, careOn]);

  const findLink = useCallback(
    (entityType: AssetEntityType, entityId: string): AssetLink | undefined => {
      const match = allLinks.filter((l) => l.asset_type === assetType && l.asset_id === assetId && l.entity_type === entityType && l.entity_id === entityId);
      return match.find((l) => !l.deleted) ?? match[0];
    },
    [allLinks, assetType, assetId],
  );

  /** Assigns an item to this asset; assigning again only changes its role. */
  const assign = useCallback(
    (entityType: AssetEntityType, entityId: string, role: AssetLinkRole | null = null) => {
      if (!gid || !assetId) return;
      const linkRole = entityType === 'cost_item' ? role : null;
      const existing = findLink(entityType, entityId);
      if (existing) {
        linkHelpers.patchRow(existing.id, { deleted: false, link_role: linkRole });
        return;
      }
      linkHelpers.writeRow({
        id: envRandomUUID(),
        group_id: gid,
        asset_type: assetType,
        asset_id: assetId,
        entity_type: entityType,
        entity_id: entityId,
        link_role: linkRole,
        created_by: currentUserId ?? null,
        created_at: '',
        updated_at: '',
        deleted: false,
      });
    },
    [gid, assetType, assetId, findLink, linkHelpers, currentUserId],
  );

  const unassign = useCallback(
    (entityType: AssetEntityType, entityId: string) => {
      for (const l of allLinks) {
        if (!l.deleted && l.asset_type === assetType && l.asset_id === assetId && l.entity_type === entityType && l.entity_id === entityId) linkHelpers.softDeleteRow(l.id);
      }
    },
    [allLinks, assetType, assetId, linkHelpers],
  );

  /** Assigns a pick from assignOptions. */
  const assignKey = useCallback(
    (key: string) => {
      const [type, id] = key.split(':') as [AssetEntityType, string];
      if (id && (ASSET_ENTITY_TYPES as readonly string[]).includes(type)) assign(type, id);
    },
    [assign],
  );

  return { gid, links, linked, costRows, policies, tasks, careJobs, lists, enabled, assignOptions, assign, assignKey, unassign };
}

export type AssetLinksApi = ReturnType<typeof useAssetLinks>;
