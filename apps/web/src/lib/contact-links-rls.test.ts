import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Guy's security rule (Dec 11), for Contacts (HOUP-839): a "Just me" contact
// is seen only by its owner, and a contact link is seen only by people who
// can see both its contact and the item it hangs on. A new link must name a
// contact and an item of its own household. The newest contact_links policy
// reads the contact and the item's own table for every kind of link; a new
// kind of link (a place, HOUP-836) fails here until the policy and
// contact_link_place name its table. The policies were run as two members on
// a local database (the PR text of the change that added them).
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

describe("contacts row-level security", () => {
  it("keeps a Just me contact to the person who made it", () => {
    const sql = newest(/create policy "Group members can manage contacts"/);
    const policy = sql.slice(sql.indexOf('create policy "Group members can manage contacts"'));
    expect(policy).toMatch(/using \(is_group_member\(group_id\) and \(not private or created_by = auth\.uid\(\)\)\)/);
    expect(policy).toMatch(/with check \(is_group_member\(group_id\) and \(not private or created_by = auth\.uid\(\)\)\)/);
  });
});

describe("contact_links row-level security", () => {
  const sql = newest(/create policy "Group members can manage contact links"/);
  const constraint = newest(/entity_type text not null check \(entity_type in|contact_links_entity_type_check/);
  // From the constraint itself: the same file can hold other link tables (HOUP-836).
  const named = constraint.lastIndexOf("contact_links_entity_type_check");
  const list = named >= 0 ? constraint.slice(constraint.indexOf("check (entity_type in", named)) : constraint.slice(constraint.lastIndexOf("check (entity_type in"));
  const kinds = [...list.slice(0, list.indexOf(")")).matchAll(/'([a-z_]+)'/g)].map((m) => m[1]!);
  const policy = sql.slice(sql.indexOf('create policy "Group members can manage contact links"'));
  const using = policy.slice(policy.indexOf("using"), policy.indexOf("with check"));
  const check = policy.slice(policy.indexOf("with check"));
  const placeSql = newest(/create or replace function public\.contact_link_place/);
  const fn = placeSql.slice(placeSql.indexOf("create or replace function public.contact_link_place"));

  it("reads the contact as the person asking, so a Just me contact hides its links", () => {
    expect(using).toMatch(/exists \(select 1 from contacts c where c\.id = contact_id and c\.group_id = contact_links\.group_id\)/);
    expect(fn).toMatch(/when 'contact' then \(select group_id from contacts where id = p_id\)/);
  });

  it("reads the item's own table for every kind of link, and hides any kind it doesn't name", () => {
    expect(kinds.length).toBeGreaterThanOrEqual(2);
    for (const kind of kinds) {
      expect([kind, using.includes(`when '${kind}' then exists`)]).toEqual([kind, true]);
      expect([kind, check.includes(`when '${kind}' then exists`)]).toEqual([kind, true]);
      expect([kind, fn.includes(`when '${kind}' then (select group_id from`)]).toEqual([kind, true]);
    }
    expect(using).toMatch(/else false/);
  });

  it("checks the contact and the item are in the link's household", () => {
    expect(check).toMatch(/case contact_link_place\('contact', contact_id, group_id\)/);
    expect(check).toMatch(/case contact_link_place\(entity_type, entity_id, group_id\)/);
    expect((check.match(/else false/g) ?? []).length).toBeGreaterThanOrEqual(3);
    // The place answers only a member of the household it is asked about.
    expect(fn).toMatch(/when not is_group_member\(p_group\) then null/);
    expect(placeSql).toMatch(/revoke execute on function public\.contact_link_place\(text, uuid, uuid\) from public, anon/);
  });
});
