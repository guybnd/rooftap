// Every table behind a synced store has the database side the store counts on,
// read here from the migrations in order (a later `drop` counts):
//
// - a handle_times() trigger. The store sends no created_at or updated_at; with
//   no trigger every insert is refused (a place's rent log never saved);
// - a policy to read it, and to add and change its rows. The store writes each
//   change as an upsert, deletes included, and Postgres checks an upsert
//   against the INSERT policy as well as the UPDATE one. So a table with no
//   UPDATE policy refuses every removal (saved searches), and an INSERT policy
//   that names the creator while UPDATE does not refuses a housemate's change
//   (documents);
// - a place in the supabase_realtime publication, with full replica identity.
//   Without the first no change reaches the other devices until their next
//   pull; without the second a change can arrive without the long texts it left
//   as they were;
// - no trigger that writes to another table for a row that is there already. A
//   BEFORE INSERT trigger runs before Postgres finds that the id is taken, also
//   with "on conflict do nothing", which is how a device sends a new row again
//   when the answer was lost. A Just me policy got a shared line in Costs that way.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { GROUP_STORES } from "@homeup/core";

const dir = path.join(__dirname, "../../../../supabase/migrations");

/** Only the server writes these; the apps read them. */
const SERVER_WRITTEN = new Set(["shopper_offers", "shopper_picks", "shopper_price_snapshots", "shopper_searches"]);

interface Policy {
  command: string;
  check: string;
}

function readRules() {
  const triggers = new Set<string>();
  const policies = new Map<string, Map<string, Policy>>();
  const published = new Set<string>();
  const wholeRows = new Set<string>();
  const of = (table: string) => policies.get(table) ?? policies.set(table, new Map()).get(table)!;
  const statement =
    /create\s+trigger\s+(\S+)\s+before\s+insert\s+or\s+update\s+on\s+(?:public\.)?(\w+)[^;]*?handle_times\(\)|drop\s+trigger\s+(?:if\s+exists\s+)?(\S+)\s+on\s+(?:public\.)?(\w+)|create\s+policy\s+"([^"]+)"\s+on\s+(?:public\.)?(\w+)([^;]*)|drop\s+policy\s+(?:if\s+exists\s+)?"([^"]+)"\s+on\s+(?:public\.)?(\w+)/gi;
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    const sql = fs.readFileSync(path.join(dir, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/--.*$/gm, "");
    // The tables a block adds are named in the statement or in the array it walks.
    for (const [block] of sql.matchAll(/do\s+\$\$[\s\S]*?end\s*\$\$/gi)) {
      const lists = [...block.matchAll(/array\s*\[([^\]]*)\]/gi)].flatMap((m) => [...m[1].matchAll(/'(\w+)'/g)].map((n) => n[1]));
      if (/add\s+table/i.test(block)) for (const m of block.matchAll(/supabase_realtime\s+add\s+table\s+(?:public\.)?(\w+|%I)/gi)) for (const t of m[1] === "%I" ? lists : [m[1]]) published.add(t);
      if (/replica\s+identity\s+full/i.test(block)) for (const t of lists) wholeRows.add(t);
    }
    for (const m of sql.matchAll(/alter\s+table\s+(?:public\.)?(\w+)\s+replica\s+identity\s+full/gi)) wholeRows.add(m[1]);
    for (const m of sql.matchAll(statement)) {
      if (m[1]) triggers.add(`${m[2]} ${m[1]}`);
      else if (m[3]) triggers.delete(`${m[4]} ${m[3]}`);
      else if (m[5]) {
        const command = m[7].match(/\bfor\s+(all|select|insert|update|delete)\b/i)?.[1].toLowerCase() ?? "all";
        of(m[6]).set(m[5], { command, check: m[7].split(/with\s+check/i)[1] ?? "" });
      } else of(m[9]).delete(m[8]);
    }
  }
  const timed = new Set([...triggers].map((t) => t.split(" ")[0]));
  return { timed, policies, published, wholeRows };
}

/** The function behind each BEFORE INSERT trigger, as "table function", and the latest body of every function. */
function readInsertTriggers() {
  const triggers = new Map<string, string>();
  const bodies = new Map<string, string>();
  const statement =
    /create\s+(?:or\s+replace\s+)?trigger\s+(\w+)\s+(before|after)\s+([\w\s,]+?)\s+on\s+(?:public\.)?(\w+)[^;]*?execute\s+(?:function|procedure)\s+(?:public\.)?(\w+)|drop\s+trigger\s+(?:if\s+exists\s+)?(\w+)\s+on\s+(?:public\.)?(\w+)/gi;
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    const sql = fs.readFileSync(path.join(dir, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/--.*$/gm, "");
    for (const m of sql.matchAll(/create\s+(?:or\s+replace\s+)?function\s+(?:public\.)?(\w+)\s*\([\s\S]*?\bas\s+(\$\w*\$)([\s\S]*?)\2/gi)) bodies.set(m[1], m[3]);
    for (const m of sql.matchAll(statement)) {
      if (m[6]) triggers.delete(`${m[7]} ${m[6]}`);
      else if (/before/i.test(m[2]) && /\binsert\b/i.test(m[3])) triggers.set(`${m[4]} ${m[1]}`, m[5]);
    }
  }
  return [...triggers].map(([name, fn]) => ({ table: name.split(" ")[0], fn, body: bodies.get(fn) ?? "" }));
}

const { timed, policies, published, wholeRows } = readRules();
const tables = [...GROUP_STORES.keys()].sort();
const covers = (table: string, command: string) => [...(policies.get(table)?.values() ?? [])].filter((p) => p.command === command || p.command === "all");
/** The people a check names, when it always does (a "private" row's owner is a different rule). */
const namesCreator = (p: Policy) => /\b(\w+)\s*=\s*auth\.uid\(\)/.exec(p.check.replace(/\(\s*not\s+(\w+\.)?private\s+or[\s\S]*/i, ""))?.[1] ?? null;

describe("the database side of every synced store", () => {
  it("finds the stores and their policies", () => {
    expect(tables.length).toBeGreaterThan(40);
    expect(policies.get("household_tasks")!.size).toBeGreaterThan(0);
  });

  it("fills in the times the store leaves out (handle_times trigger)", () => {
    expect(tables.filter((t) => !timed.has(t))).toEqual([]);
  });

  it("sends its changes to the other devices (supabase_realtime, full replica identity)", () => {
    expect(tables.filter((t) => !published.has(t))).toEqual([]);
    expect(tables.filter((t) => !wholeRows.has(t))).toEqual([]);
  });

  it("has a policy to read, add and change its rows", () => {
    const missing = tables.flatMap((t) =>
      (SERVER_WRITTEN.has(t) ? ["select"] : ["select", "insert", "update"]).filter((c) => covers(t, c).length === 0).map((c) => `${t}: ${c}`),
    );
    expect(missing).toEqual([]);
  });

  it("lets through as an insert what it lets through as a change", () => {
    const strict = tables.filter((t) => {
      if (SERVER_WRITTEN.has(t)) return false;
      const creator = covers(t, "insert").map(namesCreator).find(Boolean);
      // An `or` beside the creator (documents) lets a housemate's change of a shared row through.
      if (!creator || covers(t, "insert").some((p) => new RegExp(`${creator}\\s*=\\s*auth\\.uid\\(\\)\\s*or\\b`, "i").test(p.check))) return false;
      return !covers(t, "update").every((p) => namesCreator(p) === creator);
    });
    expect(strict).toEqual([]);
  });

  it("writes to no other table when a row that is there already is sent as new again", () => {
    const writers = readInsertTriggers().filter((t) => tables.includes(t.table) && /\binsert\s+into\b|\bdelete\s+from\b|\bupdate\s+(?:public\.)?\w+\s+set\b/i.test(t.body));
    expect(writers.map((t) => t.fn)).toContain("insurance_policies_sync_cost");
    const unguarded = writers.filter(
      ({ table, body }) => !new RegExp(`if\\s+exists\\s*\\(select 1 from (?:public\\.)?${table} where id = new\\.id\\)\\s+then\\s+return\\s+new`, "i").test(body),
    );
    expect(unguarded.map((t) => `${t.table}: ${t.fn}`)).toEqual([]);
  });
});
