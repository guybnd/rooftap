// Who may see a row is decided in one place (HOUP-868, gateway audit): core
// privacy.ts (canSee, visibleTo, TABLE_PRIVACY). This fails:
// - a hand-written "Just me" filter, `!(x.private && x.owner !== me)` or
//   `!x.private || x.owner === me`, anywhere else in the apps or packages;
// - a rule that disagrees with the database: every private, kept or own table
//   in TABLE_PRIVACY has a row-level security policy that checks the same
//   column, and every table whose policy checks `private` or `hidden_from` has
//   a rule (or follows its linked item, LINK_TABLES).
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { TABLE_PRIVACY, canSee, visibleTo, type PrivacyRule } from "@homeup/core";

const repoRoot = path.resolve(__dirname, "../../../..");
const PRIVACY = "packages/core/src/privacy.ts";
/** Tables whose rows are seen by whoever sees the item they link to. */
const LINK_TABLES = new Set(["contact_links", "document_links"]);

const OWNER = "(assigned_to|created_by|uploaded_by|uploadedBy|user_id)";
const HAND_FILTERS = [
  new RegExp(`\\.private(\\s*===\\s*true)?\\s*&&\\s*\\(?[\\w?.!\\s&]*?\\.${OWNER}\\s*!==`),
  new RegExp(`(!\\s*[\\w?.]+\\.private|\\.private\\s*!==\\s*true)\\s*\\|\\|\\s*\\(?[\\w?.!\\s&]*?\\.${OWNER}\\s*===`),
];

function sourceFiles(): string[] {
  return execFileSync("git", ["ls-files", "apps/web/src", "apps/mobile/src", "packages/core/src", "packages/ui/src"], {
    cwd: repoRoot,
    encoding: "utf8",
  })
    .split("\n")
    .filter((f) => /\.(ts|tsx|js|jsx|mjs|cjs)$/.test(f) && !/\.test\.(ts|tsx|js|jsx|mjs|cjs)$/.test(f));
}

/** Every `create policy ... on <table> ...;` in the migrations, by table. */
function policies(): Map<string, string[]> {
  const files = execFileSync("git", ["ls-files", "supabase/migrations"], { cwd: repoRoot, encoding: "utf8" })
    .split("\n")
    .filter((f) => f.endsWith(".sql"));
  expect(files.length).toBeGreaterThan(50);
  const out = new Map<string, string[]>();
  for (const file of files) {
    const sql = readFileSync(path.join(repoRoot, file), "utf8").replace(/--[^\n]*/g, " ");
    for (const m of sql.matchAll(/create\s+policy\s+("[^"]*"|\w+)\s+on\s+(?:public\.)?"?(\w+)"?([^;]*);/gi)) {
      const table = m[2].toLowerCase();
      out.set(table, [...(out.get(table) ?? []), m[3]]);
    }
  }
  return out;
}

describe("privacy rules come from core privacy.ts", () => {
  it("finds the source files", () => {
    expect(sourceFiles()).toContain(PRIVACY);
  });

  it("has no hand-written Just me filter elsewhere", () => {
    const found: string[] = [];
    for (const file of sourceFiles()) {
      if (file === PRIVACY) continue;
      readFileSync(path.join(repoRoot, file), "utf8")
        .split("\n")
        .forEach((line, i) => {
          if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
          if (HAND_FILTERS.some((re) => re.test(line))) found.push(`${file}:${i + 1}`);
        });
    }
    expect(found).toEqual([]);
  });

  it("the hand-filter check sees the shapes it means", () => {
    for (const code of [
      "(t) => !(t.private && t.assigned_to !== me)",
      "(e) => !e.private || e.created_by === viewerId",
      "(d.private === true && d.uploaded_by !== userId)",
      "(row.private !== true || row.uploaded_by === userId)",
      "!p.private || (!shared && p.created_by === userId)",
    ]) {
      expect(HAND_FILTERS.some((re) => re.test(code)), code).toBe(true);
    }
  });

  it("each private, kept or own rule matches a database policy on the same column", () => {
    const byTable = policies();
    const wrong: string[] = [];
    for (const [table, rule] of Object.entries(TABLE_PRIVACY) as [string, PrivacyRule][]) {
      if (rule.kind === "household") continue;
      const texts = byTable.get(table) ?? [];
      const column = rule.kind === "kept" ? "hidden_from" : rule.owner;
      const ok = texts.some((t) => t.includes(column) && (rule.kind !== "private" || /\bprivate\b/.test(t)));
      if (!ok) wrong.push(`${table}: no policy checks ${rule.kind === "private" ? "private and " : ""}${column}`);
    }
    expect(wrong).toEqual([]);
  });

  it("every table whose policy checks private or hidden_from has a rule", () => {
    const missing: string[] = [];
    for (const [table, texts] of policies()) {
      if (LINK_TABLES.has(table)) continue;
      if (!texts.some((t) => new RegExp(`\\b${table}\\.private\\b|(?<![\\w.])private\\b(?!_)|hidden_from`).test(t))) continue;
      const rule = (TABLE_PRIVACY as Record<string, PrivacyRule>)[table];
      if (!rule || rule.kind === "household") missing.push(table);
    }
    expect(missing).toEqual([]);
  });

  it("canSee keeps today's meaning", () => {
    const me = { userId: "me" };
    expect(canSee("household_tasks", { private: true, assigned_to: "me" }, me)).toBe(true);
    expect(canSee("household_tasks", { private: true, assigned_to: "you" }, me)).toBe(false);
    expect(canSee("household_tasks", { private: false, assigned_to: "you" }, me)).toBe(true);
    expect(canSee("events", { private: true, created_by: "me" }, { userId: "me", shared: true })).toBe(false);
    expect(canSee("occasions", { hidden_from: ["me"] }, me)).toBe(false);
    expect(canSee("occasions", { hidden_from: ["you"] }, me)).toBe(true);
    expect(canSee("occasions", { hidden_from: ["you"] }, { userId: "me", shared: true })).toBe(false);
    expect(canSee("cook_sessions", { user_id: "you" }, me)).toBe(false);
    expect([{ private: true, created_by: "you" }, { private: false, created_by: "you" }].filter(visibleTo("contacts", "me"))).toHaveLength(1);
  });
});
