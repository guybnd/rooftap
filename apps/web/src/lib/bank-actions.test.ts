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
import { bankCostPreview, filePaymentInCategory, mergeCostLine, moveShopToCategory } from "./bank-actions";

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
        in: (k: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[k])), b),
        gte: () => b,
        order: () => b,
        limit: () => b,
        update: (p: Row) => ((patch = p), b),
        delete: () => b,
        upsert: async (r: Row) => ((tables[table] ??= []).push(r), { error: null }),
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
    const line = { id: "c1", group_id: "g1", name: "The Cookie Box", category: "other", bank_source: "up" };
    const admin = fakeAdmin({ bank_transactions: [{ ...payment }], cost_items: [line] });
    const res = await filePaymentInCategory({ admin, userId: "u1", groupId: "g1", shared: false }, "t1", "outing");
    expect(res).toEqual({ ok: { costItemId: "c1", name: "The Cookie Box", movedLine: true } });
    expect(line.category).toBe("outing");
  });

  it("leaves a payment alone when its line is already in that category", async () => {
    const line = { id: "c1", group_id: "g1", name: "Dinners", category: "outing", bank_source: null };
    const admin = fakeAdmin({ bank_transactions: [{ ...payment }], cost_items: [line] });
    const res = await filePaymentInCategory({ admin, userId: "u1", groupId: "g1", shared: false }, "t1", "outing");
    expect(res).toEqual({ ok: { costItemId: "c1", name: "Dinners", movedLine: false } });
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
