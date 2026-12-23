import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { fakeAdmin } from "../fake-admin";
import type { HouseholdToolContext } from "../tool-kit";
import { calendarTools } from "./calendar-tools";
import { costsTools } from "./costs-tools";

// A cost the Assistant adds or changes counts on the Costs page like one a
// person adds, and an event's cost line follows the event.

const G = "g1";
const ME = "u1";

function household(tables: Record<string, Record<string, unknown>[]> = {}) {
  const all = { group_members: [{ group_id: G, user_id: ME }], user_settings: [{ user_id: ME, timezone: "Australia/Sydney" }], cost_items: [], events: [], bank_transactions: [], bank_links: [], ...tables };
  const ctx = (enabled: string[]) => ({ admin: fakeAdmin(all), userId: ME, groupId: G, enabled: new Set(enabled) }) as unknown as HouseholdToolContext;
  const run = async (name: string, args: Record<string, unknown>, enabled = ["costs", "calendar"]) => {
    const tool = [...costsTools(ctx(enabled)), ...calendarTools(ctx(enabled))].find((t) => t.name === name)!;
    return JSON.parse((await tool.handler(z.object(tool.inputSchema ?? {}).parse(args) as never)).content[0].text);
  };
  return { run, tables: all as Record<string, Record<string, unknown>[]> };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-30T21:00:00Z")); // 8 am on 1 December in Sydney
});
afterEach(() => vi.useRealTimers());

describe("a one-off cost with no date", () => {
  it("is dated the person's today when a tool adds it, and moves this month's total", async () => {
    const { run } = household();
    const before = await run("get_budget_summary", {});
    expect(before).toMatchObject({ month: "2026-12", paid_cents: 0 });
    expect(await run("create_cost_item", { name: "Kettle", amount: 8000 })).toMatchObject({ start_date: "2026-12-01" });
    expect((await run("get_budget_summary", {})).paid_cents).toBe(8000);
  });

  it("keeps a recurring cost's start open, and a date the person gave", async () => {
    const { run } = household();
    expect(await run("create_cost_item", { name: "Gym", amount: 100, cadence: "monthly" })).toMatchObject({ start_date: null });
    expect(await run("create_cost_item", { name: "Lamp", amount: 100, start_date: "2026-10-02" })).toMatchObject({ start_date: "2026-10-02" });
  });

  it("is marked for the Assistant, and dated by any change to it", async () => {
    const { run, tables } = household({ cost_items: [{ id: "c1", group_id: G, name: "Home setup", category: "moving", amount: 435000, cadence: "one_off", is_estimate: true, start_date: null, deleted: false, archived: false, created_by: ME }] });
    expect((await run("get_budget_summary", {})).categories[0].lines[0]).toMatchObject({ name: "Home setup", paid_cents: 0, needs_date: true });
    await run("update_cost_item", { cost_item_id: "c1", notes: "sofa and bed" });
    expect(tables.cost_items[0].start_date).toBe("2026-12-01");
  });
});

describe("an event with a cost", () => {
  const event = { id: "e1", group_id: G, title: "Concert", category: "social", starts_at: "2026-12-27T08:00:00Z", ends_at: null, is_all_day: false, private: false, created_by: ME, deleted: false, cost_item_id: "c1" };
  const cost = { id: "c1", group_id: G, name: "Concert", category: "outing", amount: 12000, cadence: "one_off", start_date: "2026-11-20", linked_section: "calendar", deleted: false };
  const start = () => household({ events: [{ ...event }], cost_items: [{ ...cost }] });

  it("renames its cost line with the event, as the calendar does", async () => {
    const { run, tables } = start();
    await run("update_event", { event_id: "e1", title: "Opera" });
    expect(tables.cost_items[0]).toMatchObject({ name: "Opera", amount: 12000, start_date: "2026-11-20", deleted: false });
  });

  it("takes its cost line with it when it is deleted", async () => {
    const { run, tables } = start();
    await run("delete_event", { event_id: "e1" });
    expect(tables.events[0].deleted).toBe(true);
    expect(tables.cost_items[0].deleted).toBe(true);
  });

  it("leaves Costs alone while it is switched off", async () => {
    const { run, tables } = start();
    await run("delete_event", { event_id: "e1" }, ["calendar"]);
    expect(tables.cost_items[0].deleted).toBe(false);
  });
});
