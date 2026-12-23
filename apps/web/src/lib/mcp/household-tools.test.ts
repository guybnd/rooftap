import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));
vi.mock("@/lib/member-names", () => ({ memberNames: vi.fn(async () => new Map([["u2", "Noa"]])) }));

import { MCP_TOOLS } from "@/lib/mcp-tools";
import { costCategoryFrom, householdTools } from "./household-tools";
import type { createAdminClient } from "@/lib/supabase/admin";
import { fakeAdmin } from "./fake-admin";
import { DEFAULT_TIME_ZONE, groceryAisleFor } from "@homeup/core";
import { todayIn } from "@/lib/person-time-zone";

const ctx = {
  admin: {} as ReturnType<typeof createAdminClient>,
  userId: "u1",
  groupId: null,
  enabled: new Set(MCP_TOOLS.map((t) => t.module)),
};

describe("householdTools", () => {
  it("lists exactly the tools in MCP_TOOLS, once each", () => {
    const names = householdTools(ctx).map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    expect([...names].sort()).toEqual(MCP_TOOLS.map((t) => t.name).sort());
  });

  it("gives every tool a description and every write tool an input schema", () => {
    const writes = new Set(MCP_TOOLS.filter((t) => t.kind === "write").map((t) => t.name));
    for (const t of householdTools(ctx)) {
      expect(t.description.length).toBeGreaterThan(0);
      if (writes.has(t.name)) expect(t.inputSchema).toBeDefined();
    }
  });

  it("refuses writes without a household", async () => {
    const create = householdTools(ctx).find((t) => t.name === "create_task")!;
    const result = await create.handler({ title: "x" });
    expect(result.isError).toBe(true);
  });
});

type Row = Record<string, unknown>;

const run = async (tables: Record<string, Row[]>, name: string, args: Row, enabled = ctx.enabled) => {
  const t = householdTools({ ...ctx, admin: fakeAdmin(tables), groupId: "g1", enabled }).find((x) => x.name === name)!;
  const res = await t.handler(args);
  return { res, body: JSON.parse(res.content[0].text) };
};

describe("recipe tools", () => {
  const base = () => ({
    recipes: [
      { id: "r1", group_id: "g1", title: "Lasagna", cuisines: ["Italian"], method: "baking", instructions: "Boil\nLayer", draft: false, deleted: false },
      { id: "r2", group_id: "g2", title: "Other house soup", cuisines: [], method: null, instructions: null, draft: false, deleted: false },
    ],
    recipe_ingredients: [
      { id: "i1", recipe_id: "r1", group_id: "g1", name: "250 g mince", item_name: "mince", quantity: 250, unit: "g", position: 0, deleted: false },
      { id: "i2", recipe_id: "r1", group_id: "g1", name: "lasagna sheets", item_name: null, quantity: null, unit: null, position: 1, deleted: false },
      { id: "i3", recipe_id: "r1", group_id: "g1", name: "milk", item_name: null, quantity: 1, unit: "l", position: 2, deleted: false },
    ],
    grocery_items: [
      { id: "g-milk", group_id: "g1", name: "Milk", status: "have", private: false, assigned_to: null, deleted: false },
      { id: "g-mince", group_id: "g1", name: "mince", status: "needed", private: false, assigned_to: null, deleted: false },
    ],
  });

  it("finds this household's recipes by ingredient, never another's", async () => {
    const { body } = await run(base(), "get_recipes", { query: "mince" });
    expect(body.map((r: Row) => r.title)).toEqual(["Lasagna"]);
    const { body: all } = await run(base(), "get_recipes", {});
    expect(all).toHaveLength(1);
  });

  it("returns one recipe in full with its steps", async () => {
    const { body } = await run(base(), "get_recipes", { recipe_id: "r1" });
    expect(body.steps).toEqual(["Boil", "Layer"]);
    expect(body.ingredients[0]).toEqual({ name: "250 g mince", quantity: 250, unit: "g" });
  });

  it("adds only the missing ingredients to the grocery list", async () => {
    const tables = base();
    const { body } = await run(tables, "add_recipe_to_groceries", { recipe_id: "r1" });
    expect(body.added).toEqual(["lasagna sheets"]);
    expect(body.skipped.map((s: Row) => s.reason)).toEqual(["already on the list", "in stock"]);
    const added = tables.grocery_items.find((g) => g.name === "lasagna sheets")!;
    expect(added).toMatchObject({ status: "needed", recipe_note: "for Lasagna", recipe_source_id: "r1", group_id: "g1" });
  });

  it("leaves staples off the list and follows a taught name", async () => {
    const tables = base();
    (tables.recipe_ingredients as Row[]).push(
      { id: "i9", recipe_id: "r1", group_id: "g1", name: "sea salt", item_name: "Salt", quantity: null, unit: null, position: 8, deleted: false },
      { id: "i10", recipe_id: "r1", group_id: "g1", name: "2 cups arborio rice", item_name: "arborio rice", quantity: 2, unit: "cup", position: 9, deleted: false },
    );
    (tables as Record<string, Row[]>).ingredient_aliases = [
      { id: "a1", group_id: "g1", alias: "arborio rice", item_name: "Risotto rice", deleted: false, updated_at: "2026-10-23T00:00:00Z" },
    ];
    const { body } = await run(tables, "add_recipe_to_groceries", { recipe_id: "r1" });
    expect(body.added).toEqual(["lasagna sheets", "Risotto rice"]);
    expect(body.skipped).toContainEqual({ name: "Salt", reason: "staple" });
  });

  it("puts an ingredient named twice on the list once, with both amounts", async () => {
    const tables = base();
    (tables.recipe_ingredients as Row[]).push(
      { id: "i7", recipe_id: "r1", group_id: "g1", name: "garlic clove", item_name: "garlic", quantity: 2, unit: null, position: 7, deleted: false },
      { id: "i8", recipe_id: "r1", group_id: "g1", name: "garlic, crushed", item_name: "Garlic", quantity: 1, unit: null, position: 8, deleted: false },
    );
    const { body } = await run(tables, "add_recipe_to_groceries", { recipe_id: "r1", include_stocked: true });
    expect(body.added).toEqual(["lasagna sheets", "Milk", "garlic"]);
    expect(tables.grocery_items.filter((g) => /garlic/i.test(String(g.name)))).toMatchObject([{ quantity: 3, aisle: groceryAisleFor("garlic") }]);
    expect(body.items.map((i: Row) => i.outcome)).toEqual(["added", "back_on_list", "added"]);
    expect(body.items[1].was).toEqual({ status: "have" });
  });

  it("refuses a recipe from another household", async () => {
    const { res } = await run(base(), "add_recipe_to_groceries", { recipe_id: "r2" });
    expect(res.isError).toBe(true);
  });
});

describe("meal plan tools", () => {
  const today = todayIn(DEFAULT_TIME_ZONE);
  const base = () => ({
    recipes: [
      { id: "r1", group_id: "g1", title: "Lasagna", cuisines: [], prep_minutes: 20, cook_minutes: 40, draft: false, deleted: false },
      { id: "r2", group_id: "g2", title: "Other house soup", cuisines: [], draft: false, deleted: false },
      { id: "r3", group_id: "g1", title: "Garlic bread", cuisines: [], prep_minutes: 5, cook_minutes: 10, draft: false, deleted: false },
    ],
    recipe_ingredients: [
      { id: "i1", recipe_id: "r1", group_id: "g1", name: "mince", item_name: null, position: 0, deleted: false },
      { id: "i2", recipe_id: "r1", group_id: "g1", name: "lasagna sheets", item_name: null, position: 1, deleted: false },
    ],
    grocery_items: [{ id: "g-mince", group_id: "g1", name: "mince", status: "needed", private: false, assigned_to: null, deleted: false }],
    group_members: [{ group_id: "g1", user_id: "u2" }],
    meal_plan_entries: [] as Row[],
  });

  it("plans a night, then edits the same row instead of adding another", async () => {
    const tables = base();
    const first = await run(tables, "set_meal", { date: today, recipe_id: "r1", cook_user_id: "u2" });
    expect(first.res.isError).toBeFalsy();
    expect(tables.meal_plan_entries).toHaveLength(1);
    expect(tables.meal_plan_entries[0]).toMatchObject({ group_id: "g1", date: today, slot: "dinner", recipe_id: "r1", cook_user_id: "u2" });
    await run(tables, "set_meal", { date: today, label: "Out" });
    expect(tables.meal_plan_entries).toHaveLength(1);
    expect(tables.meal_plan_entries[0]).toMatchObject({ recipe_id: null, label: "Out", cook_user_id: "u2" });
    await run(tables, "set_meal", { date: today, clear: true });
    expect(tables.meal_plan_entries[0].deleted).toBe(true);
  });

  it("refuses another household's recipe and a cook from outside the household", async () => {
    expect((await run(base(), "set_meal", { date: today, recipe_id: "r2" })).res.isError).toBe(true);
    expect((await run(base(), "set_meal", { date: today, recipe_id: "r1", cook_user_id: "stranger" })).res.isError).toBe(true);
  });

  it("reads the week with tonight's recipe and what is still missing", async () => {
    const tables = base();
    await run(tables, "set_meal", { date: today, recipe_id: "r1" });
    const { body } = await run(tables, "get_meal_plan", {});
    expect(body.today).toBe(today);
    expect(body.nights).toHaveLength(7);
    expect(body.nights.find((n: Row) => n.date === today)).toMatchObject({
      dishes: [{ recipe_id: "r1", title: "Lasagna", role: "main", minutes: 60 }],
      to_buy: 1,
    });
    expect(body.missing).toEqual([{ name: "lasagna sheets", recipe_id: "r1" }]);
    expect(body.already_on_list).toBe(1);
  });

  it("adds a side, swaps the main, and takes a dish off", async () => {
    const tables = base();
    await run(tables, "set_meal", { date: today, recipe_id: "r1", cook_user_id: "u2" });
    await run(tables, "set_meal", { date: today, recipe_id: "r3", add: true });
    const live = () => tables.meal_plan_entries.filter((e) => !e.deleted);
    expect(live()).toHaveLength(2);
    expect(live().find((e) => e.recipe_id === "r3")).toMatchObject({ role: "side", position: 1, cook_user_id: "u2" });
    let { body } = await run(tables, "get_meal_plan", {});
    expect(body.nights.find((n: Row) => n.date === today).dishes.map((d: Row) => [d.title, d.role])).toEqual([
      ["Lasagna", "main"],
      ["Garlic bread", "side"],
    ]);
    await run(tables, "set_meal", { date: today, remove_recipe_id: "r1" });
    expect(live()).toHaveLength(1);
    expect(live()[0]).toMatchObject({ recipe_id: "r3", role: "main" });
    await run(tables, "set_meal", { date: today, recipe_id: "r1", add: true, role: "main" });
    await run(tables, "set_meal", { date: today, recipe_id: "r3", role: "side" });
    ({ body } = await run(tables, "get_meal_plan", {}));
    expect(body.nights.find((n: Row) => n.date === today).dishes.map((d: Row) => d.title)).toEqual(["Lasagna", "Garlic bread"]);
  });

  it("is off with Recipes off", async () => {
    const { res } = await run(base(), "get_meal_plan", {}, new Set(["meals", "groceries"] as const));
    expect(res.isError).toBe(true);
  });
});

describe("checklist tools", () => {
  const base = () => ({
    checklists: [{ id: "c1", group_id: "g1", title: "Packing", type: "plain", completed_at: null, linked_task_id: "t1", log_costs: false, deleted: false }],
    checklist_task_items: [
      { id: "a", checklist_id: "c1", group_id: "g1", label: "Passports", is_done: true, order: 0, cost_cents: null, linked_cost_item_id: null, deleted: false },
      { id: "b", checklist_id: "c1", group_id: "g1", label: "Chargers", is_done: false, order: 1, cost_cents: null, linked_cost_item_id: null, deleted: false },
    ],
    household_tasks: [{ id: "t1", group_id: "g1", done: false, completed_at: null }],
  });

  it("ticking the last item completes the list and its to-do", async () => {
    const tables = base();
    const { body } = await run(tables, "check_checklist_item", { item_id: "b" });
    expect(body.checklist_complete).toBe(true);
    expect(tables.checklist_task_items[1]).toMatchObject({ is_done: true, checked_by: "u1" });
    expect(tables.checklists[0].completed_at).toBeTruthy();
    expect(tables.household_tasks[0].done).toBe(true);
  });

  it("adding an item appends it and reopens a finished list", async () => {
    const tables = base();
    tables.checklists[0].completed_at = "2026-10-20T00:00:00Z" as never;
    await run(tables, "add_checklist_item", { checklist_id: "c1", label: "Snacks" });
    expect(tables.checklist_task_items[2]).toMatchObject({ label: "Snacks", order: 2, is_done: false });
    expect(tables.checklists[0].completed_at).toBeNull();
  });

  it("finishing a repeating to-do through its list makes the next one with a fresh list, and unticking takes both back", async () => {
    const tables = base();
    tables.household_tasks = [
      { id: "t1", group_id: "g1", title: "Packing", due_date: "2099-01-01", recurrence_days: 7, linked_checklist_id: "c1", private: false, assigned_to: "u1", assignees: ["u1", "u2"], done: false, completed_at: null, deleted: false } as never,
    ];
    await run(tables, "check_checklist_item", { item_id: "b" });
    const next = tables.household_tasks[1] as Row;
    expect(next).toMatchObject({ due_date: "2099-01-08", assignees: ["u1", "u2"], done: false });
    const copied = (tables.checklist_task_items as Row[]).filter((i) => i.checklist_id === next.linked_checklist_id);
    expect(copied.map((i) => [i.label, i.is_done])).toEqual([["Passports", false], ["Chargers", false]]);

    await run(tables, "check_checklist_item", { item_id: "b", done: false });
    expect(tables.household_tasks[0]).toMatchObject({ done: false, completed_by: null });
    expect(tables.household_tasks[1]).toMatchObject({ deleted: true });
    await run(tables, "check_checklist_item", { item_id: "b" });
    expect(tables.household_tasks).toHaveLength(2);
    expect(tables.household_tasks[1]).toMatchObject({ deleted: false, done: false });
  });

  it("lists open checklists with their items", async () => {
    const { body } = await run(base(), "get_checklists", {});
    expect(body[0].items.map((i: Row) => i.label)).toEqual(["Passports", "Chargers"]);
  });
});

describe("task tools", () => {
  const bins = (over: Row = {}) => ({
    id: "t1",
    group_id: "g1",
    title: "Put the bins out",
    due_date: "2026-10-20",
    due_time: null,
    offset_days: null,
    recurrence_days: 7,
    done: false,
    completed_at: null,
    assigned_to: "u1",
    private: false,
    template_key: null,
    notes: null,
    sort_order: 0,
    priority: "medium",
    deleted: false,
    ...over,
  });

  it("makes a to-do only for you private in your own chat, and shared in the household chat", async () => {
    const own: Record<string, Row[]> = { household_tasks: [] };
    await run(own, "create_task", { title: "Renew passport" });
    expect(own.household_tasks[0]).toMatchObject({ private: true, assigned_to: "u1" });

    const forSam: Record<string, Row[]> = { household_tasks: [], group_members: [{ group_id: "g1", user_id: "u2" }] };
    await run(forSam, "create_task", { title: "Bins", assignee_user_ids: ["u2"] });
    expect(forSam.household_tasks[0]).toMatchObject({ private: false });

    const asked: Record<string, Row[]> = { household_tasks: [] };
    await run(asked, "create_task", { title: "Bins", private: false });
    expect(asked.household_tasks[0]).toMatchObject({ private: false });

    const shared: Record<string, Row[]> = { household_tasks: [] };
    const t = householdTools({ ...ctx, admin: fakeAdmin(shared), groupId: "g1", shared: true }).find((x) => x.name === "create_task")!;
    await t.handler({ title: "Bins" });
    expect(shared.household_tasks[0]).toMatchObject({ private: false });
  });

  it("\"make it private\" makes a to-do or a grocery the asker's own, as the Just me switch does", async () => {
    const tables: Record<string, Row[]> = {
      household_tasks: [bins({ assigned_to: "u2", assignees: ["u2", "u1"] })],
      grocery_items: [{ id: "c", group_id: "g1", name: "Chocolate", status: "needed", private: false, assigned_to: null, deleted: false }],
      group_members: [{ group_id: "g1", user_id: "u1" }, { group_id: "g1", user_id: "u2" }],
    };
    const mine = { private: true, assigned_to: "u1" };
    await run(tables, "update_task", { task_id: "t1", private: true });
    expect(tables.household_tasks[0]).toMatchObject({ ...mine, assignees: ["u1"] });
    await run(tables, "update_grocery_item", { grocery_item_id: "c", private: true });
    expect(tables.grocery_items[0]).toMatchObject(mine);
    // Naming the person themselves is the same ask; naming anyone else is not.
    expect((await run(tables, "update_task", { task_id: "t1", private: true, assignee_user_ids: ["u1"] })).body.error).toBeUndefined();
    expect((await run(tables, "update_task", { task_id: "t1", assignee_user_ids: ["u2"] })).body.error).toMatch(/only for you/);
    expect(tables.household_tasks[0]).toMatchObject(mine);
  });

  it("creates a repeating to-do", async () => {
    const tables: Record<string, Row[]> = { household_tasks: [] };
    await run(tables, "create_task", { title: "Bins", due_date: "2026-10-27", repeat_every_days: 7 });
    expect(tables.household_tasks[0]).toMatchObject({ title: "Bins", recurrence_days: 7 });
  });

  it("sets and stops a repeat on update", async () => {
    const tables: Record<string, Row[]> = { household_tasks: [bins({ recurrence_days: null })] };
    await run(tables, "update_task", { task_id: "t1", repeat_every_days: 14 });
    expect(tables.household_tasks[0].recurrence_days).toBe(14);
    await run(tables, "update_task", { task_id: "t1", repeat_every_days: null });
    expect(tables.household_tasks[0].recurrence_days).toBeNull();
  });

  it("creates a to-do on the 1st of every month", async () => {
    const tables: Record<string, Row[]> = { household_tasks: [] };
    const { body } = await run(tables, "create_task", {
      title: "Send out invoice",
      due_date: "2026-10-29",
      repeat_rule: "RRULE:FREQ=MONTHLY;BYMONTHDAY=1",
    });
    // The due date moves to the first day the rule falls on.
    expect(tables.household_tasks[0]).toMatchObject({
      due_date: "2026-11-01",
      repeat_rule: "FREQ=MONTHLY;BYMONTHDAY=1",
      recurrence_days: 30,
    });
    expect(body.repeats).toBe("Monthly on the 1st");
  });

  it("fills a bare rule from the due date and refuses one it can't read", async () => {
    const tables: Record<string, Row[]> = { household_tasks: [] };
    await run(tables, "create_task", { title: "Rent", due_date: "2026-11-01", repeat_rule: "FREQ=MONTHLY;BYDAY=1SU" });
    expect(tables.household_tasks[0]).toMatchObject({ due_date: "2026-11-01", repeat_rule: "FREQ=MONTHLY;BYDAY=1SU" });
    const { res } = await run(tables, "create_task", { title: "x", repeat_rule: "FREQ=HOURLY" });
    expect(res.isError).toBe(true);
    expect(tables.household_tasks).toHaveLength(1);
  });

  it("sets a rule on update, then a day count clears it", async () => {
    const tables: Record<string, Row[]> = { household_tasks: [bins({ due_date: "2026-11-02" })] };
    await run(tables, "update_task", { task_id: "t1", repeat_rule: "FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TH" });
    expect(tables.household_tasks[0]).toMatchObject({ repeat_rule: "FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TH", due_date: "2026-11-02" });
    const listed = await run(tables, "get_tasks", {});
    expect(listed.body[0].repeats).toBe("Fortnightly on Mon, Thu");
    await run(tables, "update_task", { task_id: "t1", repeat_every_days: 3 });
    expect(tables.household_tasks[0]).toMatchObject({ repeat_rule: null, recurrence_days: 3 });
    await run(tables, "update_task", { task_id: "t1", repeat_rule: null });
    expect(tables.household_tasks[0]).toMatchObject({ repeat_rule: null, recurrence_days: null });
  });

  it("ticking off a ruled to-do makes the next one on its rule", async () => {
    const tables: Record<string, Row[]> = {
      household_tasks: [bins({ due_date: "2026-11-01", recurrence_days: 30, repeat_rule: "FREQ=MONTHLY;BYMONTHDAY=1" })],
    };
    await run(tables, "complete_task", { task_id: "t1", done: true });
    expect(tables.household_tasks[1].due_date).toMatch(/-01$/);
    expect(tables.household_tasks[1].repeat_rule).toBe("FREQ=MONTHLY;BYMONTHDAY=1");
  });

  it("ticking off a repeating to-do makes the next one, once", async () => {
    const tables: Record<string, Row[]> = { household_tasks: [bins()] };
    const { body } = await run(tables, "complete_task", { task_id: "t1", done: true });
    expect(tables.household_tasks[0]).toMatchObject({ done: true, completed_by: "u1" });
    expect(tables.household_tasks).toHaveLength(2);
    expect(tables.household_tasks[1]).toMatchObject({ title: "Put the bins out", recurrence_days: 7, done: false });
    expect(tables.household_tasks[1]).not.toHaveProperty("created_at");
    expect(body.next.id).toBe(tables.household_tasks[1].id);
    await run(tables, "complete_task", { task_id: "t1", done: true });
    expect(tables.household_tasks).toHaveLength(2);
  });

  it("tick, untick, tick through the Assistant leaves one next to-do", async () => {
    const tables: Record<string, Row[]> = { household_tasks: [bins()] };
    for (const done of [true, false, true]) await run(tables, "complete_task", { task_id: "t1", done });
    expect(tables.household_tasks.filter((t) => !t.done && !t.deleted)).toHaveLength(1);
    expect(tables.household_tasks).toHaveLength(2);
  });

  it("works out the next one from the person's day, not the server's", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      // 23:30 UTC on the 23rd is already the morning of the 24th in Melbourne.
      vi.setSystemTime(new Date("2026-12-23T23:30:00Z"));
      const next = async (timezone: string) => {
        const tables: Record<string, Row[]> = {
          household_tasks: [bins({ due_date: "2026-12-20", recurrence_days: 1 })],
          user_settings: [{ user_id: "u1", timezone }],
        };
        return (await run(tables, "complete_task", { task_id: "t1", done: true })).body.next.due_date;
      };
      expect(await next("Australia/Melbourne")).toBe("2026-12-24");
      expect(await next("UTC")).toBe("2026-12-23");
    } finally {
      vi.useRealTimers();
    }
  });

  it("completed_since counts the person's days", async () => {
    const tables: Record<string, Row[]> = {
      household_tasks: [bins({ done: true, completed_at: "2026-12-23T23:30:00Z" })],
      user_settings: [{ user_id: "u1", timezone: "Australia/Melbourne" }],
    };
    expect((await run(tables, "get_tasks", { completed_since: "2026-12-24" })).body).toHaveLength(1);
  });

  it("moving a repeating to-do's date keeps the day it counts from, where the server has the column", async () => {
    const tables: Record<string, Row[]> = {
      household_tasks: [bins({ due_date: "2099-01-02", repeat_rule: "FREQ=WEEKLY;INTERVAL=2;BYDAY=FR", repeat_anchor: null })],
    };
    await run(tables, "update_task", { task_id: "t1", due_date: "2099-01-05" });
    expect(tables.household_tasks[0]).toMatchObject({ due_date: "2099-01-05", repeat_anchor: "2099-01-02" });
    const { body } = await run(tables, "complete_task", { task_id: "t1", done: true });
    expect(body.next.due_date).toBe("2099-01-16");
  });

  it("says who ticked off a to-do, newest first, and filters by title", async () => {
    const tables: Record<string, Row[]> = {
      household_tasks: [
        bins({ id: "a", done: true, completed_at: "2026-10-13T08:00:00Z", completed_by: "u1" }),
        bins({ id: "b", done: true, completed_at: "2026-10-20T08:00:00Z", completed_by: "u2" }),
        bins({ id: "c", title: "Water plants", done: true, completed_at: "2026-10-21T08:00:00Z" }),
      ],
    };
    const { body } = await run(tables, "get_tasks", { done: true, search: "BINS" });
    expect(body.map((t: Row) => [t.id, t.completed_by])).toEqual([
      ["b", "Noa"],
      ["a", "you"],
    ]);
    const since = await run(tables, "get_tasks", { done: true, completed_since: "2026-10-20" });
    expect(since.body.map((t: Row) => t.id)).toEqual(["c", "b"]);
  });

  it("lists what's due and overdue in the agenda", async () => {
    const today = todayIn(DEFAULT_TIME_ZONE);
    const day = (n: number) => new Date(Date.parse(today) + n * 86_400_000).toISOString().slice(0, 10);
    const tables: Record<string, Row[]> = {
      household_tasks: [
        bins({ id: "late", due_date: day(-2) }),
        bins({ id: "soon", due_date: day(3) }),
        bins({ id: "far", due_date: day(20) }),
        bins({ id: "undated", due_date: null }),
      ],
    };
    const { body } = await run(tables, "get_agenda", { days: 7 }, new Set(["household"]) as typeof ctx.enabled);
    expect(body.overdue_tasks.map((t: Row) => t.id)).toEqual(["late"]);
    expect(body.tasks.map((t: Row) => t.id)).toEqual(["soon"]);
    expect(body).not.toHaveProperty("events");
    expect(body).not.toHaveProperty("bills");
  });
});

describe("occasions tools", () => {
  const base = () => ({
    group_members: [
      { group_id: "g1", user_id: "u1" },
      { group_id: "g1", user_id: "u2" },
    ],
    occasions: [
      { id: "o1", group_id: "g1", title: "Noa's birthday", kind: "birthday", date: "1990-03-14", repeats: true, person_id: "u2", person_name: null, budget_cents: null, notes: null, hidden_from: [], deleted: false },
      { id: "o2", group_id: "g1", title: "Surprise for u1", kind: "other", date: "2099-01-01", repeats: false, person_id: "u1", person_name: null, budget_cents: null, notes: null, hidden_from: ["u1"], deleted: false },
      { id: "o3", group_id: "g2", title: "Other house", kind: "birthday", date: "1990-05-01", repeats: true, person_id: null, person_name: "Jo", budget_cents: null, notes: null, hidden_from: [], deleted: false },
    ] as Row[],
    gift_ideas: [] as Row[],
    wishlist_items: [{ id: "w1", group_id: "g1", user_id: "u2", title: "Book", url: null, price_cents: null, notes: null, deleted: false }] as Row[],
    shopper_wants: [
      { id: "s1", group_id: "g1", title: "Plain kettle", status: "watching", hidden_from: [], deleted: false },
      { id: "s2", group_id: "g1", title: "Gift watch", status: "watching", hidden_from: ["u2"], deleted: false },
    ] as Row[],
  });
  const as = async (tables: Record<string, Row[]>, name: string, args: Row, who = "u1", shared = false) => {
    const t = householdTools({ ...ctx, userId: who, admin: fakeAdmin(tables), groupId: "g1", shared }).find((x) => x.name === name)!;
    const res = await t.handler(args);
    return { res, body: JSON.parse(res.content[0].text) };
  };

  it("adds a list of ideas under a member's birthday, kept from them by default", async () => {
    const tables = base();
    const { body } = await as(tables, "add_gift_ideas", { for_user_id: "u2", ideas: [{ title: "Book", price: 20 }, { title: "Scarf" }] });
    expect(body).toMatchObject({ ok: true, occasion: "Noa's birthday", added: ["Book", "Scarf"], kept_from: ["Noa"] });
    expect(tables.gift_ideas.map((i) => [i.occasion_id, i.for_user_id, i.hidden_from, i.price_cents])).toEqual([
      ["o1", "u2", ["u2"], 2000],
      ["o1", "u2", ["u2"], null],
    ]);
  });

  it("asks for the birthday first when there is none, and refuses other households' occasions", async () => {
    const tables = base();
    tables.occasions = tables.occasions.filter((o) => o.id !== "o1");
    const missing = await as(tables, "add_gift_ideas", { for_user_id: "u2", ideas: [{ title: "Book" }] });
    expect(missing.res.isError).toBe(true);
    expect(missing.body.error).toContain("add_occasion");
    const other = await as(base(), "add_gift_ideas", { occasion_id: "o3", ideas: [{ title: "Book" }] });
    expect(other.body.error).toBe("Occasion not found");
    const kept = await as(base(), "add_gift_ideas", { occasion_id: "o2", ideas: [{ title: "Cake" }] });
    expect(kept.body.error).toBe("Occasion not found");
  });

  it("keeps an idea from nobody only when asked", async () => {
    const tables = base();
    await as(tables, "add_gift_ideas", { occasion_id: "o1", keep_from_user_ids: [], ideas: [{ title: "Dinner out" }] });
    expect(tables.gift_ideas[0].hidden_from).toEqual([]);
  });

  it("never shows an idea to the person it is kept from, nor that their wish is taken", async () => {
    const tables = base();
    await as(tables, "add_gift_ideas", { for_user_id: "u2", ideas: [{ title: "Book" }] });
    tables.gift_ideas[0].wishlist_item_id = "w1";
    const giver = await as(tables, "get_occasions", {});
    expect(giver.body.occasions.map((o: Row) => o.id)).toEqual(["o1"]);
    expect(giver.body.occasions[0].ideas).toMatchObject([{ title: "Book", kept_from: ["Noa"] }]);
    expect(giver.body.wishlists[0].items[0].taken).toBe(true);
    const them = await as(tables, "get_occasions", {}, "u2");
    expect(them.body.occasions.find((o: Row) => o.id === "o1").ideas).toEqual([]);
    expect(them.body.wishlists[0].items[0].taken).toBeUndefined();
  });

  it("shows nothing kept from anyone in the household chat, and adds no ideas there", async () => {
    const tables = base();
    await as(tables, "add_gift_ideas", { for_user_id: "u2", ideas: [{ title: "Book" }] });
    tables.gift_ideas[0].wishlist_item_id = "w1";
    const shared = await as(tables, "get_occasions", {}, "u1", true);
    expect(shared.body.occasions[0].ideas).toEqual([]);
    expect(shared.body.wishlists[0].items[0].taken).toBeUndefined();
    const add = await as(tables, "add_gift_ideas", { for_user_id: "u2", ideas: [{ title: "Scarf" }] }, "u1", true);
    expect(add.res.isError).toBe(true);
    expect(tables.gift_ideas).toHaveLength(1);
    const watches = await as(tables, "get_watchlist", {}, "u1", true);
    expect(watches.body.map((w: Row) => w.title)).toEqual(["Plain kettle"]);
    const own = await as(tables, "get_watchlist", {}, "u1");
    expect(own.body.map((w: Row) => w.title)).toEqual(["Plain kettle", "Gift watch"]);
  });

  it("adds to the person's own wishlist and adds a birthday once", async () => {
    const tables = base();
    await as(tables, "add_wishlist_items", { items: [{ title: "Headphones", price: 99.5 }] }, "u2");
    expect(tables.wishlist_items[1]).toMatchObject({ user_id: "u2", title: "Headphones", price_cents: 9950 });
    const dup = await as(tables, "add_occasion", { kind: "birthday", date: "1990-03-14", person_user_id: "u2" });
    expect(dup.res.isError).toBe(true);
    const added = await as(tables, "add_occasion", { kind: "birthday", date: "1988-07-02", person_user_id: "u1" }, "u2");
    expect(added.body).toMatchObject({ ok: true, title: "Birthday" });
  });
});

describe("costCategoryFrom", () => {
  it("reads a category by id or label, any case", () => {
    expect(costCategoryFrom("outing")).toBe("outing");
    expect(costCategoryFrom(" Going out ")).toBe("outing");
    expect(costCategoryFrom("GROCERIES")).toBe("grocery_estimate");
    expect(costCategoryFrom("Snacks")).toBeNull();
  });
});

describe("cooking tools", () => {
  const base = () => ({
    recipes: [
      { id: "r1", group_id: "g1", title: "Dal", servings: 4, instructions: "Rinse the lentils\nSimmer for 20 minutes", draft: false, deleted: false },
      { id: "r2", group_id: "g2", title: "Other house soup", instructions: "Boil", draft: false, deleted: false },
    ],
    recipe_ingredients: [] as Row[],
    cook_sessions: [] as Row[],
  });

  it("reads a recipe's steps with their timers", async () => {
    const { body } = await run(base(), "get_recipe_steps", { recipe_id: "r1" });
    expect(body.steps).toHaveLength(2);
    expect(body.steps[1].timers).toEqual([{ label: "Simmer", minutes: 20 }]);
    expect((await run(base(), "get_recipe_steps", { recipe_id: "r2" })).res.isError).toBe(true);
  });

  it("starts a step's timer, starting the cook, and lists it as running", async () => {
    const tables = base();
    const { body } = await run(tables, "start_timer", { recipe_id: "r1", step: 2 });
    expect(body).toMatchObject({ ok: true, step: 2, label: "Simmer", minutes: 20, rings: false });
    expect(tables.cook_sessions).toHaveLength(1);
    expect(tables.cook_sessions[0]).toMatchObject({ user_id: "u1", recipe_id: "r1", step: 1 });
    const cooks = (await run(tables, "get_running_cooks", {})).body;
    expect(cooks).toHaveLength(1);
    expect(cooks[0].timers[0]).toMatchObject({ label: "Simmer", step: 2, state: "running" });
  });

  it("adds a timer of its own length and rings where the person last set one", async () => {
    const tables = base();
    tables.cook_sessions.push({
      id: "c1", group_id: "g1", user_id: "u1", recipe_id: "r1", step: 0, deleted: false,
      timers: [{ id: "t1", step: 1, index: 0, label: "Simmer", seconds: 1200, endsAt: new Date(Date.now() + 60_000).toISOString(), pausedRemaining: null, deviceId: "phone" }],
    });
    const { body } = await run(tables, "start_timer", { recipe_id: "r1", label: "Rice", minutes: 12 });
    expect(body).toMatchObject({ ok: true, step: 1, label: "Rice", minutes: 12, rings: true });
    const timers = tables.cook_sessions[0].timers as { label: string; deviceId: string }[];
    expect(timers.map((t) => t.label)).toEqual(["Simmer", "Rice"]);
    expect(timers[1].deviceId).toBe("phone");
  });

  it("asks for minutes when the step has no timer", async () => {
    expect((await run(base(), "start_timer", { recipe_id: "r1", step: 1 })).res.isError).toBe(true);
  });
});

describe("grocery tools", () => {
  const item = (over: Row) => ({ group_id: "g1", deleted: false, private: false, assigned_to: null, status: "have", quantity: null, unit: null, notes: null, ...over });

  it("puts a stocked item back on the list instead of adding it twice", async () => {
    const tables = { grocery_items: [item({ id: "m", name: "Milk", status: "have", last_purchased_at: "2026-11-01" })] };
    const { body } = await run(tables, "create_grocery_item", { name: "milk", quantity: 2 });
    expect(body).toEqual({ outcome: "back_on_list", id: "m", name: "Milk", was: { status: "have", quantity: null } });
    expect(tables.grocery_items).toHaveLength(1);
    expect(tables.grocery_items[0]).toMatchObject({ status: "needed", quantity: 2, last_purchased_at: null });
  });

  it("leaves an item already needed alone", async () => {
    const tables = { grocery_items: [item({ id: "e", name: "Eggs", status: "needed" })] };
    const { body } = await run(tables, "create_grocery_item", { name: "Eggs" });
    expect(body.outcome).toBe("already_needed");
    expect(tables.grocery_items).toHaveLength(1);
  });

  it("adds a new name, and ignores another member's private item", async () => {
    const tables = { grocery_items: [item({ id: "p", name: "Chocolate", private: true, assigned_to: "u2" })] };
    const { body } = await run(tables, "create_grocery_item", { name: "Chocolate" });
    expect(body.outcome).toBe("added");
    expect(tables.grocery_items).toHaveLength(2);
  });

  it("restarts the shelf-life clock when a status changes", async () => {
    const tables: Record<string, Row[]> = { grocery_items: [item({ id: "b", name: "Bread", status: "needed", status_changed_at: null })] };
    await run(tables, "update_grocery_item", { grocery_item_id: "b", status: "have" });
    expect(typeof tables.grocery_items[0].status_changed_at).toBe("string");
  });

  it("\"we have butter\" and \"we got milk\" set the status asked for, with the fields given", async () => {
    const tables: Record<string, Row[]> = {
      grocery_items: [item({ id: "b", name: "Butter", status: "needed" }), item({ id: "m", name: "Milk", status: "needed", price_cents: 360 })],
    };
    expect((await run(tables, "create_grocery_item", { name: "butter", status: "have" })).body).toMatchObject({ outcome: "updated", was: { status: "needed" } });
    expect(tables.grocery_items[0]).toMatchObject({ status: "have", last_purchased_at: null });
    await run(tables, "create_grocery_item", { name: "Milk", status: "bought", price_cents: 999 });
    expect(tables.grocery_items[1]).toMatchObject({ status: "bought", price_cents: 999, last_price: 999 });
    expect(tables.grocery_items[1].last_purchased_at).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect((await run(tables, "create_grocery_item", { name: "Milk", status: "bought" })).body.outcome).toBe("already_there");
    expect(tables.grocery_items).toHaveLength(2);
  });

  it("an egg is the Eggs already there", async () => {
    const tables: Record<string, Row[]> = { grocery_items: [item({ id: "e", name: "Eggs", status: "have" })] };
    expect((await run(tables, "create_grocery_item", { name: "egg" })).body).toMatchObject({ outcome: "back_on_list", id: "e" });
  });

  it("just for me never takes over the item everyone shares", async () => {
    const tables: Record<string, Row[]> = { grocery_items: [item({ id: "c", name: "Chocolate", status: "have" })] };
    expect((await run(tables, "create_grocery_item", { name: "Chocolate", private: true })).body.outcome).toBe("added");
    expect(tables.grocery_items[0]).toMatchObject({ id: "c", private: false, status: "have" });
    expect(tables.grocery_items[1]).toMatchObject({ private: true, assigned_to: "u1" });
  });

  it("puts a new item in the aisle quick add would, or the one it is told", async () => {
    const tables: Record<string, Row[]> = {
      grocery_items: [],
      grocery_aisles: [{ id: "a", group_id: "g1", name: "Baby stuff", color: "pink", sort_order: 0 }],
      grocery_item_library: [{ group_id: "g1", item_name: "Zzqx", aisle: "frozen" }],
    };
    const aisleOf = async (args: Row) => (await run(tables, "create_grocery_item", args)).body.aisle;
    expect(await aisleOf({ name: "Mozzarella" })).toBe(groceryAisleFor("Mozzarella"));
    expect(groceryAisleFor("Mozzarella")).toBe("dairy_eggs");
    expect(await aisleOf({ name: "zzqx" })).toBe("frozen");
    expect(await aisleOf({ name: "Yoghurt cups", aisle: "Dairy" })).toBe("dairy_eggs");
    expect(await aisleOf({ name: "Wipes", aisle: "baby stuff" })).toBe("Baby stuff");
    // An aisle no screen has is not stored.
    expect(await aisleOf({ name: "Butter", aisle: "Aisle 7" })).toBe("dairy_eggs");
    const id = tables.grocery_items[0].id;
    expect((await run(tables, "update_grocery_item", { grocery_item_id: id, aisle: "Aisle 7" })).res.isError).toBe(true);
    await run(tables, "update_grocery_item", { grocery_item_id: id, aisle: "Meat & Seafood" });
    expect(tables.grocery_items[0].aisle).toBe("meat_seafood");
  });

  it("marking an item bought stamps the day, and Undo puts the old one back", async () => {
    const tables: Record<string, Row[]> = { grocery_items: [item({ id: "b", name: "Bread", status: "needed", price_cents: 400 })] };
    await run(tables, "update_grocery_item", { grocery_item_id: "b", status: "bought" });
    expect(tables.grocery_items[0]).toMatchObject({ last_price: 400 });
    expect(tables.grocery_items[0].last_purchased_at).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    await run(tables, "update_grocery_item", { grocery_item_id: "b", status: "bought", since: "2026-12-01" });
    expect(tables.grocery_items[0]).toMatchObject({ last_purchased_at: "2026-12-01", last_price: 400 });
  });
});
