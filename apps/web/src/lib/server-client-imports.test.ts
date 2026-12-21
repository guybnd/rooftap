// Next turns every export of a 'use client' module into a client reference,
// so server code that calls one throws "Attempted to call X() from the server
// but X is on the client" at runtime, which typecheck and unit tests never
// see. Shopper's price lookup hung on exactly that with householdCurrency
// (Oct 21). This fails the gate when an API route or server lib imports a
// value from a 'use client' file in @homeup/core.
//
// The second test follows core's own imports: Insurance's Assistant tools
// broke (Nov 30) because the server imported insurance.ts, which is not
// 'use client' itself but imported getHouseholdCurrency from currency.ts,
// which is. It fails when a core value the server imports is defined in a
// file that reaches a 'use client' file through value imports. It works on
// whole files, so a file whose server-used exports never call the client
// value can still trip it: SERVER_REACHES_CLIENT_BASELINE lists the files
// that already did when it arrived. That list only shrinks: delete a line
// when you fix one. A stale line only warns (scripts/guard-baseline.mjs), so
// merge order cannot break main.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { checkBaseline } from "../../../../scripts/guard-baseline.mjs";

const root = path.join(__dirname, "../../../..");

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) out.push(full);
  }
  return out;
}

function clientExports(): Set<string> {
  const names = new Set<string>();
  for (const file of walk(path.join(root, "packages/core/src"))) {
    const text = fs.readFileSync(file, "utf8");
    if (!/^\s*['"]use client['"]/.test(text)) continue;
    for (const m of text.matchAll(/^export (?:async )?(?:function|const|let|class) ([A-Za-z0-9_]+)/gm)) names.add(m[1]);
  }
  return names;
}

const core = path.join(root, "packages/core/src");
/** A path relative to `from`, with forward slashes on every OS (CI runs on Windows). */
const rel = (from: string, to: string) => path.relative(from, to).split(path.sep).join("/");

/** Core files that reached a 'use client' file when the transitive check arrived (2026-11-30). Only shrinks. */
const SERVER_REACHES_CLIENT_BASELINE = new Set([
  "modules/assistant/assistant-api.ts",
  "modules/assistant/assistant-telegram.ts",
  "modules/assistant/assistant-view.ts",
  "modules/assistant/proposal-picks.ts",
  "modules/costs/cost-items.ts",
  "modules/costs/helper-brief.ts",
  "modules/costs/money-insights.ts",
  "modules/costs/recent-spend.ts",
  "modules/documents/documents.ts",
  "modules/groceries/grocery-sessions.ts",
  "modules/money-insights/cost-insights.ts",
  "modules/money-insights/money-summary.ts",
  "modules/shopper/shopper-scout-thread.ts",
  "modules/shopper/shopper-scout.ts",
]);

function serverFiles(): string[] {
  return [...walk(path.join(root, "apps/web/src/app/api")), ...walk(path.join(root, "apps/web/src/lib")).filter((f) => f.endsWith(".ts"))].filter(
    (f) => !/^\s*['"]use client['"]/.test(fs.readFileSync(f, "utf8")),
  );
}

/** The value names a server file imports from @homeup/core. */
function coreImports(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/import\s*\{([^}]*)\}\s*from\s*["']@homeup\/core["']/g)) {
    for (const raw of m[1].split(",")) {
      const name = raw.trim();
      if (name && !name.startsWith("type ")) out.push(name.split(/\s+as\s+/)[0]);
    }
  }
  return out;
}

/** Core's import graph: which file defines each export, and the files each one imports values from. */
function coreGraph() {
  const files = walk(core);
  const text = new Map(files.map((f) => [f, fs.readFileSync(f, "utf8")]));
  const isClient = (f: string) => /^\s*['"]use client['"]/.test(text.get(f)!);
  const resolve = (from: string, spec: string) => {
    const base = path.resolve(path.dirname(from), spec);
    return [`${base}.ts`, `${base}.tsx`, path.join(base, "index.ts"), base].find((c) => text.has(c)) ?? null;
  };
  const imports = (f: string): string[] => {
    const out: string[] = [];
    for (const m of text.get(f)!.matchAll(/^(import|export)\s+(?!type\b)([^;]*?)\s+from\s+['"](\.[^'"]+)['"]/gm)) {
      if (m[1] === "import") {
        const named = m[2].match(/\{([^}]*)\}/)?.[1].split(",").map((x) => x.trim()).filter((x) => x && !x.startsWith("type ")) ?? [];
        const bare = m[2].replace(/\{[^}]*\}/, "").replace(/,/g, "").trim();
        if (!named.length && !bare) continue;
      }
      const target = resolve(f, m[3]);
      if (target) out.push(target);
    }
    return out;
  };
  const defined = new Map<string, string>();
  for (const f of files) {
    for (const m of text.get(f)!.matchAll(/^export (?:async )?(?:function|const|let|class) ([A-Za-z0-9_]+)/gm)) if (!defined.has(m[1])) defined.set(m[1], f);
  }
  /** The import chain from `f` to a 'use client' file, or null. */
  const chain = (f: string, seen = new Set<string>()): string[] | null => {
    if (isClient(f)) return [f];
    if (seen.has(f)) return null;
    seen.add(f);
    for (const g of imports(f)) {
      const c = chain(g, seen);
      if (c) return [f, ...c];
    }
    return null;
  };
  return { defined, chain };
}

describe("server code and 'use client' core modules", () => {
  it("no core file the server imports reaches a 'use client' file", () => {
    const { defined, chain } = coreGraph();
    const bad = new Set<string>();
    const reached = new Set<string>();
    for (const file of serverFiles()) {
      for (const name of coreImports(fs.readFileSync(file, "utf8"))) {
        const def = defined.get(name);
        if (!def) continue;
        const c = chain(def);
        if (!c) continue;
        const where = rel(core, def);
        reached.add(where);
        if (!SERVER_REACHES_CLIENT_BASELINE.has(where)) bad.add(`${rel(root, file)}: ${name} (${c.map((x) => rel(core, x)).join(" > ")})`);
      }
    }
    checkBaseline({
      name: "SERVER_REACHES_CLIENT_BASELINE",
      counts: reached,
      baseline: SERVER_REACHES_CLIENT_BASELINE,
      fix: `Move the server-used value out of the file that reaches 'use client' code:\n${[...bad].join("\n")}`,
    });
  });

  it("no API route or server lib imports a client-only value from @homeup/core", () => {
    const client = clientExports();
    const serverFiles = [
      ...walk(path.join(root, "apps/web/src/app/api")),
      ...walk(path.join(root, "apps/web/src/lib")).filter((f) => f.endsWith(".ts")),
    ];
    const bad: string[] = [];
    for (const file of serverFiles) {
      const text = fs.readFileSync(file, "utf8");
      if (/^\s*['"]use client['"]/.test(text)) continue;
      for (const m of text.matchAll(/import\s*\{([^}]*)\}\s*from\s*["']@homeup\/core["']/g)) {
        for (const raw of m[1].split(",")) {
          const name = raw.trim();
          if (!name || name.startsWith("type ")) continue;
          if (client.has(name.split(/\s+as\s+/)[0])) bad.push(`${path.relative(root, file)}: ${name}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });
});
