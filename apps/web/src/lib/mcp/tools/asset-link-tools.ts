import type { AssetEntityType, AssetLink, AssetType } from "@homeup/core";
import type { toolData } from "../tool-data";

// Assets (HOUP-836 Places, HOUP-873 Cars): what the Places and Cars tools
// share to read and write "Assigned to this". Guy's security rule (Dec 11):
// an assigned item is named only when this person can see it (a "Just me"
// to-do or policy stays hidden), read through db (tool-data.ts), and both
// ends must be in this household (row-level security checks it again).

type Db = ReturnType<typeof toolData>;

export const ASSET_TARGETS = {
  cost_line: { entityType: "cost_item", table: "cost_items", module: "costs", word: "Cost line" },
  policy: { entityType: "insurance_policy", table: "insurance_policies", module: "insurance", word: "Policy" },
  todo: { entityType: "household_task", table: "household_tasks", module: "household", word: "To-do" },
  care_job: { entityType: "care_job", table: "care_jobs", module: "home-care", word: "Care job" },
} as const;
export type AssetTarget = keyof typeof ASSET_TARGETS;
export const ASSET_TARGET_BY_TYPE: Record<AssetEntityType, AssetTarget> = {
  cost_item: "cost_line",
  insurance_policy: "policy",
  household_task: "todo",
  care_job: "care_job",
};

export type VisibleItems = Record<AssetTarget, Map<string, Record<string, unknown>>>;

/** The items of each kind this person can see, among the ones the links name. */
export async function visibleAssetItems(db: Db, enabled: ReadonlySet<string>, links: readonly AssetLink[]): Promise<VisibleItems> {
  const out: VisibleItems = { cost_line: new Map(), policy: new Map(), todo: new Map(), care_job: new Map() };
  await Promise.all(
    (Object.keys(ASSET_TARGETS) as AssetTarget[]).map(async (to) => {
      const t = ASSET_TARGETS[to];
      if (!enabled.has(t.module)) return;
      const ids = [...new Set(links.filter((l) => l.entity_type === t.entityType).map((l) => l.entity_id))];
      if (!ids.length) return;
      const rows = await db.rows<Record<string, unknown> & { id: string }>(t.table, (q) => q.in("id", ids));
      for (const r of rows) out[to].set(r.id, r);
    }),
  );
  return out;
}

/** The asset's links to one kind, by name, for this person: id, title and a few fields. */
export function namedAssetItems(links: readonly AssetLink[], items: VisibleItems, to: AssetTarget) {
  return links
    .filter((l) => ASSET_TARGET_BY_TYPE[l.entity_type] === to)
    .flatMap((l) => {
      const r = items[to].get(l.entity_id);
      if (!r) return [];
      return [
        {
          id: r.id as string,
          title: (r.title ?? r.name) as string,
          ...(to === "todo" && r.done ? { done: true } : {}),
          ...(to === "care_job" && r.next_due ? { next_due: r.next_due as string } : {}),
          ...(to === "care_job" && r.season_month != null ? { season_month: r.season_month as number } : {}),
        },
      ];
    });
}

/** The asset and the item an assign or unassign names, with their links, or why they can't be linked. */
export async function assetAssignParts(
  db: Db,
  enabled: ReadonlySet<string>,
  asset: { type: AssetType; table: "places" | "cars"; word: string },
  assetId: string,
  kind: AssetTarget,
  itemId: string,
) {
  const t = ASSET_TARGETS[kind];
  if (!enabled.has(t.module)) return { problem: `${t.word}s are switched off in this household` } as const;
  const [owner, item] = await Promise.all([
    db.row<{ id: string; name: string }>(asset.table, assetId),
    db.row<{ id: string; title?: string; name?: string }>(t.table, itemId),
  ]);
  if (!owner) return { problem: `${asset.word} not found` } as const;
  if (!item) return { problem: `${t.word} not found` } as const;
  const links = await db.rows<AssetLink>(
    "asset_links",
    (q) => q.eq("asset_type", asset.type).eq("asset_id", owner.id).eq("entity_type", t.entityType).eq("entity_id", item.id),
  );
  return { t, owner, item, title: item.title ?? item.name ?? "", links } as const;
}

export function nonEmpty<T>(list: T[]): T[] | undefined {
  return list.length ? list : undefined;
}
