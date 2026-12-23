// A read of a table that grows must not stop at 1000 rows. The API answers
// with at most 1000 (supabase/config.toml `max_rows`) and does not say that it
// cut the list, so a plain read, or a `.limit(8000)`, loses the rest without a
// word. Such reads go through core readAllRows (data/read-all-rows.ts).
//
// Two checks over the apps, core and the Edge Functions:
// - no `.limit(n)` above 1000: the API ignores it;
// - a list read of a table in GROWS, or of a table named by a variable (it can
//   be any of them), runs inside readAllRows, or asks for a known small part:
//   one row, a `.limit()`, named ids, or a count.
// BASELINE only shrinks: fix a read, then lower or delete its line.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { READ_PAGE_ROWS } from "@homeup/core";
import { checkBaseline } from "../../../../scripts/guard-baseline.mjs";

const repoRoot = path.resolve(__dirname, "../../../..");

/** Tables a household (or, for the Edge Functions, every household together) can fill past 1000 rows. */
const GROWS = [
  "appointments",
  "assistant_messages",
  "bank_transactions",
  "checklist_task_items",
  "cost_documents",
  "document_links",
  "documents",
  "events",
  "google_calendar_events",
  "google_calendar_pushed_events",
  "grocery_item_library",
  "grocery_items",
  "grocery_sessions",
  "household_task_comments",
  "household_tasks",
  "photos",
  "recipe_ingredients",
  "shopper_price_snapshots",
];

/** Reads that stay plain because what they ask for stays short, by file and table. */
const BASELINE: Record<string, number> = {
  // The rows that name one file, or one item.
  "apps/web/src/lib/files/kinds.ts (variable)": 1,
  "packages/core/src/comments.ts (variable)": 1,
  "apps/web/src/app/api/storage/route.ts documents": 1,
  "packages/core/src/modules/costs/cost-documents.ts cost_documents": 1,
  "packages/core/src/modules/documents/documents.ts cost_documents": 1,
  "packages/core/src/modules/documents/documents.ts document_links": 1,
  "packages/core/src/modules/groceries/grocery-sessions.ts cost_documents": 1,
  "packages/core/src/modules/search/photos.ts photos": 2,
  "supabase/functions/_shared/comment-push.ts household_task_comments": 1,
  "supabase/functions/calendar-push/index.ts google_calendar_pushed_events": 2,
  // Files on Home Setup items.
  "packages/core/src/modules/setup/use-setup-list.ts document_links": 1,
  // Answers waiting for a yes, and card payments still on hold.
  "apps/web/src/lib/assistant/service.ts assistant_messages": 1,
  "apps/web/src/lib/up-bank.ts bank_transactions": 1,
  // One person's calendar over the few weeks the sync looks at.
  "supabase/functions/calendar-sync/index.ts google_calendar_events": 3,
  // One household's day.
  "supabase/functions/notify-morning-summary/index.ts events": 1,
  "supabase/functions/notify-morning-summary/index.ts household_tasks": 1,
  // The next hours or days, but over every household: page these before one server has thousands of them.
  "supabase/functions/notify-due-tasks/index.ts household_tasks": 1,
  "supabase/functions/notify-leave-time/index.ts events": 1,
  "supabase/functions/notify-upcoming-events/index.ts events": 1,
};

function sourceFiles(): string[] {
  return execFileSync("git", ["ls-files", "apps/web/src", "apps/mobile/src", "packages/core/src", "supabase/functions"], { cwd: repoRoot, encoding: "utf8" })
    .split("\n")
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) && !f.endsWith("database.types.ts"));
}

/** Whether the code at `index` is an argument of a readAllRows call: its bracket is still open there. */
function insidePagedRead(source: string, index: number): boolean {
  const call = source.lastIndexOf("readAllRows", index);
  if (call < 0) return false;
  let depth = 0;
  for (const c of source.slice(call, index)) {
    if (c === "(") depth++;
    else if (c === ")" && --depth === 0) return false;
  }
  return depth > 0;
}

/** The plain list reads of growing tables in one file, by table. */
export function plainReads(source: string): string[] {
  const found: string[] = [];
  // `.from("table")`, or `.from(table)` and `(db.from(target.table) as any)`.
  for (const m of source.matchAll(/\.from\(\s*(?:["'`](\w+)["'`]|[A-Za-z_$][\w$.]*)\s*\)(?:\s+as\s+\w+\))?/g)) {
    const table = m[1] ?? "(variable)";
    if (m[1] && !GROWS.includes(m[1])) continue;
    // The query's own chain: up to the end of its statement or the next query.
    const rest = source.slice(m.index + m[0].length, m.index + m[0].length + 1200);
    const chain = rest.slice(0, rest.search(/;|\n\s*\n|\.from\(|$(?![\s\S])/));
    if (!/^\s*\.select\(/.test(chain)) continue;
    if (/\.(maybeSingle|single)\(|head:\s*true|\.limit\(|\.in\(\s*["'](id|entity_id)["']|\.eq\(\s*["']id["']/.test(chain)) continue;
    if (insidePagedRead(source, m.index)) continue;
    found.push(table);
  }
  return found;
}

describe("reads of tables that grow", () => {
  it("knows a plain read from a paged or short one", () => {
    expect(plainReads(`await db.from("household_tasks").select("*").eq("group_id", g);`)).toEqual(["household_tasks"]);
    expect(plainReads(`await readAllRows(() => db.from("household_tasks").select("*").eq("group_id", g));`)).toEqual([]);
    expect(plainReads(`await db.from("household_tasks").select("*").eq("group_id", g).limit(20);`)).toEqual([]);
    expect(plainReads(`await db.from("household_tasks").select("*").eq("id", id).maybeSingle();`)).toEqual([]);
    expect(plainReads(`await db.from("household_tasks").update(x).eq("id", id);`)).toEqual([]);
    expect(plainReads(`await db.from(table).select(fk).in(fk, ids);`)).toEqual(["(variable)"]);
    expect(plainReads(`await (db.from(target.table) as any)\n  .select("*").eq(fk, id);`)).toEqual(["(variable)"]);
    expect(plainReads(`await readAllRows(() => db.from(table).select("id").eq("group_id", g));`)).toEqual([]);
    expect(plainReads(`await db.from(table).delete().in("id", ids).select("id"); Array.from(rows);`)).toEqual([]);
  });

  it("page through readAllRows, or read a known small part", () => {
    const counts = new Map<string, number>();
    for (const file of sourceFiles()) {
      for (const table of plainReads(readFileSync(path.join(repoRoot, file), "utf8"))) counts.set(`${file} ${table}`, (counts.get(`${file} ${table}`) ?? 0) + 1);
    }
    checkBaseline({
      name: "Plain reads of a table that grows (BASELINE in long-reads.test.ts)",
      counts,
      baseline: BASELINE,
      fix: "Read it with readAllRows (@homeup/core): a plain read stops at 1000 rows without a word.",
    });
  });

  it("no .limit() asks for more than the API answers with", () => {
    const over: string[] = [];
    for (const file of sourceFiles()) {
      const source = readFileSync(path.join(repoRoot, file), "utf8").replace(/^\s*(\/\/|\*|\/\*).*$/gm, "");
      for (const m of source.matchAll(/\.limit\(\s*([A-Za-z_$][\w$]*|[\d_]+)/g)) {
        const named = /^[\d_]+$/.test(m[1]) ? m[1] : source.match(new RegExp(`\\bconst ${m[1].replace(/\$/g, "\\$")}\\s*=\\s*([\\d_]+)\\s*;`))?.[1];
        if (named && Number(named.replace(/_/g, "")) > READ_PAGE_ROWS) over.push(`${file}: .limit(${m[1]})`);
      }
    }
    expect(over).toEqual([]);
  });
});
