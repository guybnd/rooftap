import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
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
const enabled = new Set(["insurance", "costs"]) as never;

function policy(over: Partial<InsurancePolicy>): InsurancePolicy {
  return { ...buildPolicy({ id: crypto.randomUUID(), groupId: G, kind: "car", createdBy: ME, inCosts: true, remind: true }), ...over };
}

function setup(policies: InsurancePolicy[]) {
  const tables: Record<string, Record<string, unknown>[]> = {
    // An AUD household: no explicit currency, so the region's.
    groups: [{ id: G, region: "AU", currency: null }],
    group_members: [
      { group_id: G, user_id: ME },
      { group_id: G, user_id: "u2" },
    ],
    cost_items: [
      { id: "line-aia", group_id: G, name: "AIA payments", provider: "AIA AUSTRALIA", amount: 21632, cadence: "fortnightly", archived: false, deleted: false },
      { id: "line-old", group_id: G, name: "Old cover", provider: "Kestrel", amount: 5000, cadence: "monthly", archived: true, deleted: false },
    ],
    insurance_policies: policies as unknown as Record<string, unknown>[],
  };
  const tools = insuranceTools({ admin: fakeAdmin(tables), userId: ME, groupId: G, enabled });
  // Arguments go through the tool's own schema first, as the MCP server does.
  const run = async (name: string, args: Record<string, unknown>) => {
    const t = tools.find((x) => x.name === name)!;
    const parsed = z.object(t.inputSchema ?? {}).parse(args);
    const result = await t.handler(parsed as never);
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

  it("a renewal in another currency asks for the new amount in Costs", async () => {
    const life = policy({ title: "Life", country: "IL", currency: "ILS", premium_cents: 100000, renewal_premium_cents: 150000, costs_cents: 42000, renews_on: "2027-03-01" });
    const { tables, run } = setup([life]);
    const row = () => tables.insurance_policies.find((p) => p.id === life.id)!;
    expect(await run("update_insurance_policy", { policy_id: life.id, action: "renew" })).toEqual({ error: expect.stringContaining("pass costs_cents in AUD") });
    expect(row()).toMatchObject({ renews_on: "2027-03-01", premium_cents: 100000, costs_cents: 42000 });
    expect((await run("update_insurance_policy", { policy_id: life.id, action: "renew", costs_cents: 63000 })).ok).toBe(true);
    expect(row()).toMatchObject({ renews_on: "2028-03-01", premium_cents: 150000, costs_cents: 63000 });
    // The new price in the same call is a new price too.
    expect(await run("update_insurance_policy", { policy_id: life.id, action: "renew", premium_cents: 170000 })).toEqual({ error: expect.stringContaining("pass costs_cents") });
    expect((await run("update_insurance_policy", { policy_id: life.id, action: "renew", premium_cents: 150000 })).ok).toBe(true);
    expect(row()).toMatchObject({ renews_on: "2029-03-01", costs_cents: 63000 });
  });

  it("takes covered_user_ids as a list or as text, and only household members", async () => {
    const { tables, run } = setup([]);
    const added = await run("add_insurance_policy", { kind: "health", title: "Health", covered_user_ids: '["u1","u2"]' });
    expect(tables.insurance_policies.find((p) => p.id === added.id)!.covered_user_ids).toEqual(["u1", "u2"]);
    const listed = await run("add_insurance_policy", { kind: "life", title: "Life", covered_user_ids: ["u1"] });
    expect(listed.ok).toBe(true);
    const outsider = await run("update_insurance_policy", { policy_id: added.id, covered_user_ids: ["u1", "stranger"] });
    expect(outsider).toEqual({ error: expect.stringContaining("household members") });
  });

  it("adopts an existing Costs line, and leaves it alone on cancel unless asked", async () => {
    const { tables, run } = setup([]);
    const read0 = await run("add_insurance_policy", { kind: "life", title: "Life", provider: "AIA", premium_cents: 21632, premium_period: "fortnight", in_costs: false });
    const offer = await run("get_insurance_policies", { policy_id: read0.id });
    expect(offer.adoptable_cost_lines).toEqual([
      { id: "line-aia", name: "AIA payments", provider: "AIA AUSTRALIA", amount_cents: 21632, cadence: "fortnightly", looks_like_this_policy: true },
    ]);

    const adopted = await run("update_insurance_policy", { policy_id: read0.id, cost_item_id: "line-aia" });
    expect(adopted.ok).toBe(true);
    expect(tables.insurance_policies.find((p) => p.id === read0.id)).toMatchObject({ cost_item_id: "line-aia", cost_item_adopted: true, in_costs: true });

    // Another policy can't take the same line, nor an archived one.
    expect(await run("add_insurance_policy", { kind: "life", title: "Two", cost_item_id: "line-aia" })).toEqual({ error: expect.stringContaining("Another policy") });
    expect(await run("add_insurance_policy", { kind: "life", title: "Three", cost_item_id: "line-old" })).toEqual({ error: expect.stringContaining("archived") });

    await run("update_insurance_policy", { policy_id: read0.id, status: "cancelled" });
    expect(tables.cost_items.find((c) => c.id === "line-aia")!.archived).toBe(false);
    await run("update_insurance_policy", { policy_id: read0.id, status: "cancelled", archive_cost_line: true });
    expect(tables.cost_items.find((c) => c.id === "line-aia")!.archived).toBe(true);
  });

  it("leaves the period out of a policy with no premium", async () => {
    const gone = policy({ title: "Old", status: "cancelled", premium_cents: null, premium_period: "month" });
    const { run } = setup([gone]);
    const read = await run("get_insurance_policies", {});
    expect(read.cancelled[0].premium_period).toBeUndefined();
  });
});
