import { beforeEach, describe, expect, it, vi } from "vitest";

// HOUP-1102: who may change a connected app's level, through the real routes
// against a small in-memory table.
type Row = Record<string, unknown>;
const tables: Record<string, Row[]> = {};
let insertError: string | null = null;
let user: { id: string } | null = null;

function from(table: string) {
  const rows = (tables[table] ??= []);
  const tests: ((r: Row) => boolean)[] = [];
  let patch: Row | null = null;
  const run = () => {
    const hit = rows.filter((r) => tests.every((t) => t(r)));
    if (patch) hit.forEach((r) => Object.assign(r, patch));
    return hit;
  };
  const q: Record<string, unknown> = {
    select: () => q,
    order: () => q,
    limit: () => q,
    eq: (k: string, v: unknown) => (tests.push((r) => r[k] === v), q),
    is: (k: string, v: unknown) => (tests.push((r) => (r[k] ?? null) === v), q),
    update: (v: Row) => ((patch = v), q),
    insert: async (v: Row) => insertError ? { error: { message: insertError } } : (rows.push({ id: `new-${rows.length}`, revoked_at: null, ...v }), { error: null }),
    maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
    then: (resolve: (v: unknown) => void) => resolve({ data: run(), error: null }),
  };
  return q;
}
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ from }) }));
vi.mock("@/lib/supabase/session", () => ({ getSessionUser: async () => user }));

import * as connections from "@/app/api/oauth/connections/route";
import * as pat from "@/app/api/pat/route";

const req = (body: unknown) => new Request("http://localhost/x", { method: "PATCH", body: JSON.stringify(body) });

beforeEach(() => {
  user = { id: "user-a" };
  insertError = null;
  tables.oauth_tokens = [
    { id: "app-a", user_id: "user-a", revoked_at: null, access: "full" },
    { id: "app-b", user_id: "user-b", revoked_at: null, access: "read" },
    { id: "gone", user_id: "user-a", revoked_at: "2026-01-01", access: "read" },
  ];
  tables.personal_access_tokens = [{ id: "pat-a", user_id: "user-a", label: "k", revoked_at: null, expires_at: null, access: "read" }];
});

describe("changing an app's level", () => {
  it("changes the person's own app, and the list shows it", async () => {
    expect((await connections.PATCH(req({ id: "app-a", access: "files" }))).status).toBe(200);
    const { connections: list } = await (await connections.GET()).json();
    expect(list).toMatchObject([{ id: "app-a", access: "files" }]);
  });

  it("answers not found for someone else's app or a disconnected one, and changes nothing", async () => {
    for (const id of ["app-b", "gone", "nope"]) {
      expect((await connections.PATCH(req({ id, access: "full" }))).status).toBe(404);
    }
    expect(tables.oauth_tokens.map((r) => r.access)).toEqual(["full", "read", "read"]);
  });

  it("refuses an unknown level and a signed-out caller", async () => {
    expect((await connections.PATCH(req({ id: "app-a", access: "owner" }))).status).toBe(400);
    expect((await pat.PATCH(req({}))).status).toBe(400);
    user = null;
    expect((await connections.PATCH(req({ id: "app-a", access: "read" }))).status).toBe(401);
    expect((await pat.PATCH(req({ access: "full" }))).status).toBe(401);
  });

  it("keeps a bot API key's level when the key is refreshed or replaced after it expired", async () => {
    await pat.PUT(req({}));
    expect(tables.personal_access_tokens.at(-1)).toMatchObject({ revoked_at: null, access: "read" });
    tables.personal_access_tokens.at(-1)!.expires_at = "2020-01-01T00:00:00Z";
    await pat.POST(req({}));
    expect(tables.personal_access_tokens.filter((r) => r.revoked_at === null)).toMatchObject([{ access: "read" }]);
  });

  it("makes no new key when a refresh finds none to replace, so a level can't come back as full", async () => {
    // The first refresh revokes the key, then fails to make the new one.
    insertError = "database is away";
    await expect(pat.PUT(req({}))).rejects.toThrow("database is away");
    insertError = null;
    expect((await pat.PUT(req({}))).status).toBe(409);
    expect(tables.personal_access_tokens.filter((r) => r.revoked_at === null)).toEqual([]);
  });

  it("gives a refreshed key the least level when two were active", async () => {
    tables.personal_access_tokens.push({ id: "pat-b", user_id: "user-a", label: "k", revoked_at: null, expires_at: null, access: "full" });
    await pat.PUT(req({}));
    expect(tables.personal_access_tokens.filter((r) => r.revoked_at === null)).toMatchObject([{ access: "read" }]);
  });

  it("changes the bot API key's level", async () => {
    expect((await pat.PATCH(req({ access: "files" }))).status).toBe(200);
    expect((await (await pat.GET()).json()).pat.access).toBe("files");
  });
});
