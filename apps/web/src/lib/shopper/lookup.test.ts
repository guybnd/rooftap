import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));
vi.mock("@/lib/admin-config", () => ({ resolveServerKey: vi.fn(async () => null) }));

import type { Group, ShopperWant, SourceOffer } from "@homeup/core";
import { fakeAdmin } from "../mcp/fake-admin";
import type { ShopperSource } from "./sources";

const answers: Record<string, () => SourceOffer[]> = {};
const source = (id: string): ShopperSource => ({
  manifest: { id, name: id, regions: "*", capabilities: ["offers"], kind: "api", env: [], attribution: id, homepage: "https://example.com", ratePerMinute: 60 },
  searchOffers: async () => answers[id](),
});
vi.mock("./sources", () => ({ allSources: () => Object.keys(answers).map(source) }));

const { addManualOffer, nothingAnswered, removeManualOffer, runLookup } = await import("./lookup");

const GROUP = { id: "g1", region: "AU", currency: "AUD" } as unknown as Group;
const offer = (store: string, price_cents: number): SourceOffer => ({ store, title: "Robot vacuum", url: null, price_cents, currency: "AUD", in_stock: true });
const down = () => {
  throw new Error("503");
};

type Row = Record<string, unknown>;
let tables: Record<string, Row[]>;
let admin: Parameters<typeof runLookup>[0];
const want = () => tables.shopper_wants[0] as unknown as ShopperWant;
const live = (table: string) => tables[table].filter((r) => !r.deleted).map((r) => `${r.source_id} ${r.store} ${r.price_cents}`);
/** The shared result of today's search is what a second check would reuse. */
const push = vi.fn(async () => ({ sent: 1, pruned: 0 }));
const check = async () => {
  tables.shopper_source_cache = [];
  return runLookup(admin, { ...want() }, GROUP, { push });
};

beforeEach(() => {
  push.mockClear();
  for (const id of Object.keys(answers)) delete answers[id];
  tables = {
    shopper_wants: [{ id: "w1", group_id: "g1", title: "Robot vacuum", target_cents: 45000, status: "watching", best_cents: null, best_store: null, last_checked_at: null }],
    shopper_offers: [],
    shopper_price_snapshots: [],
  };
  let n = 0;
  const base = fakeAdmin(tables) as unknown as { from: (t: string) => Row };
  // The database's own ids and deleted flags, which the lookup reads back.
  admin = {
    from: (table: string) => {
      const b = base.from(table) as { insert: (r: Row[] | Row) => unknown };
      const insert = b.insert;
      b.insert = (r) => insert((Array.isArray(r) ? r : [r]).map((row) => ({ id: `r${++n}`, deleted: false, ...row })));
      return b;
    },
  } as unknown as typeof admin;
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("a price source that is down", () => {
  it("keeps the prices it gave, and leaves the item due", async () => {
    answers.hunt = () => [offer("JB Hi-Fi", 44900)];
    await check();
    expect(want()).toMatchObject({ best_cents: 44900, best_store: "JB Hi-Fi" });
    const checkedAt = "2026-12-01T00:00:00.000Z";
    tables.shopper_wants[0].last_checked_at = checkedAt;

    answers.hunt = down;
    const result = await check();
    expect(result.failed).toEqual(["hunt"]);
    expect(nothingAnswered(result)).toBe(true);
    expect(live("shopper_offers")).toEqual(["hunt JB Hi-Fi 44900"]);
    expect(live("shopper_price_snapshots")).toEqual(["hunt JB Hi-Fi 44900"]);
    expect(want()).toMatchObject({ best_cents: 44900, last_checked_at: checkedAt });
  });

  it("replaces only the prices of the sources that answered, one per store", async () => {
    answers.hunt = () => [offer("JB Hi-Fi", 44900), offer("Bing Lee", 46000)];
    answers.other = () => [offer("Harvey Norman", 47000)];
    await check();
    answers.hunt = down;
    answers.other = () => [offer("JB HI-FI", 43000)];
    await check();
    expect(live("shopper_offers").sort()).toEqual(["hunt Bing Lee 46000", "other JB HI-FI 43000"]);
    expect(want()).toMatchObject({ best_cents: 43000 });
  });

  it("still clears the prices of a source that answers with nothing", async () => {
    answers.hunt = () => [offer("JB Hi-Fi", 44900)];
    await check();
    answers.hunt = () => [];
    expect(nothingAnswered(await check())).toBe(false);
    expect(live("shopper_offers")).toEqual([]);
    expect(want().best_cents).toBeNull();
    expect(want().last_checked_at).not.toBeNull();
  });
});

describe("removing a typed price", () => {
  it("takes it out of the best price and the price history", async () => {
    answers.hunt = () => [offer("JB Hi-Fi", 44900)];
    await check();
    await addManualOffer(admin, want(), GROUP, { store: "Bing Lee", price_cents: 8900, url: null, in_stock: null, typed_by: "u1" });
    expect(want()).toMatchObject({ best_cents: 8900, best_store: "Bing Lee" });
    const typed = tables.shopper_offers.find((o) => o.source_id === "manual")!;
    await removeManualOffer(admin, want(), typed.id as string);
    expect(live("shopper_offers")).toEqual(["hunt JB Hi-Fi 44900"]);
    expect(live("shopper_price_snapshots")).toEqual(["hunt JB Hi-Fi 44900"]);
    expect(want()).toMatchObject({ best_cents: 44900, best_store: "JB Hi-Fi" });
  });
});

describe("a price that drops to the target", () => {
  const price = (cents: number) => (answers.hunt = () => [offer("JB Hi-Fi", cents)]);
  const sent = () => push.mock.calls.map((c) => (c as unknown[]).slice(1));
  beforeEach(() => {
    Object.assign(tables.shopper_wants[0], { target_set_by: "u2", created_by: "u1", best_cents: 47000 });
    tables.group_members = [
      { group_id: "g1", user_id: "u1" },
      { group_id: "g1", user_id: "u2" },
    ];
  });

  it("tells whoever set the target, once per drop", async () => {
    price(44900);
    await check();
    await check();
    expect(sent()).toEqual([[["u2"], { title: "Robot vacuum is $449", body: "Under your $450 target", url: "/shopper/w1", tag: "price-w1" }]]);
    price(46000);
    await check();
    expect(push).toHaveBeenCalledTimes(1);
    price(43000);
    await check();
    expect(push).toHaveBeenCalledTimes(2);
  });

  it("tells them about a price someone else typed, not about their own", async () => {
    const type = (typed_by: string, price_cents: number) => addManualOffer(admin, { ...want() }, GROUP, { store: "Bing Lee", price_cents, url: null, in_stock: null, typed_by }, { push });
    await type("u2", 44000);
    expect(push).not.toHaveBeenCalled();
    tables.shopper_wants[0].best_cents = 47000;
    await type("u1", 43000);
    expect(sent()).toMatchObject([[["u2"], { title: "Robot vacuum is $430" }]]);
  });

  it("does not repeat itself after a day the stores were down", async () => {
    price(44900);
    await check();
    answers.hunt = () => [];
    await check();
    price(44900);
    await check();
    expect(push).toHaveBeenCalledTimes(1);
  });

  it("sends one push when two checks run at the same moment", async () => {
    price(44900);
    tables.shopper_source_cache = [];
    await Promise.all([runLookup(admin, { ...want() }, GROUP, { push }), runLookup(admin, { ...want() }, GROUP, { push })]);
    expect(push).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["the item is kept from them", () => (tables.shopper_wants[0].hidden_from = ["u2"])],
    ["they left the household", () => (tables.group_members = [{ group_id: "g1", user_id: "u1" }])],
    ["they turned it off", () => (tables.user_settings = [{ user_id: "u2", price_alerts: false }])],
    ["it is only an idea now", () => (tables.shopper_wants[0].status = "idea")],
  ])("tells nobody when %s", async (_why, change) => {
    change();
    price(44900);
    await check();
    expect(want().best_cents).toBe(44900);
    expect(push).not.toHaveBeenCalled();
  });
});
