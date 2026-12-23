// A read that ignores its error answers "nothing here" when it failed. With no
// connection a card then said it had no files, no comments and no custom
// aisles, and a page wrote that empty answer over its saved one (HOUP-1117).
// A read function takes its rows through core `answered` (kept-reads.ts),
// which throws, and `keptRead` when the answer should stay on the device.
// This test counts `const { data } = await ...` on a table read with no
// `error` beside it, in core and in both apps' screens. Server code (routes,
// the Assistant's tools) is left out: it has no saved copy to protect.
//
// BASELINE holds what was left on 2026-12-23: lookups inside a save (is there a
// reminder already?), not lists on a page. It only shrinks.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { checkBaseline } from "../../../../scripts/guard-baseline.mjs";

const repoRoot = path.resolve(__dirname, "../../../..");

const BASELINE: Record<string, number> = {
  "packages/core/src/data/group-data.ts": 1,
  "packages/core/src/modules/groceries/grocery-sessions.ts": 3,
  "packages/core/src/modules/household/moving-tasks.ts": 2,
  "packages/core/src/modules/search/listing-data.ts": 1,
  "packages/core/src/modules/search/photos.ts": 2,
  "packages/core/src/reminders.ts": 2,
};

/** Table reads in one file that take `data` and leave `error` behind. */
export function droppedErrors(source: string): number {
  let count = 0;
  // Several reads at once: `const [{ data: a }, { data: b }] = await Promise.all([...])`.
  for (const m of source.matchAll(/const \[([^\]]*\{[^}]*\bdata\b[^\]]*)\] = await Promise\.all\(/g)) {
    for (const part of m[1].matchAll(/\{[^}]*\}/g)) if (/\bdata\b/.test(part[0]) && !/\berror\b/.test(part[0])) count++;
  }
  for (const m of source.matchAll(/const \{([^}]*\bdata\b[^}]*)\} = await ([^;]*);/g)) {
    if (/\berror\b/.test(m[1])) continue;
    if (/\.from\([^)]*\)\s*\.select\(/.test(m[2])) count++;
  }
  return count;
}

const SCREENS = ["packages/core/src", "apps/mobile/src", "apps/web/src/app", "apps/web/src/components"];

describe("a read never drops its error", () => {
  it("tells a dropped error from a handled one", () => {
    expect(droppedErrors("const { data } = await supabase\n  .from('t')\n  .select('*');")).toBe(1);
    expect(droppedErrors("const { data, error } = await supabase.from('t').select('*');")).toBe(0);
    expect(droppedErrors("const [{ data: a }, { data: b, error }] = await Promise.all([x, y]);")).toBe(1);
    expect(droppedErrors("const { data } = await supabase.auth.getSession();")).toBe(0);
  });

  it("has no new one", () => {
    const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", ...SCREENS], { cwd: repoRoot, encoding: "utf8" }).split("\n");
    const counts: Record<string, number> = {};
    for (const file of new Set(files)) {
      if (!/\.tsx?$/.test(file) || /\.test\.tsx?$/.test(file) || file.includes("/src/test/") || /\/route\.ts$/.test(file)) continue;
      let source: string;
      try {
        source = readFileSync(path.join(repoRoot, file), "utf8");
      } catch {
        continue; // deleted in the working tree
      }
      const n = droppedErrors(source);
      if (n > 0) counts[file] = n;
    }
    checkBaseline({
      name: "reads that drop their error",
      counts,
      baseline: BASELINE,
      fix: "Take the rows through `answered` from @homeup/core (data/kept-reads.ts), and wrap the read in `keptRead` when it should still answer offline.",
    });
  });
});
