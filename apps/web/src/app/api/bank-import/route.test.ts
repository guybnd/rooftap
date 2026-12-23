// A statement can hold up to 10,000 payments, and the API answers a read with
// at most 1000 rows. The account's count and first day, and what a second
// import of the same file says is new, must not stop at 1000.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CSV_READING, readBankCsv } from "@homeup/core";
import { fakeCappedServer } from "@homeup/core/src/data/fake-capped-server";

const server = fakeCappedServer({});
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => server.client }));
vi.mock("@/lib/supabase/session", () => ({ getSessionUser: async () => ({ id: "u1" }) }));

import { visibleBankTransactions } from "@/lib/up-bank";
import { GET, POST } from "./route";

const DAY = 86_400_000;
const FIRST = Date.UTC(2025, 10, 16);
/** `n` payments, five a day from 16 Nov 2025. */
const payments = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    date: new Date(FIRST + Math.floor(i / 5) * DAY).toISOString().slice(0, 10),
    description: `Shop ${i}`,
    amountCents: -1000 - i,
    balanceCents: null,
  }));
const post = async (transactions: unknown[]) =>
  (await POST(new Request("https://x/api/bank-import", { method: "POST", body: JSON.stringify({ accountName: "Everyday", joint: true, transactions }) }))).json();

beforeEach(() => {
  for (const table of Object.keys(server.tables)) delete server.tables[table];
  server.tables.group_members = [{ user_id: "u1", group_id: "g1" }];
  server.tables.groups = [{ id: "g1", region: "AU", currency: "AUD" }];
  server.tables.bank_feed_settings = [{ user_id: "u1", group_id: "g1", share_mode: "all", auto_costs: false }];
});

describe("the balance after an import", () => {
  const row = (date: string, amountCents: number, balanceCents: number | null) => ({ date, description: `P ${date} ${amountCents}`, amountCents, balanceCents });
  const balance = () => server.tables.bank_accounts.map((a) => [a.balance_cents, a.has_balance]);

  it("is the newest statement's closing one, whatever is imported after it", async () => {
    // Newest first, two payments on the last day: 920.00, then 1,000.00.
    await post([row("2026-12-23", 8_000, 100_000), row("2026-12-23", -5_000, 92_000), row("2026-12-20", -1_000, 97_000)]);
    expect(balance()).toEqual([[100_000, true]]);
    await post([row("2026-11-02", -500, 55_500), row("2026-11-01", -500, 56_000)]);
    expect(balance()).toEqual([[100_000, true]]);
    await post([row("2026-12-24", -100, null)]);
    expect(balance()).toEqual([[100_000, true]]);
    await post([row("2026-12-24", -200, 99_700), row("2026-12-25", -700, 99_000)]);
    expect(balance()).toEqual([[99_000, true]]);
  });

  it("stays unknown when no statement has one", async () => {
    await post([row("2026-12-24", -100, null)]);
    expect(balance()).toEqual([[0, false]]);
  });
});

describe("the day of an imported payment", () => {
  it("is on the statement's date in every time zone people live in", async () => {
    await post([{ date: "2026-12-31", description: "Rent", amountCents: -1, balanceCents: null }]);
    const at = new Date(server.tables.bank_transactions[0].occurred_at);
    for (const timeZone of ["Pacific/Auckland", "Pacific/Honolulu", "Australia/Sydney", "UTC"]) {
      expect(at.toLocaleDateString("en-CA", { timeZone })).toBe("2026-12-31");
    }
  });
});

describe("a statement that was imported before the app read it better", () => {
  const post = async (body: object) =>
    (await POST(new Request("https://x/api/bank-import", { method: "POST", body: JSON.stringify({ accountName: "Card", joint: true, ...body }) }))).json();
  const file = "Details,Posting Date,Description,Amount\nDEBIT,12/05/2026,SHOP 123,-5.75\nDEBIT,12/05/2026,GYM,-5.75\nCREDIT,12/03/2026,PAYROLL,2000.00";
  const old = [["2026-05-12", "DEBIT", -575], ["2026-05-12", "DEBIT", -575], ["2026-03-12", "CREDIT", 200_000]].map(([date, description, amountCents]) => ({ date, description, amountCents, balanceCents: null }));

  it("adds no copies: its payments get the right name and day, and keep their cost line", async () => {
    expect(await post({ transactions: old })).toMatchObject({ added: 3, existing: 0 });
    Object.assign(server.tables.bank_transactions[1], { cost_item_id: "gym", link_kind: "manual" });
    const longer = `${file}\nDEBIT,12/01/2026,RENT,-900.00`;
    const again = () => post({ transactions: readBankCsv(longer, "US")!.transactions, reading: CSV_READING });
    expect(await again()).toMatchObject({ added: 1, existing: 3 });
    expect(await again()).toMatchObject({ added: 0, existing: 4 });
    expect(server.tables.bank_transactions.map((t) => [t.occurred_at.slice(0, 10), t.description, t.cost_item_id ?? null])).toEqual([
      ["2026-12-05", "SHOP 123", null], ["2026-12-05", "GYM", "gym"], ["2026-12-03", "PAYROLL", null], ["2026-12-01", "RENT", null],
    ]);
  });
});

describe("a bank file with more payments than one read returns", () => {
  it("counts them all, and finds nothing new the second time", async () => {
    const file = payments(1200);
    const first = await post(file);
    expect(first).toMatchObject({ added: 1200, existing: 0 });
    expect(first.status.accounts).toMatchObject([{ name: "Everyday", count: 1200, from: "2025-11-16", to: "2026-07-13" }]);

    expect(await post(file)).toMatchObject({ added: 0, existing: 1200 });
    expect((await (await GET(new Request("https://x/api/bank-import"))).json()).accounts[0].count).toBe(1200);
  });

  it("hands Costs every payment of the year, newest first", async () => {
    await post(payments(1500));
    const rows = await visibleBankTransactions(server.client as never, { userId: "u1", groupId: "g1", scope: "all", from: new Date(FIRST).toISOString() });
    expect(rows).toHaveLength(1500);
    expect(rows[1499].occurred_at.slice(0, 10)).toBe("2025-11-16");
    // A page of the Money list still stops where it asks to.
    expect(await visibleBankTransactions(server.client as never, { userId: "u1", groupId: "g1", scope: "all", limit: 100 })).toHaveLength(100);
  });

  it("applies a link rule to the oldest payments too", async () => {
    await post(payments(1500));
    server.tables.bank_links = [{ cost_item_id: "c1", group_id: "g1", match: "Shop 3", keep_amount: false, created_by: "u1", created_at: "2026-01-01T00:00:00Z" }];
    const { applyBankLinks } = await import("@/lib/up-bank");
    await applyBankLinks(server.client as never, "g1");
    const oldest = server.tables.bank_transactions.find((t) => t.description === "Shop 3")!;
    expect(oldest.cost_item_id).toBe("c1");
  });
});
