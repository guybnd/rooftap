import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Guy's security rule (Dec 11): a file link is seen only by people who can see
// the item it hangs on, and a new link must name a document and an item of
// its own household. The newest document_links policy checks the item's own
// table for every kind of link; a new kind of link (a new entity_type) fails
// here until the policy names its table. The policy itself was run as two
// members on a local database (PR text of the change that added it).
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

describe("document_links row-level security", () => {
  const typesSql = newest(/document_links_entity_type_check/);
  // From the constraint itself: the same file can widen other link tables too (HOUP-836).
  const constraint = typesSql.slice(typesSql.indexOf("check (entity_type in", typesSql.lastIndexOf("document_links_entity_type_check")));
  const kinds = [...constraint.slice(0, constraint.indexOf(")")).matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
  // From the policy itself: the same file can hold other tables' policies first (HOUP-851).
  const policySql = newest(/create policy "Group members can manage document links"/);
  const policy = policySql.slice(policySql.indexOf('create policy "Group members can manage document links"'));
  const check = policy.slice(policy.indexOf("with check"));

  it("checks the document and the item are in the link's household for every kind of link", () => {
    expect(kinds.length).toBeGreaterThanOrEqual(7);
    expect(check).toMatch(/from documents d where d\.id = document_id and d\.group_id = document_links\.group_id/);
    expect(check).toMatch(/case document_link_item_place\(entity_type, entity_id, group_id\)/);
    expect(check).toMatch(/else false/);
    const place = newest(/create or replace function public\.document_link_item_place/);
    const fn = place.slice(place.indexOf("create or replace function public.document_link_item_place"));
    for (const kind of kinds) {
      expect([kind, fn.includes(`when '${kind}' then (select group_id from`)]).toEqual([kind, true]);
      expect([kind, check.includes(`'${kind}'`)]).toEqual([kind, true]);
    }
  });

  it("names every kind of link when reading, and hides any kind it doesn't name", () => {
    const using = policy.slice(policy.indexOf("using"), policy.indexOf("with check"));
    // Kinds with no private items. Any other kind must check its item's table.
    const open = ["cost_item", "grocery_session", "recipe"];
    for (const kind of kinds) {
      const rule = open.includes(kind) ? `when '${kind}' then true` : `when '${kind}' then exists`;
      expect([kind, using.includes(rule)]).toEqual([kind, true]);
    }
    expect(using).toMatch(/else false/);
  });
});
