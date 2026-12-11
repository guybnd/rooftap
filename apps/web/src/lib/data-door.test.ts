// The database door (HOUP-872, gateway audit), step 1. Screens reach the
// database through core data functions (packages/core), never with raw
// `.from('table')`, `.rpc('fn')` or `.channel(` calls, and a Supabase client is
// built only in a door file (web lib/supabase/, core supabase.ts and
// native-client.ts, the phone's lib/supabase-client.ts). A move off Supabase,
// or a change to how a table is read, then touches the data layer only.
// What is still done by hand is in data-door-baseline.ts, which only shrinks.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CLIENT_BUILD_BASELINE, RAW_QUERY_BASELINE } from "./data-door-baseline";

const repoRoot = path.resolve(__dirname, "../../../..");
// `storage.from(` is a file call: files-gate-only.test.ts owns those.
const RAW = /(?<!storage)\.(from|rpc)\(\s*(["'`]|[A-Z][A-Z0-9_]*\s*[),])|\.channel\(/g;
const CLIENT_BUILD = /import\s*\{[^}]*\b(createClient|createServerClient|createBrowserClient)\b[^}]*\}\s*from\s*["']@supabase\/(supabase-js|ssr)["']/;
const DOORS = [
  "apps/web/src/lib/supabase/",
  "packages/core/src/supabase.ts",
  "packages/core/src/native-client.ts",
  "apps/mobile/src/lib/supabase-client.ts",
];

function sourceFiles(): string[] {
  return execFileSync("git", ["ls-files", "apps/web/src", "apps/mobile/src", "packages/ui/src", "packages/core/src"], {
    cwd: repoRoot,
    encoding: "utf8",
  })
    .split("\n")
    .filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\.(ts|tsx)$/.test(f));
}

/** A React hook file in an app's lib/ folder runs in the client, like a screen. */
const isLibHook = (f: string) => /\/use-[\w-]+\.tsx?$/.test(f) || /^["']use client["']/.test(readFileSync(path.join(repoRoot, f), "utf8"));

/** A screen, component or client hook: not server code, not a data layer. */
function isScreen(f: string): boolean {
  if (DOORS.some((d) => f.startsWith(d))) return false;
  if (f.startsWith("apps/web/src/")) {
    if (f.startsWith("apps/web/src/app/api/") || f.endsWith("/route.ts") || f === "apps/web/src/middleware.ts") return false;
    return !f.startsWith("apps/web/src/lib/") || isLibHook(f);
  }
  if (f.startsWith("apps/mobile/src/")) return !f.startsWith("apps/mobile/src/lib/") || isLibHook(f);
  return f.startsWith("packages/ui/src/");
}

const read = (file: string) => readFileSync(path.join(repoRoot, file), "utf8");

describe("the database door", () => {
  it("finds the source files and the doors", () => {
    const files = sourceFiles();
    expect(files.filter(isScreen).length).toBeGreaterThan(300);
    for (const door of DOORS) expect(files.some((f) => f.startsWith(door)), door).toBe(true);
  });

  it("screens add no raw table, function or realtime calls", () => {
    const over: string[] = [];
    const counts = new Map<string, number>();
    for (const file of sourceFiles().filter(isScreen)) {
      const n = (read(file).match(RAW) ?? []).length;
      if (n) counts.set(file, n);
      const allowed = RAW_QUERY_BASELINE[file] ?? 0;
      if (n > allowed) over.push(`${file}: ${n} raw calls, baseline ${allowed}. Call a core data function instead.`);
    }
    expect(over).toEqual([]);
    const stale = Object.entries(RAW_QUERY_BASELINE)
      .filter(([file, allowed]) => (counts.get(file) ?? 0) < allowed)
      .map(([file, allowed]) => `${file}: baseline ${allowed}, now ${counts.get(file) ?? 0}. Lower its number.`);
    expect(stale).toEqual([]);
  });

  it("builds a Supabase client only in a door file", () => {
    const found = sourceFiles().filter(
      (file) => !DOORS.some((d) => file.startsWith(d)) && !CLIENT_BUILD_BASELINE.includes(file) && CLIENT_BUILD.test(read(file)),
    );
    expect(found).toEqual([]);
    const stale = CLIENT_BUILD_BASELINE.filter((file) => !CLIENT_BUILD.test(read(file)));
    expect(stale).toEqual([]);
  });

  it("the checks see the shapes they mean", () => {
    const raw = ["supabase.from('grocery_items')", "sb.from(TABLE, opts)", 'sb.rpc("touch_session", {})', "supabase.channel(`x`)", "supabase\n  .from('x')"];
    for (const code of raw) expect(code.match(RAW)?.length, code).toBe(1);
    expect("Array.from(items)".match(RAW)).toBeNull();
    expect("supabase.storage.from(BUCKET).remove([p])".match(RAW)).toBeNull();
    expect("Array.from(MAP_KEYS.values())".match(RAW)).toBeNull();
    expect(CLIENT_BUILD.test('import { createServerClient } from "@supabase/ssr";')).toBe(true);
    expect(CLIENT_BUILD.test('import type { SupabaseClient } from "@supabase/supabase-js";')).toBe(false);
  });
});
