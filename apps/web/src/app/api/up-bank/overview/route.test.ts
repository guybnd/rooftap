// The Costs screen's months are the person's own, also for a payment made
// while the clocks stood differently from today.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeCappedServer } from "@homeup/core/src/data/fake-capped-server";

const server = fakeCappedServer({});
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => server.client }));
vi.mock("@/lib/supabase/session", () => ({ getSessionUser: async () => ({ id: "u1" }) }));

import { GET } from "./route";

const read = async (clock: Record<string, string>) => {
  const q = new URLSearchParams({ month: "2026-12-01", from: "2026-11-30T13:00:00Z", to: "2026-12-31T13:00:00Z", scope: "mine", ...clock });
  return (await GET(new Request(`https://x/api/up-bank/overview?${q}`))).json();
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-23T01:00:00Z"));
  for (const table of Object.keys(server.tables)) delete server.tables[table];
  server.tables.group_members = [{ user_id: "u1", group_id: "g1" }];
  server.tables.groups = [{ id: "g1", region: "AU", currency: "AUD" }];
  server.tables.bank_transactions = [
    // 11:30 pm on 31 July in Melbourne, on winter time.
    { id: "t1", group_id: "g1", user_id: "u1", source: "up", external_id: "e1", account_id: "a1", account_name: "Spending", description: "Late Shop", message: null, raw_text: null, tags: [], amount_cents: -1000, currency: "AUD", category: null, parent_category: null, status: "SETTLED", is_transfer: false, hidden: false, cost_item_id: null, link_kind: null, occurred_at: "2026-07-31T13:30:00Z" },
  ];
});

describe("a payment late on the last day of a winter month", () => {
  it("stays in that month when it is read in summer", async () => {
    expect((await read({ tz: "-660", zone: "Australia/Melbourne" })).ledger.map((r: { month: string }) => r.month)).toEqual(["2026-07"]);
  });

  it("still answers an app that sends no zone, or one nobody knows", async () => {
    expect((await read({ tz: "-600" })).ledger.map((r: { month: string }) => r.month)).toEqual(["2026-07"]);
    expect((await read({ tz: "-600", zone: "Mars/Base" })).ledger.map((r: { month: string }) => r.month)).toEqual(["2026-07"]);
  });
});
