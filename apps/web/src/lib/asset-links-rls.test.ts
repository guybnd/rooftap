import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Guy's security rule (Dec 11), for Places (HOUP-836) and later Cars
// (HOUP-873): an item assigned to a place is seen only by people who can see
// the item (a "Just me" to-do or policy hides its link), and a new link must
// name a place and an item of its own household. The newest asset_links
// policy reads the item's own table for every kind it allows; a new kind fails
// here until the policy and asset_link_place name its table. The policies
// were run as two members on a local database (the PR text).
const repoRoot = path.resolve(__dirname, "../../../..");
const dir = path.join(repoRoot, "supabase/migrations");

function newest(pattern: RegExp): string {
  const file = readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .filter((f) => pattern.test(readFileSync(path.join(dir, f), "utf8")))
    .at(-1)!;
  return readFileSync(path.join(dir, file), "utf8");
}

describe("asset_links row-level security", () => {
  const sql = newest(/create policy "Group members can manage asset links"/);
  const table = sql.slice(sql.indexOf("create table if not exists asset_links"));
  const entityList = table.slice(table.indexOf("entity_type text not null check (entity_type in"));
  const kinds = [...entityList.slice(0, entityList.indexOf(")")).matchAll(/'([a-z_]+)'/g)].map((m) => m[1]!);
  const assetList = table.slice(table.indexOf("asset_type text not null check (asset_type in"));
  const assets = [...assetList.slice(0, assetList.indexOf(")")).matchAll(/'([a-z_]+)'/g)].map((m) => m[1]!);
  const policy = sql.slice(sql.indexOf('create policy "Group members can manage asset links"'));
  const using = policy.slice(policy.indexOf("using"), policy.indexOf("with check"));
  const check = policy.slice(policy.indexOf("with check"), policy.indexOf(");\n"));
  const fnSql = newest(/create or replace function public\.asset_link_place/);
  const fn = fnSql.slice(fnSql.indexOf("create or replace function public.asset_link_place"));

  it("reads the item's own table for every kind, and hides any kind it doesn't name", () => {
    expect(kinds).toEqual(expect.arrayContaining(["cost_item", "insurance_policy", "household_task"]));
    for (const kind of kinds) {
      expect([kind, using.includes(`when '${kind}' then exists`)]).toEqual([kind, true]);
      expect([kind, check.includes(`when '${kind}' then exists`)]).toEqual([kind, true]);
      expect([kind, fn.includes(`when '${kind}' then (select group_id from`)]).toEqual([kind, true]);
    }
    expect(using).toMatch(/else false/);
  });

  it("checks the place and the item are in the link's household", () => {
    for (const asset of assets) expect([asset, fn.includes(`when '${asset}' then (select group_id from`)]).toEqual([asset, true]);
    expect(check).toMatch(/coalesce\(asset_link_place\(asset_type, asset_id, group_id\), 'other'\) in \('same', 'missing'\)/);
    expect(check).toMatch(/case asset_link_place\(entity_type, entity_id, group_id\)/);
    expect(fn).toMatch(/when not is_group_member\(p_group\) then null/);
    expect(fnSql).toMatch(/revoke execute on function public\.asset_link_place\(text, uuid, uuid\) from public, anon/);
  });

  it("keeps a rent month on a place of its own household", () => {
    const rent = sql.slice(sql.indexOf('create policy "Group members can manage place rent months"'));
    expect(rent.slice(rent.indexOf("with check"))).toMatch(/coalesce\(asset_link_place\('place', place_id, group_id\), 'other'\) in \('same', 'missing'\)/);
  });
});
