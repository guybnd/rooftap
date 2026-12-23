import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { copyShiftDays, dateIn, daysBetween, demoUuid, relabelRow, toDbValue } from "./seed-rows";
import { VISITOR_DOORS, clearOthers, memberRoles, demoConfig, demoPasswordWorks, householdTables, isDemoUser, isSingleRow, seedTables, stressHousehold, DEMO_GROUP_ID, DEMO_HOUSEHOLD, DEMO_USER_IDS, STRESS_DEFAULT_COPIES, STRESS_GROUP_ID, STRESS_USER_IDS, passwordMark, personUpdate } from "./reset";
import { demoPdf } from "./demo-pdf";
import { recipeSteps, recipeTimerCount } from "@homeup/core";
import * as F from "../../../landing-static/demo/fixtures";
const { recipes } = F;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe("demo account seed rows", () => {
  it("gives every demo recipe steps with timers", () => {
    // A recipe with no steps hides cook mode and looks unfinished to someone trying the demo.
    for (const r of recipes) {
      const steps = recipeSteps(r);
      expect(steps.length, r.title).toBeGreaterThan(2);
      expect(recipeTimerCount(steps), r.title).toBeGreaterThan(0);
    }
  });


  it("gives each fixture id the same uuid every time", () => {
    expect(demoUuid("t-bins")).toMatch(UUID);
    expect(demoUuid("t-bins")).toBe(demoUuid("t-bins"));
    expect(demoUuid("t-bins")).not.toBe(demoUuid("t-plants"));
  });

  it("maps ids, also inside keys, paths and arrays, and leaves other text", () => {
    const ids = new Set(["c-gym", "demo-home", "user-noa"]);
    const row = toDbValue(
      { id: "c-gym", key: "cost-reminder:c-gym:contract", path: "demo-home/d-x.pdf", hidden_from: ["user-noa"], title: "Gym: c-gymnast", quotes: [{ on: "2026-12-01" }] },
      ids,
      { days: 0 },
    ) as Record<string, unknown>;
    expect(row.id).toBe(demoUuid("c-gym"));
    expect(row.key).toBe(`cost-reminder:${demoUuid("c-gym")}:contract`);
    expect(row.path).toBe(`${demoUuid("demo-home")}/d-x.pdf`);
    expect(row.hidden_from).toEqual([demoUuid("user-noa")]);
    expect(row.title).toBe("Gym: c-gymnast");
    expect(row.quotes).toEqual([{ on: "2026-12-01" }]);
  });

  it("moves dates, times and dates in text on by whole days", () => {
    const moved = toDbValue(
      { due: "2026-12-31", at: "2026-12-31T08:00:00.000Z", notes: "The lease ends on 2027-02-28." },
      new Set(),
      { days: 1 },
    );
    expect(moved).toEqual({ due: "2027-01-01", at: "2027-01-01T08:00:00.000Z", notes: "The lease ends on 2027-03-01." });
  });

  it("reads today in the household's zone", () => {
    const at = new Date("2026-12-04T14:00:00Z");
    expect(dateIn("Australia/Melbourne", at)).toBe("2026-12-05");
    expect(dateIn("UTC", at)).toBe("2026-12-04");
    expect(daysBetween("2026-12-04", "2026-12-05")).toBe(1);
  });
});

describe("demo account switch", () => {
  it("is off without an email and a password", () => {
    expect(demoConfig({})).toBeNull();
    expect(demoConfig({ DEMO_ACCOUNT_EMAIL: "demo@example.com", DEMO_ACCOUNT_PASSWORD: "short" })).toBeNull();
    expect(demoConfig({ DEMO_ACCOUNT_EMAIL: " Demo@Example.com ", DEMO_ACCOUNT_PASSWORD: "long enough" })).toEqual({ email: "demo@example.com", password: "long enough" });
    expect(demoConfig({ DEMO_ACCOUNT_EMAIL: "demo@example.com", DEMO_ACCOUNT_PASSWORD: "long enough \n" })).toEqual({ email: "demo@example.com", password: "long enough" });
  });

  it("knows the demo people only when the demo is on", () => {
    const on = { DEMO_ACCOUNT_EMAIL: "demo@example.com", DEMO_ACCOUNT_PASSWORD: "long enough" };
    expect(isDemoUser(DEMO_USER_IDS[0], on)).toBe(true);
    expect(isDemoUser(DEMO_USER_IDS[0], {})).toBe(false);
    expect(isDemoUser("someone-else", on)).toBe(false);
  });
});

// HOUP-855: anyone can sign in as Ava, so she can't make a way in or out of the demo home.
describe("what a demo visitor can't do", () => {
  const dir = path.resolve(__dirname, "../../../../../supabase/migrations");
  const sql = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort().map((f) => readFileSync(path.join(dir, f), "utf8")).join("\n");

  it("Ava is a member and Noa, whom nobody signs in as, owns the home", () => {
    const roles = Object.fromEntries(memberRoles(F.groupMembers as unknown as Record<string, unknown>[]).map((m) => [m.user_id, m.role]));
    expect(roles).toEqual({ "user-ava": "member", "user-noa": "owner", "user-mia": "member" });
  });

  it("the database refuses, and the nightly reset clears, every table that holds a key, a connection or an invite", () => {
    const doors = [...VISITOR_DOORS.user, ...VISITOR_DOORS.group];
    const refused = [...sql.matchAll(/\('(\w+)', '(?:user_id|created_by|invited_by)'\)/g)].map((m) => m[1]).filter((t) => (doors as string[]).includes(t));
    expect([...new Set(refused)].sort()).toEqual([...doors].sort());

    // A new table with a secret in it is a new door.
    const types = readFileSync(path.resolve(__dirname, "../../../../../packages/core/src/database.types.ts"), "utf8");
    const secret = /^ {10}(\w*(?:token_hash|code_hash|encrypted_\w+|refresh_token|access_token))\??:/m;
    const tables = [...types.matchAll(/^ {6}(\w+): \{\n {8}Row: \{\n([\s\S]*?)\n {8}\}/gm)].filter((m) => secret.test(m[2])).map((m) => m[1]);
    expect(tables).toContain("personal_access_tokens");
    expect(tables.filter((t) => !(doors as string[]).includes(t)), "Add the table to VISITOR_DOORS and to a refuse_demo_person trigger").toEqual([]);
  });
});

describe("demo PDF", () => {
  it("is a PDF whose cross-reference points at its objects", () => {
    const text = new TextDecoder().decode(demoPdf("Lease (signed)"));
    expect(text.startsWith("%PDF-1.4")).toBe(true);
    expect(text).toContain("(Lease \\(signed\\))");
    const xref = Number(text.match(/startxref\n(\d+)/)![1]);
    expect(text.slice(xref, xref + 4)).toBe("xref");
    expect(text.slice(Number(text.match(/0000000000 65535 f \n(\d{10})/)![1]))).toMatch(/^1 0 obj/);
  });
});

describe("personUpdate", () => {
  it("gives a new person a password and a mark", () => {
    const a = personUpdate(null, "demo@example.com", "long enough", "Ava");
    expect(a.password).toBe("long enough");
    expect(a.app_metadata).toEqual({ demo_password: passwordMark("long enough") });
    const n = personUpdate(null, "demo+noa@example.com", null, "Noa");
    expect(typeof n.password).toBe("string");
  });

  it("leaves an existing password alone so sessions stay signed in", () => {
    const same = personUpdate({ app_metadata: { demo_password: passwordMark("long enough") } }, "demo@example.com", "long enough", "Ava");
    expect(same).not.toHaveProperty("password");
    expect(same).not.toHaveProperty("app_metadata");
    expect(personUpdate({ app_metadata: {} }, "demo+noa@example.com", null, "Noa")).not.toHaveProperty("password");
  });

  it("records a mark for an older account without resetting its password", () => {
    const old = personUpdate({ app_metadata: { provider: "email" } }, "demo@example.com", "long enough", "Ava");
    expect(old).not.toHaveProperty("password");
    expect(old.app_metadata).toEqual({ provider: "email", demo_password: passwordMark("long enough") });
  });

  it("sets the password when the configured one changed", () => {
    const changed = personUpdate({ app_metadata: { demo_password: passwordMark("old password") } }, "demo@example.com", "new password", "Ava");
    expect(changed.password).toBe("new password");
    expect(changed.app_metadata).toEqual({ demo_password: passwordMark("new password") });
  });
});

/** Records each query as "op table filters", answering selects with `ids`. */
function fakeAdmin(ids: string[]) {
  const calls: string[] = [];
  const admin = {
    from(table: string) {
      let op = "";
      const filters: string[] = [];
      const q = {
        select: () => ((op = "select"), q),
        update: () => ((op = "update"), q),
        delete: () => ((op = "delete"), q),
        eq: (c: string, v: unknown) => (filters.push(`${c}=${String(v)}`), q),
        in: (c: string, v: unknown[]) => (filters.push(`${c} in ${v.join("|")}`), q),
        limit: () => q,
        order: () => q,
        range: () => q,
        then: (resolve: (r: unknown) => void) => {
          calls.push(`${op} ${table} ${filters.join(" ")}`);
          resolve(op === "select" ? { data: ids.map((id) => ({ id })), error: null } : { error: null });
        },
      };
      return q;
    },
  };
  return { admin: admin as unknown as SupabaseClient, calls };
}

describe("clearOthers", () => {
  it("soft deletes rows the demo does not seed", async () => {
    const { admin, calls } = fakeAdmin(["seed", "extra"]);
    expect(await clearOthers(admin, "household_tasks", ["seed"])).toBeNull();
    expect(calls[1]).toBe("update household_tasks id in extra deleted=false");
  });

  it("hard deletes every demo price snapshot, seeded ones too, so the seed's daily date shift cannot clash on the unique key", async () => {
    const { admin, calls } = fakeAdmin(["seed", "today-check"]);
    expect(await clearOthers(admin, "shopper_price_snapshots", ["seed"])).toBeNull();
    expect(calls).toEqual([`delete shopper_price_snapshots group_id=${DEMO_GROUP_ID}`]);
  });
});

describe("demoPasswordWorks", () => {
  const answer = (status: number, body: object = {}) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
  it("is false only when Auth refuses the password", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://db.test");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
    expect(await demoPasswordWorks("demo@example.com", "pw", answer(200))).toBe(true);
    expect(await demoPasswordWorks("demo@example.com", "pw", answer(400, { error_code: "invalid_credentials" }))).toBe(false);
    expect(await demoPasswordWorks("demo@example.com", "pw", answer(400, { error_code: "captcha_failed" }))).toBe(true);
    expect(await demoPasswordWorks("demo@example.com", "pw", answer(503))).toBe(true);
    const down = (async () => { throw new Error("down"); }) as unknown as typeof fetch;
    expect(await demoPasswordWorks("demo@example.com", "pw", down)).toBe(true);
    vi.unstubAllEnvs();
  });
});

describe("stress household", () => {
  const shared = ["demo-home", "user-ava", "user-noa", "user-mia", F.userSettings.id];
  const demo = seedTables(F);
  const spec = stressHousehold({ STRESS_COPIES: "4" });
  const stress = householdTables(demo, spec, shared);
  const byTable = Object.fromEntries(stress);

  it("leaves the demo household's rows as they are", () => {
    expect(householdTables(demo, DEMO_HOUSEHOLD, shared)).toBe(demo);
  });

  it("reads its copies from STRESS_COPIES, with a default and a cap", () => {
    expect(stressHousehold({}).copies).toBe(STRESS_DEFAULT_COPIES);
    expect(stressHousehold({ STRESS_COPIES: "nope" }).copies).toBe(STRESS_DEFAULT_COPIES);
    expect(stressHousehold({ STRESS_COPIES: "500" }).copies).toBe(40);
  });

  it("has its own group and people, and they count as demo people", () => {
    expect(STRESS_GROUP_ID).not.toBe(DEMO_GROUP_ID);
    expect(STRESS_USER_IDS.some((id) => DEMO_USER_IDS.includes(id))).toBe(false);
    expect(isDemoUser(STRESS_USER_IDS[0], { DEMO_ACCOUNT_EMAIL: "demo@example.com", DEMO_ACCOUNT_PASSWORD: "long-enough" })).toBe(true);
  });

  it("copies every row but the single ones, each copy with its own ids", () => {
    for (const [table, rows] of demo) {
      const singles = rows.filter((r) => isSingleRow(table, r)).length;
      expect(byTable[table].length, table).toBe(singles + (rows.length - singles) * spec.copies);
      const ids = byTable[table].map((r: Record<string, unknown>) => r.id);
      expect(new Set(ids).size, table).toBe(ids.length);
      for (const id of ids) expect(String(id).startsWith("stress~"), String(id)).toBe(true);
    }
  });

  it("points a copy only at rows of its own copy, the single rows and the shared people and group", () => {
    const singles = new Set<string>(shared.map(spec.label));
    for (const [table, rows] of stress) for (const r of rows) if (isSingleRow(table, r)) singles.add(r.id as string);
    const allIds = new Set<string>(stress.flatMap(([, rows]) => rows.map((r) => r.id as string)));
    for (const r of byTable.household_tasks as Record<string, unknown>[]) {
      const k = String(r.id).match(/~(\d+)$/)?.[1];
      const refs = [r.assigned_to, r.created_by, r.group_id, r.linked_checklist_id].filter((v): v is string => typeof v === "string");
      for (const ref of refs) {
        if (singles.has(ref)) continue;
        expect(allIds.has(ref), ref).toBe(true);
        expect(ref.match(/~(\d+)$/)?.[1], `${r.id} -> ${ref}`).toBe(k);
      }
    }
  });

  it("keeps one household chat and points every copied message at it", () => {
    expect(byTable.assistant_conversations).toHaveLength(1);
    const chat = byTable.assistant_conversations[0].id;
    expect(byTable.assistant_messages.length).toBeGreaterThan(spec.copies);
    for (const m of byTable.assistant_messages) expect(m.conversation_id).toBe(chat);
  });

  it("shares the first copy's file and moves copies by whole weeks", () => {
    const docs = byTable.documents as Record<string, unknown>[];
    const lease = docs.filter((d) => /^stress~d-lease(~\d+)?$/.test(String(d.id)));
    expect(lease).toHaveLength(spec.copies);
    expect(new Set(lease.map((d) => d.storage_path)).size).toBe(1);
    const tasks = byTable.household_tasks as Record<string, unknown>[];
    const plumber = (k: number) => tasks.find((t) => t.id === (k ? `stress~t-plumber~${k}` : "stress~t-plumber"))!.due_date as string;
    expect(daysBetween(plumber(0), plumber(1))).toBe(copyShiftDays(1));
    expect(daysBetween(plumber(0), plumber(2))).toBe(copyShiftDays(2));
    expect([copyShiftDays(0), copyShiftDays(1), copyShiftDays(2), copyShiftDays(3)]).toEqual([0, -7, 7, -14]);
  });

  it("keeps one lease reminder, which reminders find by its key", () => {
    const lease = (byTable.household_tasks as Record<string, unknown>[]).filter((t) => String(t.template_key).startsWith("lease-reminder:"));
    expect(lease).toHaveLength(1);
  });

  it("never stamps a copy in the future, so phones keep syncing", () => {
    for (const [, rows] of stress) {
      for (const r of rows as Record<string, unknown>[]) {
        if (!/~\d+$/.test(String(r.id))) continue;
        const original = String(r.id).replace(/~\d+$/, "");
        const first = (byTable as Record<string, Record<string, unknown>[]>)[Object.keys(byTable).find((t) => byTable[t].some((x: Record<string, unknown>) => x.id === original))!]?.find((x) => x.id === original);
        expect(r.updated_at, String(r.id)).toEqual(first?.updated_at);
        expect(r.created_at, String(r.id)).toEqual(first?.created_at);
      }
    }
  });

  it("relabels ids inside keys and paths too", () => {
    const ids = new Set(["c-gym", "demo-home"]);
    const row = relabelRow({ key: "cost-reminder:c-gym:contract", path: "demo-home/x.pdf" }, ids, (id) => `stress~${id}~2`) as Record<string, unknown>;
    expect(row).toEqual({ key: "cost-reminder:stress~c-gym~2:contract", path: "stress~demo-home~2/x.pdf" });
  });
});
