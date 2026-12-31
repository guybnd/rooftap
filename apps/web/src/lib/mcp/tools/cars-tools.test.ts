import { describe, expect, it } from "vitest";
import { MCP_TOOL_BY_NAME } from "@homeup/core";
import { fakeAdmin } from "../fake-admin";
import { carsTools } from "./cars-tools";

// HOUP-873: the Cars tools, Guy's reuse rule (a car keeps only name and
// plate; rego and warranty are files with an expiry, the mechanic a contact,
// fuel a Costs line, the oil check a care job) and his security rule (an
// assigned item is named only when this person can see it).

type Row = Record<string, unknown>;
const G = "g1";
const ME = "u1";
const live = { deleted: false };
const on = new Set(["cars", "costs", "insurance", "home-care", "documents", "contacts"]);

const mazda = { id: "c1", group_id: G, name: "Mazda CX-5", plate: "ABC 123", sort_order: 0, created_by: ME, ...live };
const fuel = { id: "ci1", group_id: G, name: "Fuel", category: "transport", amount: 16200, cadence: "monthly", archived: false, ...live };
const oil = { id: "j1", group_id: G, title: "Check the oil", state: "active", next_due: "2099-01-05", every_n: 1, every_unit: "month", season_month: null, ...live };
const theirPolicy = { id: "p2", group_id: G, title: "SECRET policy", private: true, created_by: "u2", ...live };
const myPolicy = { id: "p1", group_id: G, title: "Car insurance", private: false, created_by: ME, ...live };

function setup(extra: Partial<Record<string, Row[]>> = {}, enabled: Set<string> = on) {
  const tables: Record<string, Row[]> = {
    cars: [mazda],
    cost_items: [fuel],
    care_jobs: [oil],
    insurance_policies: [myPolicy, theirPolicy],
    asset_links: [],
    documents: [],
    document_links: [],
    contacts: [],
    contact_links: [],
    ...extra,
  } as Record<string, Row[]>;
  const tools = carsTools({ admin: fakeAdmin(tables), userId: ME, groupId: G, enabled: enabled as never });
  const run = async (name: string, args: Row) => {
    const res = await tools.find((t) => t.name === name)!.handler(args);
    return { res, body: JSON.parse(res.content[0].text) };
  };
  return { tables, run };
}

const link = (id: string, entity_type: string, entity_id: string, link_role: string | null = null) => ({
  id,
  group_id: G,
  asset_type: "car",
  asset_id: "c1",
  entity_type,
  entity_id,
  link_role,
  ...live,
});

describe("cars tools", () => {
  it("registers every tool under the cars module", () => {
    const tools = carsTools({ admin: {} as never, userId: "u", groupId: null, enabled: new Set() });
    expect(tools.map((t) => t.name).sort()).toEqual(["add_car", "assign_to_car", "delete_car", "get_cars", "unassign_from_car", "update_car"]);
    for (const t of tools) expect(MCP_TOOL_BY_NAME[t.name]?.module).toBe("cars");
  });

  it("answers an empty list with no household", async () => {
    const [get] = carsTools({ admin: {} as never, userId: "u", groupId: null, enabled: new Set() });
    const result = await get!.handler({});
    expect(JSON.parse(result.content[0].text)).toEqual({ cars: [] });
  });

  it("lists a car with its rego from a file's expiry, its fuel line and care job, and never someone else's Just me policy", async () => {
    const { body } = await setup({
      asset_links: [link("a1", "cost_item", "ci1", "fuel"), link("a2", "care_job", "j1"), link("a3", "insurance_policy", "p2"), link("a4", "insurance_policy", "p1")],
      documents: [{ id: "d1", group_id: G, title: "Rego paper", filename: "rego.pdf", expiry_date: "2099-01-03", ...live }],
      document_links: [{ id: "dl1", group_id: G, document_id: "d1", entity_type: "car", entity_id: "c1", ...live }],
    }).run("get_cars", {});
    const c = body.cars[0];
    expect(c).toMatchObject({ id: "c1", name: "Mazda CX-5", plate: "ABC 123" });
    expect(c.hero).toMatch(/^Rego in \d+ days$/);
    expect(c.facts.rego).toBe("Jan 3");
    expect(c.cost_lines).toEqual([{ id: "ci1", name: "Fuel", role: "fuel", cents_a_month: 16200 }]);
    expect(c.care_jobs).toEqual([expect.objectContaining({ id: "j1", title: "Check the oil" })]);
    expect(c.policies).toEqual([{ id: "p1", title: "Car insurance" }]);
    expect(c.files).toEqual([{ id: "d1", title: "Rego paper", link: "/documents?open=store%3Ad1", expiry_date: "2099-01-03" }]);
    expect(JSON.stringify(body)).not.toContain("SECRET");
  });

  it("adds a car with only a name and a plate", async () => {
    const { tables, run } = setup();
    const { body } = await run("add_car", { name: "  Toyota Corolla ", plate: " xyz  987 " });
    expect(body.ok).toBe(true);
    const row = tables.cars!.find((r) => r.id === body.id)!;
    expect(row).toMatchObject({ name: "Toyota Corolla", plate: "XYZ 987", group_id: G });
    expect(Object.keys(row).filter((k) => /rego|warranty|expiry|amount|fuel/.test(k))).toEqual([]);
  });

  it("assigns a care job, and a cost line with a role that it then only changes", async () => {
    const { tables, run } = setup();
    await run("assign_to_car", { car_id: "c1", kind: "care_job", item_id: "j1" });
    await run("assign_to_car", { car_id: "c1", kind: "cost_line", item_id: "ci1", role: "fuel" });
    expect(tables.asset_links).toHaveLength(2);
    expect(tables.asset_links![0]).toMatchObject({ asset_type: "car", entity_type: "care_job", entity_id: "j1", link_role: null });
    const again = await run("assign_to_car", { car_id: "c1", kind: "cost_line", item_id: "ci1", role: "service" });
    expect(again.body.already_assigned).toBe(true);
    expect(tables.asset_links).toHaveLength(2);
    expect(tables.asset_links![1]!.link_role).toBe("service");
  });

  it("won't assign someone else's Just me policy, or into a module that is off", async () => {
    const hidden = await setup().run("assign_to_car", { car_id: "c1", kind: "policy", item_id: "p2" });
    expect(hidden.res.isError).toBe(true);
    const off = await setup({}, new Set(["cars"])).run("assign_to_car", { car_id: "c1", kind: "care_job", item_id: "j1" });
    expect(off.res.isError).toBe(true);
  });

  it("unassigns", async () => {
    const { tables, run } = setup({ asset_links: [link("a2", "care_job", "j1")] });
    await run("unassign_from_car", { car_id: "c1", kind: "care_job", item_id: "j1" });
    expect(tables.asset_links![0]!.deleted).toBe(true);
  });
});
