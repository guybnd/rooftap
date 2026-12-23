import { describe, expect, it, vi } from "vitest";

const admin = vi.hoisted(() => vi.fn(() => { throw new Error("no admin in this test"); }));
vi.mock("@/lib/supabase/session", () => ({ getSessionUser: async () => ({ id: "u1" }) }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: admin }));

const { stored } = vi.hoisted(() => ({ stored: new Set<string>() }));
vi.mock("@/lib/demo-account/reset", () => ({ isDemoUser: () => false }));
vi.mock("@/lib/files/server-files", () => ({
  serverFiles: () => ({
    list: async (area: string, folder: string) => [...stored].filter((k) => k.startsWith(`${area}/${folder}/`)).map((k) => k.slice(area.length + 1)),
    remove: async (area: string, paths: string[]) => paths.forEach((p) => stored.delete(`${area}/${p}`)),
  }),
}));

import { POST } from "./route";

describe("POST /api/account/delete", () => {
  it("refuses a cross-site form body that is not JSON", async () => {
    const res = await POST(new Request("https://app.test/api/account/delete", {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: JSON.stringify({ confirm: "delete" }),
    }));
    expect(res.status).toBe(415);
    expect(admin).not.toHaveBeenCalled();
  });

  it("removes the files people brought into the household, and leaves the ones someone took away", async () => {
    const HOME = "11111111-1111-4111-8111-111111111111";
    const OLD = "22222222-2222-4222-8222-222222222222";
    const OTHER = "33333333-3333-4333-8333-333333333333";
    let moves: { path: string; group_id: string | null }[] = [
      { path: OLD, group_id: HOME },
      { path: `${OTHER}/d3/brought.pdf`, group_id: HOME },
      { path: `${HOME}/d4/taken.pdf`, group_id: OTHER },
    ];
    const keep = [`documents/${HOME}/d4/taken.pdf`, `documents/${OTHER}/d5/theirs.pdf`];
    stored.clear();
    for (const k of [...keep, `documents/${HOME}/d1/a.pdf`, `recipe-photos/${OLD}/r1.jpg`, `apartment-photos/pdf-extracts/${OLD}/p.jpg`, `documents/${OTHER}/d3/brought.pdf`]) stored.add(k);
    const query = (rows: typeof moves) => {
      const q = {
        select: () => q,
        eq: () => q,
        in: (_: string, ids: string[]) => ((rows = rows.filter((r) => ids.includes(String(r.group_id)))), q),
        like: (_: string, p: string) => ((rows = rows.filter((r) => r.path.startsWith(p.slice(0, -1)))), q),
        order: () => q,
        limit: () => q,
        range: () => q,
        then: (done: (v: { data: typeof moves; error: null }) => unknown) => done({ data: rows, error: null }),
      };
      return q;
    };
    admin.mockReturnValueOnce({
      from: (table: string) => query(table === "household_files_moved" ? moves : []),
      rpc: async (name: string) => {
        if (name === "account_deletion_plan_for") return { data: [{ group_id: HOME, outcome: "deleted" }], error: null };
        // Once the household is deleted, what moved into it is nobody's.
        moves = moves.map((m) => (m.group_id === HOME ? { ...m, group_id: null } : m));
        return { data: [HOME], error: null };
      },
      auth: { admin: { deleteUser: async () => ({ data: null, error: null }) } },
    } as never);
    const res = await POST(new Request("https://app.test/api/account/delete", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ confirm: "delete" }),
    }));
    expect(res.status).toBe(200);
    expect([...stored].sort()).toEqual(keep.sort());
  });
});
