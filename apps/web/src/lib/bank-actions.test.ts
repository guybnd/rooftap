import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

// u2 shares nothing with u1, so u1 never sees or changes u2's payments.
vi.mock("@/lib/up-bank", () => ({
  applyBankLinks: vi.fn(async () => {}),
  bankLinkRows: vi.fn(async () => []),
  visibleBankTransactions: vi.fn(async () => []),
  bankSharing: vi.fn(async (_admin: unknown, viewerId: string) => ({ viewerId, modes: { u2: "none" }, joint: {} })),
}));

import { bankLinkRows } from "@/lib/up-bank";
import { bankCostPreview, filePaymentInCategory, makeCostFromPayment, mergeCostLine, moveShopToCategory } from "./bank-actions";

// Just enough of the admin client for filePaymentInCategory: eq filters,
// maybeSingle reads and updates that patch the matching rows.
type Row = Record<string, unknown>;
function fakeAdmin(tables: Record<string, Row[]>) {
  return {
    from(table: string) {
      const filters: ((r: Row) => boolean)[] = [];
      let patch: Row | null = null;
      const rows = () => (tables[table] ?? []).filter((r) => filters.every((f) => f(r)));
      const b = {
        select: () => b,
        eq: (k: string, v: unknown) => (filters.push((r) => r[k] === v), b),
        neq: (k: string, v: unknown) => (filters.push((r) => r[k] !== v), b),
        in: (k: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[k])), b),
        gte: () => b,
        order: () => b,
        limit: () => b,
        update: (p: Row) => ((patch = p), b),
        delete: () => b,
        upsert: async (r: Row) => ((tables[table] ??= []).push(r), { error: null }),
        insert: (r: Row) => {
          const row = { id: `new-${table}`, ...r };
          (tables[table] ??= []).push(row);
          filters.push((o) => o === row);
          return b;
        },
        single: async () => {
          if (patch) for (const r of rows()) Object.assign(r, patch);
          return { data: rows()[0], error: null };
        },
        maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
        then: (resolve: (v: { data: Row[]; error: null }) => unknown) => {
          if (patch) for (const r of rows()) Object.assign(r, patch);
          return Promise.resolve({ data: rows(), error: null }).then(resolve);
        },
      };
      return b;
    },
  } as unknown as SupabaseClient;
}

const payment = { id: "t1", group_id: "g1", user_id: "u1", amount_cents: -1250, is_transfer: false, cost_item_id: "c1" };

describe("filePaymentInCategory", () => {
  it("moves a shop's own bank line to the new category", async () => {
    const line = { id: "c1", group_id: "g1", name: "The Cookie Box", category: "other", bank_source: "up", deleted: false };
    const admin = fakeAdmin({ bank_transactions: [{ ...payment }], cost_items: [line] });
    const res = await filePaymentInCategory({ admin, userId: "u1", groupId: "g1", shared: false }, "t1", "outing");
    expect(res).toEqual({ ok: { costItemId: "c1", name: "The Cookie Box", movedLine: true } });
    expect(line.category).toBe("outing");
  });

  it("leaves a payment alone when its line is already in that category", async () => {
    const line = { id: "c1", group_id: "g1", name: "Dinners", category: "outing", bank_source: null, deleted: false };
    const admin = fakeAdmin({ bank_transactions: [{ ...payment }], cost_items: [line] });
    const res = await filePaymentInCategory({ admin, userId: "u1", groupId: "g1", shared: false }, "t1", "outing");
    expect(res).toEqual({ ok: { costItemId: "c1", name: "Dinners", movedLine: false } });
  });

  it("moves a payment with a category of its own by that category, so the page changes too", async () => {
    const line = { id: "c1", group_id: "g1", name: "Late Shop", category: "other", bank_source: "up", deleted: false };
    const t = { ...payment, description: "Late Shop", source: "up", external_id: "e1", cost_category: "purchase" as string | null };
    const admin = fakeAdmin({ bank_transactions: [t], cost_items: [line] });
    const caller = { admin, userId: "u1", groupId: "g1", shared: false };
    expect(await filePaymentInCategory(caller, "t1", "outing")).toEqual({ ok: { costItemId: "c1", name: "Late Shop", movedLine: false } });
    expect(t.cost_category).toBe("outing");
    expect(line.category).toBe("other");
    // Back to the line's own category: it follows the line again.
    await filePaymentInCategory(caller, "t1", "other");
    expect(t.cost_category).toBeNull();
  });

  it("lets a new cost line hold the category of the payment it was made from", async () => {
    const t = { ...payment, cost_item_id: null as string | null, description: "Netflix", source: "up", external_id: "e1", occurred_at: "2026-12-10T03:00:00Z", category: "groceries", cost_category: "subscription" as string | null };
    const tables = { bank_transactions: [t], cost_items: [] as Record<string, unknown>[], user_settings: [] };
    await makeCostFromPayment({ admin: fakeAdmin(tables), userId: "u1", groupId: "g1", shared: false }, "t1", {});
    expect(tables.cost_items[0]).toMatchObject({ category: "subscription" });
    expect(t).toMatchObject({ cost_item_id: "new-cost_items", cost_category: null });
  });

  it("refuses someone else's payment", async () => {
    const admin = fakeAdmin({ bank_transactions: [{ ...payment, user_id: "u2" }], cost_items: [] });
    const res = await filePaymentInCategory({ admin, userId: "u1", groupId: "g1", shared: false }, "t1", "outing");
    expect(res).toMatchObject({ status: 403 });
  });
});

describe("moveShopToCategory", () => {
  it("leaves payments the caller can't see alone", async () => {
    const shop = { group_id: "g1", description: "Corner Pharmacy", amount_cents: -900, occurred_at: new Date().toISOString(), is_transfer: false, cost_category: null };
    const mine = { ...shop, id: "t1", user_id: "u1", source: "up", external_id: "e1", cost_item_id: "groceries" };
    const theirs = { ...shop, id: "t2", user_id: "u2", source: "up", external_id: "e2", cost_item_id: "health" };
    const lines = [
      { id: "groceries", group_id: "g1", name: "Groceries", provider: null, bank_source: null, deleted: false },
      { id: "health", group_id: "g1", name: "Health", provider: null, bank_source: null, deleted: false },
    ];
    const admin = fakeAdmin({ bank_transactions: [mine, theirs], cost_items: lines });
    const res = await moveShopToCategory({ admin, userId: "u1", groupId: "g1", shared: false }, "Corner Pharmacy", "outing");
    expect(res).toEqual({ ok: { costItemId: null, ids: ["t1"] } });
    expect(mine.cost_category).toBe("outing");
    expect(theirs.cost_category).toBeNull();
  });
});

describe("the day a new cost line starts", () => {
  // 9 pm UTC: the next morning in Sydney, the same afternoon in New York.
  const paid = { ...payment, source: "up", external_id: "e1", description: "Shop", occurred_at: "2026-12-01T21:00:00.000Z", cost_item_id: null };
  const startOf = async (timezone: string, over: Row, make: (c: { admin: SupabaseClient; userId: string; groupId: string; shared: boolean }) => Promise<unknown>) => {
    const tables = { bank_transactions: [{ ...paid, ...over }], cost_items: [] as Row[], user_settings: [{ user_id: "u1", timezone }] };
    await make({ admin: fakeAdmin(tables), userId: "u1", groupId: "g1", shared: false });
    return tables.cost_items[0].start_date;
  };

  it("is the person's own day the payment was made", async () => {
    for (const make of [
      (c: Parameters<typeof makeCostFromPayment>[0]) => makeCostFromPayment(c, "t1", {}),
      (c: Parameters<typeof makeCostFromPayment>[0]) => moveShopToCategory(c, "Shop", "outing"),
    ]) {
      expect(await startOf("Australia/Sydney", {}, make)).toBe("2026-12-02");
      expect(await startOf("America/New_York", {}, make)).toBe("2026-12-01");
      // A statement's row is its date, kept at midday UTC.
      expect(await startOf("Pacific/Auckland", { source: "csv", occurred_at: "2026-12-01T12:00:00.000Z" }, make)).toBe("2026-12-01");
    }
  });
});

describe("in the household chat (HOUP-1071)", () => {
  it("finds none of the asker's own payments that they don't share", async () => {
    const admin = fakeAdmin({ bank_transactions: [{ ...payment, user_id: "u2" }], cost_items: [] });
    // u2 shares nothing: alone they can open the payment, in the shared chat they can't.
    expect(await bankCostPreview({ admin, userId: "u2", groupId: "g1", shared: false }, "t1")).toHaveProperty("ok");
    expect(await bankCostPreview({ admin, userId: "u2", groupId: "g1", shared: true }, "t1")).toMatchObject({ status: 404 });
  });
});

describe("mergeCostLine (HOUP-1070)", () => {
  const merge = async (from: string, into: string) => {
    vi.mocked(bankLinkRows).mockResolvedValueOnce([
      { cost_item_id: "a", group_id: "g1", match: "Clinic", keep_amount: false, created_by: from, created_at: "" },
      { cost_item_id: "b", group_id: "g1", match: "Rent", keep_amount: true, created_by: into, created_at: "" },
    ]);
    const links: Row[] = [];
    const admin = fakeAdmin({ bank_links: links, bank_transactions: [], cost_items: [{ id: "a", group_id: "g1" }, { id: "b", group_id: "g1" }] });
    await mergeCostLine({ admin, userId: "u1", groupId: "g1", shared: false }, "a", "b");
    return links[0];
  };

  it("makes the person who adds words to someone else's rule its author", async () => {
    expect(await merge("u1", "u2")).toMatchObject({ match: "Rent | Clinic", created_by: "u1" });
  });
  it("keeps the author when one person wrote both rules", async () => {
    expect(await merge("u2", "u2")).toMatchObject({ created_by: "u2" });
  });
});
