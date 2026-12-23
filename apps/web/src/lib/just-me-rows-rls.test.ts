import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { TABLE_PRIVACY } from "@homeup/core";
import { describe, expect, it } from "vitest";

// HOUP-1079: a "Just me" row is only ever its owner's. When its owner is gone
// it goes too, and never turns into a household row. These checks read the
// newest version of each rule, so a later migration or a new table that lets
// go of it fails here. The rules were run as two members on a local database
// (PR text).
const dir = path.join(path.resolve(__dirname, "../../../.."), "supabase/migrations");
const migrations = readdirSync(dir)
  .filter((f) => f.endsWith(".sql"))
  .sort()
  .map((f) => readFileSync(path.join(dir, f), "utf8"));

/** Each policy still in force on a table, by name. */
function policies(table: string): string[] {
  const live = new Map<string, string>();
  for (const sql of migrations) {
    const statement = /(create|drop) policy (?:if exists )?"([^"]+)"\s+on (?:public\.)?(\w+)([^;]*);/gi;
    for (const m of sql.matchAll(statement)) {
      if (m[3] !== table) continue;
      if (m[1].toLowerCase() === "drop") live.delete(m[2]);
      else live.set(m[2], m[4].toLowerCase());
    }
  }
  return [...live.values()];
}

const PRIVATE_TABLES = Object.entries(TABLE_PRIVACY).flatMap(([table, rule]) => (rule.kind === "private" ? [{ table, owner: rule.owner }] : []));

describe("Just me rows", () => {
  it.each(PRIVATE_TABLES)("$table: every rule that shows rows checks the owner, also when there is none", ({ table, owner }) => {
    const reading = policies(table).filter((p) => !/for insert/.test(p));
    expect(reading.length).toBeGreaterThan(0);
    for (const policy of reading) {
      expect(policy).toMatch(new RegExp(`not (\\w+\\.)?private or (\\w+\\.)?${owner} = auth\\.uid\\(\\)`));
      expect(policy).not.toMatch(new RegExp(`${owner} is null`));
    }
  });

  // Files go another way: on delete cascade, and the app removes their bytes.
  it.each(PRIVATE_TABLES.filter((t) => t.owner !== "uploaded_by"))("$table: a deleted account takes its Just me rows along", ({ table, owner }) => {
    const sql = migrations.filter((m) => m.includes("function public.delete_just_me_rows()")).at(-1)!;
    expect(sql).toContain(`delete from ${table} where private and ${owner} = old.id;`);
  });
});
