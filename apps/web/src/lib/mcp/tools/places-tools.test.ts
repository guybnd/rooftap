import { describe, expect, it } from "vitest";
import { DEFAULT_TIME_ZONE, MCP_TOOL_BY_NAME } from "@homeup/core";
import { todayIn } from "@/lib/person-time-zone";
import { fakeAdmin } from "../fake-admin";
import { placesTools } from "./places-tools";

// HOUP-836: the Places tools, Guy's reuse rule (a place keeps only name,
// country and role; its money is Costs lines) and his security rule (an
// assigned item is named only when this person can see it).

type Row = Record<string, unknown>;
const G = "g1";
const ME = "u1";
const live = { deleted: false };
const on = new Set(["places", "costs", "household", "insurance", "documents", "contacts"]);
// The tool counts days in the person's time zone, and this person has the default one.
const thisMonth = todayIn(DEFAULT_TIME_ZONE).slice(0, 7);

const flat = { id: "pl1", group_id: G, name: "Tel Aviv flat", country: "IL", role: "we_are_paid", sort_order: 0, created_by: ME, ...live };
const rent = { id: "ci1", group_id: G, name: "Flat rent", category: "income", amount: 400000, cadence: "monthly", archived: false, ...live };
const task = { id: "t1", group_id: G, title: "Renew the lease", private: false, assigned_to: null, done: false, ...live };
const theirTask = { id: "t2", group_id: G, title: "SECRET task", private: true, assigned_to: "u2", done: false, ...live };
const theirPolicy = { id: "p2", group_id: G, title: "SECRET policy", private: true, created_by: "u2", ...live };

function setup(extra: Partial<Record<string, Row[]>> = {}, enabled: Set<string> = on) {
  const tables: Record<string, Row[]> = {
    places: [flat],
    cost_items: [rent],
    household_tasks: [task, theirTask],
    insurance_policies: [theirPolicy],
    asset_links: [],
    place_rent_months: [],
    document_links: [],
    contact_links: [],
    ...extra,
  } as Record<string, Row[]>;
  const tools = placesTools({ admin: fakeAdmin(tables), userId: ME, groupId: G, enabled: enabled as never });
  const run = async (name: string, args: Row) => {
    const res = await tools.find((t) => t.name === name)!.handler(args);
    return { res, body: JSON.parse(res.content[0].text) };
  };
  return { tables, run };
}

const link = (id: string, entity_type: string, entity_id: string, link_role: string | null = null) => ({
  id,
  group_id: G,
  asset_type: "place",
  asset_id: "pl1",
  entity_type,
  entity_id,
  link_role,
  ...live,
});

describe("places tools", () => {
  it("registers every tool under the places module", () => {
    const tools = placesTools({ admin: {} as never, userId: "u", groupId: null, enabled: new Set() });
    expect(tools.map((t) => t.name).sort()).toEqual(["add_place", "assign_to_place", "delete_place", "get_places", "log_rent", "unassign_from_place", "update_place"]);
    for (const t of tools) expect(MCP_TOOL_BY_NAME[t.name]?.module).toBe("places");
  });

  it("answers an empty list with no household", async () => {
    const [get] = placesTools({ admin: {} as never, userId: "u", groupId: null, enabled: new Set() });
    const result = await get!.handler({});
    expect(JSON.parse(result.content[0].text)).toEqual({ places: [] });
  });

  it("lists a place with its rent line, to-dos and rent months, and never someone else's Just me item", async () => {
    const { body } = await setup({
      asset_links: [link("a1", "cost_item", "ci1", "rent"), link("a2", "household_task", "t1"), link("a3", "household_task", "t2"), link("a4", "insurance_policy", "p2")],
      place_rent_months: [{ id: "r1", group_id: G, place_id: "pl1", month: `${thisMonth}-01`, status: "late", came_in_on: `${thisMonth}-09`, ...live }],
    }).run("get_places", {});
    const p = body.places[0];
    expect(p).toMatchObject({ id: "pl1", name: "Tel Aviv flat", role: "we_are_paid", rent_cents_a_month: 400000 });
    expect(p.cost_lines).toEqual([{ id: "ci1", name: "Flat rent", role: "rent", cents_a_month: 400000 }]);
    expect(p.todos).toEqual([{ id: "t1", title: "Renew the lease" }]);
    expect(p.policies).toBeUndefined();
    expect(p.rent.at(-1)).toEqual({ month: thisMonth, state: "late", came_in_on: `${thisMonth}-09` });
    expect(JSON.stringify(body)).not.toContain("SECRET");
    expect(JSON.stringify(p.rent)).not.toContain("cents");
  });

  it("adds a place with only its own three fields", async () => {
    const { tables, run } = setup();
    const { body } = await run("add_place", { name: "  Sydney unit ", role: "we_pay", country: "au" });
    expect(body.ok).toBe(true);
    const row = tables.places!.find((r) => r.id === body.id)!;
    expect(row).toMatchObject({ name: "Sydney unit", role: "we_pay", country: "AU", group_id: G });
    expect(Object.keys(row).filter((k) => /rent|amount|currency/.test(k))).toEqual([]);
  });

  it("assigns a cost line with a role, then only changes the role", async () => {
    const { tables, run } = setup();
    await run("assign_to_place", { place_id: "pl1", kind: "cost_line", item_id: "ci1", role: "rent" });
    expect(tables.asset_links).toHaveLength(1);
    expect(tables.asset_links![0]).toMatchObject({ entity_type: "cost_item", entity_id: "ci1", link_role: "rent" });
    const again = await run("assign_to_place", { place_id: "pl1", kind: "cost_line", item_id: "ci1", role: "mortgage" });
    expect(again.body.already_assigned).toBe(true);
    expect(tables.asset_links).toHaveLength(1);
    expect(tables.asset_links![0]!.link_role).toBe("mortgage");
  });

  it("won't assign someone else's Just me to-do, or into a module that is off", async () => {
    const hidden = await setup().run("assign_to_place", { place_id: "pl1", kind: "todo", item_id: "t2" });
    expect(hidden.res.isError).toBe(true);
    expect(hidden.body.error ?? hidden.res.content[0].text).toContain("not found");
    const off = await setup({}, new Set(["places"])).run("assign_to_place", { place_id: "pl1", kind: "policy", item_id: "p2" });
    expect(off.res.isError).toBe(true);
  });

  it("unassigns", async () => {
    const { tables, run } = setup({ asset_links: [link("a2", "household_task", "t1")] });
    await run("unassign_from_place", { place_id: "pl1", kind: "todo", item_id: "t1" });
    expect(tables.asset_links![0]!.deleted).toBe(true);
  });

  it("logs a month in, late or missing, with no amount", async () => {
    const { tables, run } = setup();
    await run("log_rent", { place_id: "pl1", month: "2026-11", status: "in", came_in_on: "2026-11-01" });
    expect(tables.place_rent_months).toHaveLength(1);
    expect(tables.place_rent_months![0]).toMatchObject({ month: "2026-11-01", status: "in", came_in_on: "2026-11-01" });
    await run("log_rent", { place_id: "pl1", month: "2026-11", status: "late", came_in_on: "2026-11-09" });
    expect(tables.place_rent_months).toHaveLength(1);
    expect(tables.place_rent_months![0]).toMatchObject({ status: "late", came_in_on: "2026-11-09" });
    await run("log_rent", { place_id: "pl1", month: "2026-11", status: "missing" });
    expect(tables.place_rent_months![0]!.deleted).toBe(true);
  });
});
