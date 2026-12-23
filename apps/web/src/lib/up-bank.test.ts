import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { applyBankLinks, bankLinkRows, emptyBankLineCopies, insertBankLines, upSignatureValid, upWebhookUrl } from "./up-bank";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fakeCappedServer } from "@homeup/core/src/data/fake-capped-server";

describe("upSignatureValid", () => {
  const body = JSON.stringify({ data: { attributes: { eventType: "PING" } } });
  const secret = "s3cret";
  const good = createHmac("sha256", secret).update(body).digest("hex");

  it("takes Up's HMAC of the raw body", () => {
    expect(upSignatureValid(body, good, secret)).toBe(true);
    expect(upSignatureValid(body, good.toUpperCase(), secret)).toBe(true);
  });
  it("refuses a missing, wrong or other-secret signature", () => {
    expect(upSignatureValid(body, null, secret)).toBe(false);
    expect(upSignatureValid(body, "abc", secret)).toBe(false);
    expect(upSignatureValid(body, good, "other")).toBe(false);
    expect(upSignatureValid(`${body} `, good, secret)).toBe(false);
  });
});

describe("upWebhookUrl", () => {
  it("builds the webhook address on a public https server", () => {
    expect(upWebhookUrl("https://homeup.vercel.app", "abc")).toBe("https://homeup.vercel.app/api/up-bank/webhook/abc");
  });
  it("gives none for a server Up can't reach", () => {
    expect(upWebhookUrl("http://rooftap.example.com", "abc")).toBeNull();
    expect(upWebhookUrl("https://localhost:3000", "abc")).toBeNull();
    expect(upWebhookUrl("https://rooftap.local", "abc")).toBeNull();
    expect(upWebhookUrl("https://192.168.1.20", "abc")).toBeNull();
    expect(upWebhookUrl("not a url", "abc")).toBeNull();
  });
});

describe("emptyBankLineCopies", () => {
  const now = Date.parse("2026-11-04T03:00:00Z");
  const line = (id: string, provider: string | null, created_at: string) => ({ id, provider, created_at });

  it("drops the empty copy and keeps the line with the payment", () => {
    const lines = [
      line("a", "Melbourne Airport", "2026-10-24T21:59:46.032Z"),
      line("b", "Melbourne Airport", "2026-10-24T21:59:46.047Z"),
    ];
    expect(emptyBankLineCopies(lines, new Map([["b", 1]]), now)).toEqual([{ keep: "b", drop: ["a"] }]);
  });
  it("matches payees without minding case or spaces", () => {
    const lines = [line("a", "AAMI", "2026-10-28T06:27:51Z"), line("b", " aami ", "2026-10-28T06:27:52Z")];
    expect(emptyBankLineCopies(lines, new Map([["a", 1]]), now)).toEqual([{ keep: "a", drop: ["b"] }]);
  });
  it("keeps the oldest when every copy is empty", () => {
    const lines = [line("b", "Snag", "2026-10-29T06:07:32.369Z"), line("a", "Snag", "2026-10-29T06:07:32.359Z")];
    expect(emptyBankLineCopies(lines, new Map(), now)).toEqual([{ keep: "a", drop: ["b"] }]);
  });
  it("leaves lines that both have payments, and single lines", () => {
    const lines = [line("a", "Coles", "2026-10-01T00:00:00Z"), line("b", "Coles", "2026-10-02T00:00:00Z"), line("c", "Aldi", "2026-10-02T00:00:00Z")];
    expect(emptyBankLineCopies(lines, new Map([["a", 2], ["b", 1]]), now)).toEqual([]);
  });
  it("waits before dropping a copy a run may still be filing", () => {
    const lines = [line("a", "Lobby", "2026-11-04T02:58:00Z"), line("b", "Lobby", "2026-11-04T02:58:01Z")];
    expect(emptyBankLineCopies(lines, new Map([["a", 1]]), now)).toEqual([]);
  });
});

describe("insertBankLines", () => {
  // A fake cost_items table with the database's uniq_bank_payee_line rule.
  function fakeAdmin(existing: { id: string; group_id: string; provider: string; bank_payee_key: string | null; deleted: boolean }[]) {
    const rows = [...existing];
    let next = 1;
    const insertOne = (line: Record<string, unknown>) => {
      const clash = rows.some((r) => !r.deleted && r.bank_payee_key && r.group_id === line.group_id && r.bank_payee_key === line.bank_payee_key);
      if (clash) return { data: null, error: { code: "23505", message: "duplicate key value violates unique constraint" } };
      const row = { id: `new${next++}`, group_id: line.group_id as string, provider: line.provider as string, bank_payee_key: (line.bank_payee_key as string) ?? null, deleted: false };
      rows.push(row);
      return { data: { id: row.id, provider: row.provider }, error: null };
    };
    const admin = {
      from: () => ({
        insert: (input: Record<string, unknown> | Record<string, unknown>[]) => ({
          select: () => {
            if (Array.isArray(input)) {
              if (input.some((l) => rows.some((r) => !r.deleted && r.bank_payee_key === l.bank_payee_key && r.group_id === l.group_id))) {
                return Promise.resolve({ data: null, error: { code: "23505", message: "duplicate" } });
              }
              return Promise.resolve({ data: input.map((l) => insertOne(l).data), error: null });
            }
            return { single: () => Promise.resolve(insertOne(input)) };
          },
        }),
        select: () => {
          const filters: Record<string, unknown> = {};
          const q = {
            eq: (col: string, val: unknown) => {
              filters[col] = val;
              return q;
            },
            maybeSingle: () => {
              const hit = rows.find((r) => Object.entries(filters).every(([k, v]) => (r as Record<string, unknown>)[k] === v));
              return Promise.resolve({ data: hit ? { id: hit.id, provider: hit.provider } : null, error: null });
            },
          };
          return q;
        },
      }),
    };
    return { admin: admin as unknown as SupabaseClient, rows };
  }

  it("uses the line another run made first for the same payee", async () => {
    const { admin, rows } = fakeAdmin([{ id: "first", group_id: "g", provider: "LUNE FITZROY", bank_payee_key: "LUNE FITZROY", deleted: false }]);
    const made = await insertBankLines(admin, [
      { group_id: "g", name: "Lune Fitzroy", provider: "LUNE FITZROY", bank_payee_key: "LUNE FITZROY" },
      { group_id: "g", name: "Aldi", provider: "ALDI", bank_payee_key: "ALDI" },
    ]);
    expect(made).toEqual([
      { id: "first", provider: "LUNE FITZROY" },
      { id: "new1", provider: "ALDI" },
    ]);
    expect(rows.filter((r) => r.bank_payee_key === "LUNE FITZROY")).toHaveLength(1);
  });

  it("inserts the whole batch when nothing clashes", async () => {
    const { admin } = fakeAdmin([]);
    const made = await insertBankLines(admin, [{ group_id: "g", name: "Aldi", provider: "ALDI", bank_payee_key: "ALDI" }]);
    expect(made).toEqual([{ id: "new1", provider: "ALDI" }]);
  });
});

describe("applyBankLinks (HOUP-1070)", () => {
  type Row = Record<string, unknown>;
  // Just enough of the admin client: the filters these passes use, and updates in place.
  function memoryAdmin(tables: Record<string, Row[]>) {
    return {
      from(table: string) {
        const filters: ((r: Row) => boolean)[] = [];
        let patch: Row | null = null;
        const rows = () => (tables[table] ?? []).filter((r) => filters.every((f) => f(r)));
        const b: Record<string, unknown> = {
          eq: (k: string, v: unknown) => (filters.push((r) => r[k] === v), b),
          neq: (k: string, v: unknown) => (filters.push((r) => r[k] !== v), b),
          in: (k: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[k])), b),
          not: (k: string) => (filters.push((r) => r[k] != null), b),
          update: (p: Row) => ((patch = p), b),
          maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
          then: (resolve: (v: unknown) => unknown) => {
            const hit = rows();
            if (patch) for (const r of hit) Object.assign(r, patch);
            return Promise.resolve({ data: hit, error: null }).then(resolve);
          },
        };
        for (const same of ["select", "order", "limit", "or", "gte", "lt", "gt", "is"]) b[same] ??= () => b;
        return b;
      },
    } as unknown as SupabaseClient;
  }

  const run = async (ruleBy: string, aliceShares: "none" | "all") => {
    const line = { id: "c1", group_id: "g1", name: "Line", amount: 1, cadence: "one_off", is_estimate: true, category: "other", start_date: null, bank_source: "up", deleted: false };
    await applyBankLinks(
      memoryAdmin({
        bank_links: [{ cost_item_id: "c1", group_id: "g1", match: "clinic", keep_amount: false, created_by: ruleBy }],
        bank_transactions: [
          { id: "t1", group_id: "g1", user_id: "alice", source: "up", external_id: "e1", account_id: "a1", account_name: "Alice", description: "CITY CLINIC", raw_text: null, tags: [], amount_cents: -43210, is_transfer: false, hidden: false, status: "SETTLED", cost_item_id: null, link_kind: null, occurred_at: new Date(Date.now() - 86_400_000).toISOString() },
        ],
        cost_items: [line],
        up_bank_connections: [{ user_id: "alice", group_id: "g1", share_mode: aliceShares }],
      }),
      "g1",
    );
    return line.amount;
  };

  it("never puts a housemate's unshared payment on a shared line because of someone else's rule", async () => {
    expect(await run("bob", "none")).toBe(1);
  });
  it("still follows the person's own rule, and payments they share", async () => {
    expect(await run("alice", "none")).toBe(43210);
    expect(await run("bob", "all")).toBe(43210);
  });

  describe("after a cost line was deleted", () => {
    const at = new Date(Date.now() - 86_400_000).toISOString();
    const line = { group_id: "g1", amount: 1000, cadence: "monthly", is_estimate: false, category: "subscription", start_date: "2026-10-01", bank_source: null, provider: "Netflix" };
    const payment = { id: "t1", group_id: "g1", user_id: "alice", source: "up", external_id: "e1", account_id: "a1", account_name: "2Up Spending", description: "NETFLIX", raw_text: null, tags: [], amount_cents: -1000, is_transfer: false, hidden: false, status: "SETTLED", cost_item_id: "old", link_kind: "rule", occurred_at: at };
    const rule = (id: string, deleted: boolean) => ({ cost_item_id: id, group_id: "g1", match: "NETFLIX", keep_amount: false, created_by: "alice", created_at: deleted ? "2026-10-01T00:00:00Z" : "2026-12-01T00:00:00Z", cost_items: { deleted } });
    const connection = { user_id: "alice", group_id: "g1", share_mode: "all", auto_costs: true };
    const household = (over: Record<string, Row[]>) =>
      fakeCappedServer({
        bank_links: [rule("old", true)],
        bank_transactions: [{ ...payment }],
        cost_items: [{ ...line, id: "old", name: "Netflix", deleted: true }],
        up_bank_connections: [connection],
        bank_accounts: [{ user_id: "alice", group_id: "g1", source: "up", external_id: "a1", name: "2Up Spending", ownership: "JOINT" }],
        ...over,
      });

    it("gives the payee's payments to the line that has the rule now", async () => {
      const server = household({ bank_links: [rule("old", true), rule("new", false)], cost_items: [{ ...line, id: "old", name: "Netflix", deleted: true }, { ...line, id: "new", name: "Streaming", deleted: false }] });
      await applyBankLinks(server.client as never, "g1");
      expect(server.tables.bank_transactions[0].cost_item_id).toBe("new");
      // Kept for Undo, and out of what the app reads.
      expect(server.tables.bank_links).toHaveLength(2);
      expect((await bankLinkRows(server.client as never, "g1")).map((r) => r.cost_item_id)).toEqual(["new"]);
    });

    it("does not file the payee under a new line of its own", async () => {
      const server = household({});
      await applyBankLinks(server.client as never, "g1");
      expect(server.tables.bank_transactions[0].cost_item_id).toBeNull();
      expect(server.tables.cost_items).toHaveLength(1);
      // The same payment with no such rule does get a line, so the check above means something.
      const other = household({ bank_links: [], bank_transactions: [{ ...payment, cost_item_id: null, link_kind: null }] });
      await applyBankLinks(other.client as never, "g1");
      expect(other.tables.cost_items).toHaveLength(2);
    });
  });
});
