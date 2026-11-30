import { describe, expect, it, vi } from "vitest";
import { MCP_TOOL_BY_NAME, buildPolicy, type InsurancePolicy } from "@homeup/core";
import { fakeAdmin } from "../fake-admin";
import { insuranceTools } from "./insurance-tools";

// On the server, Next turns the 'use client' household-currency store into
// client references that throw when called. The tools must never reach it:
// they read the household's currency from its row (PR #751 regressed this).
vi.mock("../../../../../../packages/core/src/currency", async (original) => {
  const actual = await original<Record<string, unknown>>();
  const onClient = (name: string) => () => {
    throw new Error(`Attempted to call ${name}() from the server but ${name} is on the client.`);
  };
  return { ...actual, getHouseholdCurrency: onClient("getHouseholdCurrency"), useHouseholdCurrency: onClient("useHouseholdCurrency") };
});

const G = "g1";
const ME = "u1";
const enabled = new Set(["insurance"]) as never;

function policy(over: Partial<InsurancePolicy>): InsurancePolicy {
  return { ...buildPolicy({ id: crypto.randomUUID(), groupId: G, kind: "car", createdBy: ME, inCosts: true, remind: true }), ...over };
}

function setup(policies: InsurancePolicy[]) {
  const tables: Record<string, Record<string, unknown>[]> = {
    // An AUD household: no explicit currency, so the region's.
    groups: [{ id: G, region: "AU", currency: null }],
    group_members: [{ group_id: G, user_id: ME }],
    insurance_policies: policies as unknown as Record<string, unknown>[],
  };
  const tools = insuranceTools({ admin: fakeAdmin(tables), userId: ME, groupId: G, enabled });
  const run = async (name: string, args: Record<string, unknown>) => {
    const t = tools.find((x) => x.name === name)!;
    const result = await t.handler(args as never);
    return JSON.parse(result.content[0].text);
  };
  return { tables, run };
}

describe("insurance tools", () => {
  it("registers every tool under the insurance module", () => {
    const tools = insuranceTools({ admin: {} as never, userId: "u", groupId: null, enabled: new Set() });
    expect(tools.map((t) => t.name).sort()).toEqual(["add_insurance_policy", "get_insurance_policies", "log_insurance_quote", "update_insurance_policy"]);
    for (const t of tools) expect(MCP_TOOL_BY_NAME[t.name]?.module).toBe("insurance");
  });

  it("answers an empty list with no household", async () => {
    const [get] = insuranceTools({ admin: {} as never, userId: "u", groupId: null, enabled: new Set() });
    const result = await get.handler({});
    expect(JSON.parse(result.content[0].text)).toEqual({ policies: [] });
  });

  it("keeps an AUD household's ILS policy apart, without the client-only currency store", async () => {
    const car = policy({ title: "Car", premium_cents: 112000, premium_period: "year", renews_on: "2027-01-10" });
    const life = policy({ kind: "mortgage_life", title: "Mortgage life", country: "IL", currency: "ILS", premium_cents: 12000, premium_period: "month", renews_on: "2027-03-01" });
    const { tables, run } = setup([car, life]);

    const read = await run("get_insurance_policies", {});
    expect(read.year_totals).toEqual([
      { currency: "AUD", cents: 112000 },
      { currency: "ILS", cents: 144000 },
    ]);
    expect(read.year_total_cents).toBe(112000);
    const byTitle = Object.fromEntries(read.policies.map((p: { title: string; premium: string }) => [p.title, p.premium]));
    expect(byTitle).toEqual({ Car: "$1,120 a year", "Mortgage life": "₪120 a month" });

    const added = await run("add_insurance_policy", { kind: "home", title: "Flat in Haifa", country: "IL", premium_cents: 300000, costs_cents: 130000 });
    expect(added.ok).toBe(true);
    const flat = tables.insurance_policies.find((p) => p.id === added.id)!;
    expect(flat).toMatchObject({ country: "IL", currency: "ILS", costs_cents: 130000 });

    const home = await run("add_insurance_policy", { kind: "contents", title: "Contents", country: "au", premium_cents: 50000 });
    expect(tables.insurance_policies.find((p) => p.id === home.id)).toMatchObject({ country: null, currency: null });

    const moved = await run("update_insurance_policy", { policy_id: car.id, country: "IL" });
    expect(moved.ok).toBe(true);
    expect(tables.insurance_policies.find((p) => p.id === car.id)).toMatchObject({ country: "IL", currency: "ILS" });

    const after = await run("get_insurance_policies", {});
    expect(after.year_totals).toEqual([
      { currency: "AUD", cents: 50000 },
      { currency: "ILS", cents: 112000 + 144000 + 300000 },
    ]);
  });
});
