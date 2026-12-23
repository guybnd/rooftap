import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { fakeAdmin } from "./fake-admin";
import { bankTools } from "./tools/bank-tools";

// get_bank_spending counted UTC days, so a Sydney morning coffee landed on the
// day before, and "what did I spend on Tuesday" missed it.

const G = "g1";
const ME = "u1";

function payment(id: string, occurred_at: string, amount_cents = -500, over: Record<string, unknown> = {}) {
  return {
    id, group_id: G, user_id: ME, source: "up", external_id: id, account_id: "a1", account_name: "Spending", description: id, message: null,
    raw_text: null, tags: [], amount_cents, is_transfer: false, hidden: false, status: "SETTLED", cost_item_id: null, link_kind: null,
    category: null, parent_category: null, occurred_at, ...over,
  };
}

function spending(timezone: string, rows: ReturnType<typeof payment>[], cost_items: Record<string, unknown>[] = []) {
  const admin = fakeAdmin({
    group_members: [{ group_id: G, user_id: ME }],
    user_settings: [{ user_id: ME, timezone }],
    up_bank_connections: [{ group_id: G, user_id: ME, share_mode: "none" }],
    bank_accounts: [],
    cost_items,
    bank_transactions: rows,
  });
  const tool = bankTools({ admin, userId: ME, groupId: G, enabled: new Set(["costs"]) as never }).find((t) => t.name === "get_bank_spending")!;
  return async (args: Record<string, unknown>) =>
    JSON.parse((await tool.handler(z.object(tool.inputSchema ?? {}).parse(args) as never)).content[0].text);
}

describe("get_bank_spending", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-23T22:00:00Z")); // 9 am on 24 December in Sydney
  });
  afterEach(() => vi.useRealTimers());

  it.each([
    // 22 December from midnight to midnight, each side of it left out.
    ["Australia/Sydney", ["2026-12-21T12:59:00Z", "2026-12-21T21:00:00Z", "2026-12-22T12:59:00Z", "2026-12-22T13:00:00Z"]],
    ["America/New_York", ["2026-12-22T04:59:00Z", "2026-12-22T05:00:00Z", "2026-12-23T04:59:00Z", "2026-12-23T05:00:00Z"]],
  ])("reads and names days on the person's own calendar in %s", async (zone, [before, first, last, after]) => {
    const run = spending(zone, [payment("before", before), payment("first", first), payment("last", last), payment("after", after)]);
    const day = await run({ from: "2026-12-22", to: "2026-12-22" });
    expect(day).toMatchObject({ from: "2026-12-22", to: "2026-12-22", spent_cents: 1000 });
    expect(day.transactions.map((t: { id: string; date: string }) => [t.id, t.date])).toEqual([
      ["last", "2026-12-22"],
      ["first", "2026-12-22"],
    ]);
  });

  it("covers the last 30 days up to now, or up to the day asked", async () => {
    const run = spending("Australia/Sydney", [payment("today", "2026-12-23T21:30:00Z")]);
    expect(await run({})).toMatchObject({ from: "2026-11-24", to: "2026-12-24", spent_cents: 500 });
    // Across the start of daylight saving (4 October): still 30 whole days.
    expect(await run({ to: "2026-10-20" })).toMatchObject({ from: "2026-09-21", to: "2026-10-20", spent_cents: 0 });
  });

  it("gives each payment the category the Costs page shows it in", async () => {
    const line = { id: "c1", group_id: G, name: "Late Shop", category: "other", bank_source: "up", amount: 1000, cadence: "one_off", deleted: false, archived: false };
    const gone = { ...line, id: "c2", name: "Old", category: "rent", deleted: true };
    const at = "2026-12-10T03:00:00Z";
    const run = spending("Australia/Sydney", [
      payment("filed", at, -100, { description: "Late Shop", cost_item_id: "c1" }),
      payment("moved", at, -200, { description: "Late Shop", cost_item_id: "c1", cost_category: "purchase" }),
      // Nobody filed it: it follows the shop's others, not the bank's category.
      payment("follows", at, -300, { description: "Late Shop", category: "restaurants-and-cafes" }),
      payment("bank", at, -400, { description: "Cafe", category: "restaurants-and-cafes" }),
      payment("deleted", at, -500, { description: "Landlord", cost_item_id: "c2" }),
    ], [line, gone]);
    const all = await run({ from: "2026-12-01", to: "2026-12-31" });
    expect(Object.fromEntries(all.transactions.map((t: { id: string; cost_category: string }) => [t.id, t.cost_category]))).toEqual({
      filed: "Other", moved: "Purchase", follows: "Other", bank: "Going out", deleted: "No category yet",
    });
    expect(all.by_cost_category).toEqual([
      { label: "No category yet", cents: 500 },
      { label: "Other", cents: 400 },
      { label: "Going out", cents: 400 },
      { label: "Purchase", cents: 200 },
    ]);
    expect((await run({ from: "2026-12-01", to: "2026-12-31", unfiled: true })).transactions.map((t: { id: string }) => t.id).sort()).toEqual(["bank", "deleted", "follows"]);
  });

  it("dates a payment from a statement by the statement", async () => {
    const run = spending("Pacific/Auckland", [payment("csv", "2026-11-30T12:00:00.000Z", -500, { source: "csv" })]);
    expect((await run({ from: "2026-11-01", to: "2026-12-31" })).transactions[0].date).toBe("2026-11-30");
  });

  it("still turns down a range that ends before it starts", async () => {
    expect(await spending("Australia/Sydney", [])({ from: "2026-12-22", to: "2026-12-20" })).toEqual({ error: "Pick a range of up to about a year." });
  });
});
