import { describe, expect, it } from "vitest";
import { dateIn, daysBetween, demoUuid, toDbValue } from "./seed-rows";
import { demoConfig, isDemoUser, DEMO_USER_IDS } from "./reset";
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
