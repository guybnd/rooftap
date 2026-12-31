// A database function can write a to-do that reminds of something else (an
// insurance renewal, a home care job), marked by a "prefix:" template_key. The
// apps name it, open its screen and hide it with its module only when a
// module manifest declares that prefix under `reminders`; an undeclared one
// passes for a "Moving" list to-do. This reads the prefixes out of the
// migrations and checks each is declared (core reminder-sources.ts).
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseReminderKey } from "@homeup/core";

const DIR = path.resolve(__dirname, "../../../../supabase/migrations");

/** Written by a table whose module is not in the app yet (HOUP-1220 adds Health and empties this). */
const MODULE_TO_COME = ["health-reminder"];

/** Every `prefix:` a migration puts in front of a row's id, or matches a template_key by. */
function migrationPrefixes(): string[] {
  const found = new Set<string>();
  for (const name of readdirSync(DIR).filter((f) => f.endsWith(".sql"))) {
    const sql = readFileSync(path.join(DIR, name), "utf8");
    for (const m of sql.matchAll(/'([a-z][a-z-]*):'\s*\|\|\s*\w+\.id/g)) found.add(m[1]);
    for (const m of sql.matchAll(/template_key\s+(?:not\s+)?like\s+'([a-z][a-z-]*):/g)) found.add(m[1]);
  }
  return [...found].sort();
}

describe("reminders a migration writes", () => {
  it("have a module that declares their prefix", () => {
    const prefixes = migrationPrefixes();
    expect(prefixes).toEqual(expect.arrayContaining(["care-reminder", "insurance-renewal"]));
    // A miss: add it to `reminders` in the manifest of the module that writes it.
    expect(prefixes.filter((p) => !MODULE_TO_COME.includes(p) && parseReminderKey(`${p}:a:b`) === null)).toEqual([]);
  });
});
