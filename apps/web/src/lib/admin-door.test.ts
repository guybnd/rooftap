// The privacy door for server code (HOUP-910, gateway audit). Server code
// runs with the admin client, which skips row-level security. So a read or
// write of a table with a privacy rule (core privacy.ts: private "Just me"
// rows, a person's own rows, rows kept from someone) goes through toolData
// (lib/mcp/tool-data.ts), which applies the same rule the database applies
// in the app. What is still done by hand is in admin-door-baseline.ts, with
// a reason per file, and that list only shrinks.
//
// It counts `.from("<table>")` with a literal table name. A read through a
// helper that takes the table as a variable (files/kinds.ts, the file gate)
// is not seen.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { TABLE_PRIVACY } from "@homeup/core";
import { ADMIN_DOOR_BASELINE } from "./admin-door-baseline";

const repoRoot = path.resolve(__dirname, "../../../..");
const DOOR = "apps/web/src/lib/mcp/tool-data.ts";

/** Tables whose rows are not all seen by the whole household. */
const PRIVATE_TABLES = Object.entries(TABLE_PRIVACY)
  .filter(([, rule]) => (rule as { kind: string }).kind !== "household")
  .map(([table]) => table);

function callPattern(tables: readonly string[]): RegExp {
  // `storage.from(` is a file bucket, which the file gate check owns.
  return new RegExp(`(?<!storage)\\.from\\(\\s*["'\`](${tables.join("|")})["'\`]`, "g");
}

const read = (file: string) => readFileSync(path.join(repoRoot, file), "utf8");

/** Server code: app/ files and server libs that are not 'use client', and not client hooks. */
function isServer(file: string): boolean {
  if (file === DOOR) return false;
  if (/^["']use client["']/.test(read(file))) return false;
  // Under app/, every file without 'use client' runs on the server: routes, server components, actions.
  if (file.startsWith("apps/web/src/app/")) return true;
  return file.startsWith("apps/web/src/lib/") && !/\/use-[\w-]+\.tsx?$/.test(file);
}

function serverFiles(): string[] {
  return execFileSync("git", ["ls-files", "apps/web/src"], { cwd: repoRoot, encoding: "utf8" })
    .split("\n")
    .filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\.(ts|tsx)$/.test(f) && !f.endsWith("/fake-admin.ts"))
    .filter(isServer);
}

describe("the server privacy door", () => {
  it("knows the tables with a privacy rule", () => {
    for (const table of ["documents", "household_tasks", "grocery_items", "events", "occasions", "cook_sessions"]) {
      expect(PRIVATE_TABLES, table).toContain(table);
    }
    expect(PRIVATE_TABLES).not.toContain("recipes");
  });

  it("server code reaches private tables only through toolData", () => {
    const pattern = callPattern(PRIVATE_TABLES);
    const over: string[] = [];
    const counts = new Map<string, number>();
    for (const file of serverFiles()) {
      const n = (read(file).match(pattern) ?? []).length;
      if (n) counts.set(file, n);
      const allowed = ADMIN_DOOR_BASELINE[file] ?? 0;
      if (n > allowed) over.push(`${file}: ${n} calls on private tables, baseline ${allowed}. Read through toolData (lib/mcp/tool-data.ts), or list the file in admin-door-baseline.ts with its reason (a table toolData has no line for, such as cost_documents, or a job no person is asking).`);
    }
    expect(over).toEqual([]);
    const stale = Object.entries(ADMIN_DOOR_BASELINE)
      .filter(([file, allowed]) => (counts.get(file) ?? 0) < allowed)
      .map(([file, allowed]) => `${file}: baseline ${allowed}, now ${counts.get(file) ?? 0}. Lower its number.`);
    expect(stale).toEqual([]);
  });

  it("the check sees the shapes it means", () => {
    const pattern = callPattern(["documents"]);
    expect("admin.from('documents').select()".match(pattern)?.length).toBe(1);
    expect('ctx.admin\n  .from("documents")'.match(pattern)?.length).toBe(1);
    expect("admin.storage.from('documents')".match(pattern)).toBeNull();
    expect("admin.from('document_links')".match(pattern)).toBeNull();
  });
});
