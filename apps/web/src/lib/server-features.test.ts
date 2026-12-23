// Every schema minimum in core's server-features.ts and modules.ts must name a
// migration that exists, or a typo would hide the feature on every server
// (or on none). Lives in apps/web because core can't use Node's fs.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { MODULES, SCHEMA_BASELINE, SERVER_FEATURES, STORE_MIN_SCHEMA, STORE_MODULES } from "@homeup/core";

const migrations = new Set(
  fs
    .readdirSync(path.join(__dirname, "../../../../supabase/migrations"))
    .filter((f) => f.endsWith(".sql"))
    .map((f) => f.slice(0, -".sql".length))
);

describe("server feature minimums", () => {
  it("names a real migration as the baseline", () => {
    expect(migrations.has(SCHEMA_BASELINE)).toBe(true);
  });

  it.each(Object.entries(SERVER_FEATURES))("%s needs a real migration", (_id, f) => {
    expect(migrations.has(f.minSchema)).toBe(true);
  });

  it("names real migrations for modules with a minimum", () => {
    for (const m of MODULES) if (m.minSchema) expect(migrations.has(m.minSchema)).toBe(true);
  });

  // HOUP-1118: the app opens every synced list in the background, so a table
  // an older self-hosted server lacks must say so, or be as old as its tiles.
  it("names the migration of every synced table newer than its tiles", () => {
    const dir = path.join(__dirname, "../../../../supabase/migrations");
    const sql = [...migrations].sort().map((m) => ({ m, text: fs.readFileSync(path.join(dir, `${m}.sql`), "utf8") }));
    const wrong: string[] = [];
    for (const [table, modules] of Object.entries(STORE_MODULES)) {
      const created = sql.find(({ text }) => new RegExp(`create table (if not exists )?(public\\.)?"?${table}"?\\s*\\(`, "i").test(text))?.m;
      if (!created) {
        wrong.push(`${table}: no create table found`);
        continue;
      }
      const oldest = modules.map((id) => MODULES.find((m) => m.id === id)?.minSchema ?? SCHEMA_BASELINE).sort()[0];
      const need = created > oldest ? created : undefined;
      if (STORE_MIN_SCHEMA[table] !== need) wrong.push(`${table}: minSchema should be ${need ?? "absent"}`);
    }
    expect(wrong).toEqual([]);
  });
});
