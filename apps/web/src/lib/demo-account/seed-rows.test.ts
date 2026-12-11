import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { dateIn, daysBetween, demoUuid, toDbValue } from "./seed-rows";
import { clearOthers, demoConfig, demoPasswordWorks, isDemoUser, DEMO_GROUP_ID, DEMO_USER_IDS, passwordMark, personUpdate } from "./reset";
import { demoPdf } from "./demo-pdf";
import { recipeSteps, recipeTimerCount } from "@homeup/core";
import { recipes } from "../../../landing-static/demo/fixtures";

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
