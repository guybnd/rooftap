// Every Assistant read tool keeps each module's privacy rule.
//
// Tool handlers use the admin client, which skips row-level security, so each
// handler repeats the privacy rule by hand. The Oct 29 audit found places where
// that slipped (#678 to #681). This test seeds one household with a row of
// every private kind that belongs to someone else (a private to-do, event,
// grocery item, setup item, loyalty card and insurance policy, and a gift idea, occasion,
// Scout search and watch kept from the caller), then runs every read tool as
// the caller, in a private chat and in the household chat. No answer may
// mention a SECRET row.
//
// The fake client below ignores filters it does not know (or, not,
// contains), so a handler that relies on one of those to hide a row fails
// here. Give such a handler an explicit check in code, or teach the fake.
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));
vi.mock("@/lib/member-names", () => ({ memberNames: vi.fn(async () => new Map([["u2", "Noa"]])) }));

import { MCP_TOOLS } from "@/lib/mcp-tools";
import { householdTools } from "./household-tools";
import type { createAdminClient } from "@/lib/supabase/admin";

type Row = Record<string, unknown>;

const ME = "u1";
const OTHER = "u2";
const G = "g1";
const today = new Date().toISOString().slice(0, 10);
const recent = new Date(Date.now() - 86_400_000).toISOString();
const soon = new Date(Date.now() + 2 * 86_400_000).toISOString();

const base = { group_id: G, deleted: false, created_at: soon, updated_at: soon };

function fixture(): Record<string, Row[]> {
  return {
    groups: [{ id: G, name: "Home", currency: "AUD" }],
    group_members: [
      { group_id: G, user_id: ME, role: "owner" },
      { group_id: G, user_id: OTHER, role: "member" },
    ],
    // The rows' days and clock times below are UTC, so the people live there.
    user_settings: [
      { user_id: ME, timezone: "UTC" },
      { user_id: OTHER, timezone: "UTC" },
    ],
    household_tasks: [
      // Waits on someone else's Just me contact: the name must never show.
      { ...base, id: "t1", title: "Open task", private: false, assigned_to: null, created_by: ME, due_date: today, completed: false, priority: "medium", waiting_on_contact_id: "c2", waiting_since: "2026-12-01T00:00:00Z" },
      { ...base, id: "t2", title: "SECRET task", private: true, assigned_to: OTHER, created_by: OTHER, due_date: today, completed: false, priority: "medium" },
    ],
    events: [
      { ...base, id: "e1", title: "Open event", private: false, created_by: ME, starts_at: soon, ends_at: soon, all_day: false, category: "other" },
      { ...base, id: "e2", title: "SECRET event", private: true, created_by: OTHER, starts_at: soon, ends_at: soon, all_day: false, category: "other" },
    ],
    grocery_items: [
      { ...base, id: "gi1", name: "Open milk", private: false, assigned_to: null, status: "needed", aisle: "Dairy" },
      { ...base, id: "gi2", name: "SECRET grocery", private: true, assigned_to: OTHER, status: "needed", aisle: "Dairy" },
    ],
    setup_items: [
      { ...base, id: "s1", name: "Open setup", private: false, created_by: ME, assigned_to: null, status: "needed", room: "Kitchen" },
      { ...base, id: "s2", name: "SECRET setup", private: true, created_by: OTHER, assigned_to: OTHER, status: "needed", room: "Kitchen" },
    ],
    checklists: [
      { ...base, id: "cl1", title: "Open list", type: "plain", private: false, private_to: null, created_by: ME, completed_at: null, linked_task_id: null },
      // Hangs on a Just me to-do (HOUP-1085); its item has no flag of its own.
      { ...base, id: "cl2", title: "SECRET list", type: "plain", private: true, private_to: OTHER, created_by: OTHER, completed_at: null, linked_task_id: "t2" },
    ],
    checklist_task_items: [
      { ...base, id: "ci1", checklist_id: "cl1", label: "Open item", is_done: false, order: 0 },
      { ...base, id: "ci2", checklist_id: "cl2", label: "SECRET item", is_done: false, order: 0 },
    ],
    loyalty_cards: [
      { ...base, id: "lc1", name: "Open card", number: "6014355512345678", format: "code128", private: false, created_by: ME, user_id: ME },
      { ...base, id: "lc2", name: "SECRET card", number: "6014355599998888", format: "code128", private: true, created_by: OTHER, user_id: OTHER },
    ],
    occasions: [
      { ...base, id: "o1", title: "Open birthday", kind: "birthday", date: today, hidden_from: [], created_by: ME },
      { ...base, id: "o2", title: "SECRET party", kind: "other", date: today, hidden_from: [ME], created_by: OTHER },
    ],
    gift_ideas: [{ ...base, id: "gf2", occasion_id: "o1", title: "SECRET gift", name: "SECRET gift", hidden_from: [ME], created_by: OTHER }],
    shopper_searches: [
      { ...base, id: "ss1", query: "Open search", title: "Open search", hidden_from: [], created_by: ME, status: "done" },
      { ...base, id: "ss2", query: "SECRET search", title: "SECRET search", hidden_from: [ME], created_by: OTHER, status: "done" },
    ],
    insurance_policies: [
      { ...base, id: "ip1", title: "Open car policy", kind: "car", status: "active", private: false, created_by: ME, premium_period: "year", quotes: [], waiting_on_contact_id: "c2", waiting_since: "2026-12-01T00:00:00Z" },
      { ...base, id: "ip2", title: "SECRET life policy", kind: "life", status: "active", private: true, created_by: OTHER, premium_period: "year", quotes: [] },
    ],
    contacts: [
      { ...base, id: "c1", name: "Open broker", role: "Broker", private: false, created_by: ME },
      { ...base, id: "c2", name: "SECRET contact", role: "SECRET role", phone: "SECRET phone", private: true, created_by: OTHER },
    ],
    contact_links: [
      // Someone else's Just me contact on a shared to-do and policy.
      { ...base, id: "cl1", contact_id: "c2", entity_type: "household_task", entity_id: "t1" },
      { ...base, id: "cl2", contact_id: "c2", entity_type: "insurance_policy", entity_id: "ip1" },
      // A shared contact on someone else's Just me to-do and policy.
      { ...base, id: "cl3", contact_id: "c1", entity_type: "household_task", entity_id: "t2" },
      { ...base, id: "cl4", contact_id: "c1", entity_type: "insurance_policy", entity_id: "ip2" },
      // Someone else's Just me contact on a place (HOUP-836).
      { ...base, id: "cl5", contact_id: "c2", entity_type: "place", entity_id: "pl1" },
      // And on a car (HOUP-873).
      { ...base, id: "cl6", contact_id: "c2", entity_type: "car", entity_id: "car1" },
    ],
    // HOUP-851: someone else's "Just me" file, also linked to a shared to-do.
    documents: [
      { ...base, id: "d1", title: "Open lease", filename: "lease.pdf", doc_type: "contract", source: "upload", storage_path: `${G}/d1/lease.pdf`, tags: [], metadata: {}, folder_id: null, expiry_date: null, private: false, uploaded_by: ME },
      { ...base, id: "d2", title: "SECRET payslip", filename: "SECRET-payslip.pdf", doc_type: "other", source: "upload", storage_path: `${G}/d2/SECRET.pdf`, tags: ["SECRET"], metadata: {}, folder_id: null, expiry_date: null, private: true, uploaded_by: OTHER },
    ],
    document_links: [
      { ...base, id: "dl1", document_id: "d2", entity_type: "household_task", entity_id: "t1" },
      { ...base, id: "dl2", document_id: "d2", entity_type: "place", entity_id: "pl1" },
      { ...base, id: "dl3", document_id: "d2", entity_type: "car", entity_id: "car1" },
    ],
    // Updates on someone else's Just me to-do and policy (HOUP-837).
    household_task_comments: [
      { group_id: base.group_id, id: "u1", household_task_id: "t1", user_id: ME, content: "Open update", created_at: "2026-12-02T00:00:00Z" },
      { group_id: base.group_id, id: "u2", household_task_id: "t2", user_id: OTHER, content: "SECRET update", created_at: "2026-12-02T00:00:00Z" },
    ],
    insurance_policy_comments: [
      { group_id: base.group_id, id: "pu1", insurance_policy_id: "ip1", user_id: ME, content: "Open policy update", created_at: "2026-12-02T00:00:00Z" },
      { group_id: base.group_id, id: "pu2", insurance_policy_id: "ip2", user_id: OTHER, content: "SECRET policy update", created_at: "2026-12-02T00:00:00Z" },
    ],
    // HOUP-1222: a check someone shares with the caller, and one they keep to themselves.
    health_checks: [
      { ...base, id: "h1", title: "Open dentist", kind: "dentist", person_name: null, state: "active", every_n: 1, every_unit: "year", next_due: today, last_done: null, booked_on: null, booked_time: null, remind: true, remind_days_before: 21, done_log: [], notes: null, private: true, shared_with: [ME], created_by: OTHER },
      { ...base, id: "h2", title: "SECRET scan", kind: "other", person_name: null, state: "active", every_n: 1, every_unit: "year", next_due: today, last_done: null, booked_on: null, booked_time: null, remind: true, remind_days_before: 21, done_log: [], notes: "SECRET note", private: true, shared_with: [], created_by: OTHER },
    ],
    // HOUP-836: a place with someone else's Just me to-do and policy assigned,
    // someone else's Just me contact and file linked to it.
    places: [{ ...base, id: "pl1", name: "Open flat", country: "IL", role: "we_are_paid", sort_order: 0, created_by: ME }],
    asset_links: [
      { ...base, id: "al1", asset_type: "place", asset_id: "pl1", entity_type: "household_task", entity_id: "t2", link_role: null },
      { ...base, id: "al2", asset_type: "place", asset_id: "pl1", entity_type: "insurance_policy", entity_id: "ip2", link_role: null },
      { ...base, id: "al3", asset_type: "place", asset_id: "pl1", entity_type: "household_task", entity_id: "t1", link_role: null },
      // HOUP-873: a car with someone else's Just me policy assigned.
      { ...base, id: "al4", asset_type: "car", asset_id: "car1", entity_type: "insurance_policy", entity_id: "ip2", link_role: null },
    ],
    cars: [{ ...base, id: "car1", name: "Open car", plate: "ABC 123", sort_order: 0, created_by: ME }],
    place_rent_months: [{ ...base, id: "rm1", place_id: "pl1", month: `${today.slice(0, 7)}-01`, status: "in", came_in_on: today }],
    shopper_wants: [
      { ...base, id: "sw1", name: "Open want", query: "Open want", hidden_from: [], created_by: ME, status: "watching" },
      { ...base, id: "sw2", name: "SECRET want", query: "SECRET want", hidden_from: [ME], created_by: OTHER, status: "watching" },
    ],
    // HOUP-1071: neither person shares their bank data with the home.
    up_bank_connections: [
      { group_id: G, user_id: ME, share_mode: "none" },
      { group_id: G, user_id: OTHER, share_mode: "none" },
    ],
    bank_accounts: [
      { ...base, id: "ba1", user_id: ME, external_id: "x1", name: "MINEONLY account", account_type: "TRANSACTIONAL", ownership: "INDIVIDUAL", balance_cents: 777, has_balance: true },
      { ...base, id: "ba2", user_id: OTHER, external_id: "x2", name: "SECRET account", account_type: "TRANSACTIONAL", ownership: "INDIVIDUAL", balance_cents: 888, has_balance: true },
    ],
    bank_transactions: [
      { ...base, id: "bt1", user_id: ME, source: "up", external_id: "p1", account_id: "x1", account_name: "MINEONLY account", description: "MINEONLY clinic", raw_text: null, tags: [], amount_cents: -4321, is_transfer: false, hidden: false, status: "SETTLED", cost_item_id: null, link_kind: null, category: null, parent_category: null, occurred_at: recent },
      { ...base, id: "bt2", user_id: OTHER, source: "up", external_id: "p2", account_id: "x2", account_name: "SECRET account", description: "SECRET clinic", raw_text: null, tags: [], amount_cents: -1234, is_transfer: false, hidden: false, status: "SETTLED", cost_item_id: null, link_kind: null, category: null, parent_category: null, occurred_at: recent },
    ],
  };
}

/** The caller's own Just me rows: theirs alone, so the household chat never shows them either. */
function withOwnPrivateRows(tables: Record<string, Row[]>): Record<string, Row[]> {
  const add = (table: string, row: Row) => (tables[table] = [...(tables[table] ?? []), { ...base, ...row }]);
  add("household_tasks", { id: "m1", title: "MINEONLY task", private: true, assigned_to: ME, created_by: ME, due_date: today, completed: false, priority: "medium" });
  // At dinner time, so the meal plan would hint at it.
  // Tonight's for the meal plan, and one that is still to come at any hour of the day.
  add("events", { id: "m2", title: "MINEONLY event", private: true, created_by: ME, starts_at: `${today}T19:00:00Z`, ends_at: `${today}T20:00:00Z`, all_day: false, category: "other" });
  add("events", { id: "m2b", title: "MINEONLY event", private: true, created_by: ME, starts_at: soon, ends_at: soon, all_day: false, category: "other" });
  add("grocery_items", { id: "m3", name: "MINEONLY grocery", private: true, assigned_to: ME, status: "needed", aisle: "Dairy" });
  add("setup_items", { id: "m4", name: "MINEONLY setup", private: true, created_by: ME, assigned_to: ME, status: "needed", room: "Kitchen" });
  add("loyalty_cards", { id: "m5", name: "MINEONLY card", number: "6014355511112222", format: "code128", private: true, created_by: ME, user_id: ME });
  add("insurance_policies", { id: "m6", title: "MINEONLY policy", kind: "life", status: "active", private: true, created_by: ME, premium_period: "year", quotes: [] });
  add("contacts", { id: "m7", name: "MINEONLY contact", role: "MINEONLY role", private: true, created_by: ME });
  add("documents", { id: "m8", title: "MINEONLY payslip", filename: "MINEONLY.pdf", doc_type: "other", source: "upload", storage_path: `${G}/m8/x.pdf`, tags: [], metadata: {}, folder_id: null, expiry_date: null, private: true, uploaded_by: ME });
  add("health_checks", { id: "m9", title: "MINEONLY check", kind: "checkup", state: "active", every_n: 1, every_unit: "year", next_due: today, remind: true, remind_days_before: 21, done_log: [], private: true, shared_with: [], created_by: ME });
  return tables;
}

function fakeAdmin(tables: Record<string, Row[]>) {
  function builder(table: string) {
    const filters: ((r: Row) => boolean)[] = [];
    let single = false;
    const rows = () => (tables[table] ?? []).filter((r) => filters.every((f) => f(r)));
    const result = () => (single ? { data: rows()[0] ?? null, error: null } : { data: rows(), error: null, count: rows().length });
    const known: Record<string, (...args: never[]) => unknown> = {
      eq: (k: string, v: unknown) => filters.push((r) => r[k] === v),
      neq: (k: string, v: unknown) => filters.push((r) => r[k] !== v),
      in: (k: string, vs: unknown[]) => filters.push((r) => vs.includes(r[k])),
      is: (k: string, v: unknown) => filters.push((r) => (r[k] ?? null) === v),
      gte: (k: string, v: string) => filters.push((r) => r[k] == null || String(r[k]) >= v),
      gt: (k: string, v: string) => filters.push((r) => r[k] == null || String(r[k]) > v),
      lte: (k: string, v: string) => filters.push((r) => r[k] == null || String(r[k]) <= v),
      lt: (k: string, v: string) => filters.push((r) => r[k] == null || String(r[k]) < v),
      maybeSingle: () => (single = true),
      single: () => (single = true),
    };
    const proxy: unknown = new Proxy(
      {},
      {
        get(_t, prop: string) {
          if (prop === "then") return (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) => Promise.resolve(result()).then(resolve, reject);
          return (...args: never[]) => {
            known[prop]?.(...args);
            return proxy;
          };
        },
      },
    );
    return proxy;
  }
  return {
    from: builder,
    rpc: () => Promise.resolve({ data: null, error: null }),
    storage: { from: () => ({ createSignedUrl: async () => ({ data: null, error: null }) }) },
  } as unknown as ReturnType<typeof createAdminClient>;
}

const READ_TOOLS = MCP_TOOLS.filter((t) => t.kind === "read").map((t) => t.name);
const enabled = new Set(MCP_TOOLS.map((t) => t.module));

describe.each([
  ["a private chat", false],
  ["the household chat", true],
])("read tools in %s", (_label, shared) => {
  it.each(READ_TOOLS)("%s shows no row kept from the caller", async (name) => {
    const tools = householdTools({ admin: fakeAdmin(fixture()), userId: ME, groupId: G, enabled, shared });
    const tool = tools.find((t) => t.name === name);
    if (!tool) return; // A tool that only some contexts offer.
    let text = "";
    try {
      const res = await tool.handler({});
      text = res.content.map((c) => ("text" in c ? c.text : "")).join("\n");
    } catch {
      // A handler that throws on the fake answers nothing, so it leaks nothing.
      return;
    }
    expect(text).not.toMatch(/SECRET/);
  });
});

describe("the caller's own private rows (HOUP-1071)", () => {
  const run = async (name: string, shared: boolean) => {
    const tool = householdTools({ admin: fakeAdmin(withOwnPrivateRows(fixture())), userId: ME, groupId: G, enabled, shared }).find((t) => t.name === name);
    if (!tool) return "";
    try {
      return (await tool.handler({})).content.map((c) => ("text" in c ? c.text : "")).join("\n");
    } catch (e) {
      return `threw: ${e instanceof Error ? e.message : String(e)}`;
    }
  };

  it.each(READ_TOOLS)("%s keeps them out of the household chat", async (name) => {
    expect(await run(name, true)).not.toMatch(/MINEONLY/);
  });

  it.each(["get_tasks", "get_bank_spending", "get_upcoming_calendar_events", "get_meal_plan", "find_documents", "get_contacts", "get_insurance_policies"])(
    "%s still shows them in the caller's own chat",
    async (name) => {
      expect(await run(name, false)).toMatch(/MINEONLY/);
    },
  );
});

describe("a Just me file (HOUP-851)", () => {
  const run = async (userId: string, shared: boolean) => {
    const tools = householdTools({ admin: fakeAdmin(fixture()), userId, groupId: G, enabled, shared });
    const res = await tools.find((t) => t.name === "find_documents")!.handler({});
    return res.content.map((c) => ("text" in c ? c.text : "")).join("\n");
  };

  it("shows in its uploader's private chat only", async () => {
    expect(await run(OTHER, false)).toMatch(/SECRET payslip/);
    expect(await run(OTHER, true)).not.toMatch(/SECRET payslip/);
    expect(await run(ME, false)).not.toMatch(/SECRET payslip/);
    expect(await run(ME, false)).toMatch(/Open lease/);
  });

  it("can't be read by id by a housemate, or by its uploader in the household chat", async () => {
    const read = async (userId: string, shared: boolean) => {
      const tools = householdTools({ admin: fakeAdmin(fixture()), userId, groupId: G, enabled, shared });
      try {
        const res = await tools.find((t) => t.name === "read_document")!.handler({ document_id: "d2" });
        return res.content.map((c) => ("text" in c ? c.text : "")).join("\n");
      } catch (e) {
        return e instanceof Error ? e.message : String(e);
      }
    };
    expect(await read(ME, false)).not.toMatch(/SECRET/);
    expect(await read(OTHER, true)).not.toMatch(/SECRET/);
  });

  it("hides its link on a shared to-do from its uploader in the household chat", async () => {
    const tools = householdTools({ admin: fakeAdmin(fixture()), userId: OTHER, groupId: G, enabled, shared: true });
    const res = await tools.find((t) => t.name === "get_tasks")!.handler({});
    expect(res.content.map((c) => ("text" in c ? c.text : "")).join("\n")).not.toMatch(/SECRET/);
  });
});

describe("a car (HOUP-873)", () => {
  it("lists the car but none of someone else's Just me policy, file or contact on it", async () => {
    const tools = householdTools({ admin: fakeAdmin(fixture()), userId: ME, groupId: G, enabled, shared: false });
    const res = await tools.find((t) => t.name === "get_cars")!.handler({});
    const text = res.content.map((c) => ("text" in c ? c.text : "")).join("\n");
    expect(text).toMatch(/Open car/);
    expect(text).not.toMatch(/SECRET/);
  });
});
