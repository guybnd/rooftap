import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// /api/storage on the file gate (HOUP-848, .docs/r2-storage.md). Requests by
// item go through the gate; requests by path from older apps only use the
// path to find the document row, and the gate checks that row. Either way a
// member of another household gets "not found".

const getSessionUserMock = vi.fn();
vi.mock("@/lib/supabase/session", () => ({ getSessionUser: getSessionUserMock }));

type Row = Record<string, unknown>;
let tables: Record<string, Row[]> = {};
let usedBytes = 0;
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    // As the database does (20261223060000_usage_limits.sql).
    rpc: async (fn: string, a: { p_bytes?: number; p_limit?: number }) => ({ data: fn === "hold_document_bytes" ? usedBytes + a.p_bytes! <= a.p_limit! : usedBytes, error: null }),
    from: (table: string) => {
      const filters: [string, unknown][] = [];
      const run = () => (tables[table] ?? []).filter((r) => filters.every(([c, v]) => (v && typeof v === "object" && "contains" in v ? (v.contains as unknown[]).every((x) => ((r[c] as unknown[]) ?? []).includes(x)) : v && typeof v === "object" && "startsWith" in v ? String(r[c]).startsWith(v.startsWith as string) : r[c] === v)));
      const q = {
        select: () => q,
        eq: (col: string, val: unknown) => (filters.push([col, val]), q),
        contains: (col: string, vals: unknown[]) => (filters.push([col, { contains: vals }]), q),
        like: (col: string, pattern: string) => (filters.push([col, { startsWith: pattern.slice(0, -1) }]), q),
        order: () => q,
        range: () => q,
        not: () => q,
        maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
        then: (resolve: (v: unknown) => unknown) => resolve({ data: run(), error: null }),
      };
      return q;
    },
  }),
}));

const s3Keys = new Set<string>();
const removed: string[] = [];
let s3Configured = true;
function fakeStore(name: "s3" | "supabase", keys: Set<string>) {
  return {
    name,
    uploadUrl: async (key: string, mimeType: string) => ({ url: `${name}://put/${key}`, headers: { "Content-Type": mimeType } }),
    viewUrl: async (key: string) => `${name}://get/${key}`,
    exists: async (key: string) => keys.has(key),
    get: async () => null,
    put: async () => undefined,
    remove: async (ks: string[]) => void removed.push(...ks.map((k) => `${name}:${k}`)),
    list: async () => [],
  };
}
vi.mock("@/lib/files/store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/files/store")>()),
  defaultStores: () =>
    s3Configured
      ? { primary: fakeStore("s3", s3Keys), fallback: fakeStore("supabase", new Set()) }
      : { primary: fakeStore("supabase", new Set()), fallback: null },
}));

const MINE = "11111111-1111-4111-8111-111111111111";
const THEIRS = "22222222-2222-4222-8222-222222222222";
const DOC = "33333333-3333-4333-8333-333333333333";
const THEIR_DOC = "44444444-4444-4444-8444-444444444444";
const NEW_DOC = "55555555-5555-4555-8555-555555555555";
const PATH = `${MINE}/${DOC}/f.pdf`;
const THEIR_PATH = `${THEIRS}/${THEIR_DOC}/f.pdf`;

async function call(body: unknown) {
  const { POST } = await import("./route");
  const res = await POST(new Request("https://example.com/api/storage", { method: "POST", body: JSON.stringify(body) }));
  return { status: res.status, json: await res.json() };
}

beforeAll(async () => {
  await import("./route");
});

beforeEach(() => {
  s3Configured = true;
  usedBytes = 0;
  removed.length = 0;
  s3Keys.clear();
  s3Keys.add(`documents/${PATH}`);
  s3Keys.add(`documents/${THEIR_PATH}`);
  tables = {
    group_members: [
      { group_id: MINE, user_id: "me" },
      { group_id: THEIRS, user_id: "them" },
    ],
    group_entitlements: [],
    documents: [
      { id: DOC, group_id: MINE, storage_path: PATH, source: "upload", deleted: false },
      { id: THEIR_DOC, group_id: THEIRS, storage_path: THEIR_PATH, source: "upload", deleted: false },
    ],
  };
  getSessionUserMock.mockResolvedValue({ id: "me" });
});

describe("POST /api/storage, by item", () => {
  it("401s without a signed-in user", async () => {
    getSessionUserMock.mockResolvedValue(null);
    expect((await call({ op: "view", kind: "document", id: DOC })).status).toBe(401);
  });

  it("gives a member a link to their household's document", async () => {
    expect(await call({ op: "view", kind: "document", id: DOC })).toEqual({ status: 200, json: { url: `s3://get/documents/${PATH}` } });
  });

  it("answers not found for another household's document, and deletes nothing", async () => {
    expect((await call({ op: "view", kind: "document", id: THEIR_DOC })).status).toBe(404);
    expect((await call({ op: "delete", kind: "document", id: THEIR_DOC })).status).toBe(404);
    expect(removed).toEqual([]);
  });

  it("names the upload path itself, in the person's household folder", async () => {
    const { status, json } = await call({ op: "upload", kind: "document", groupId: MINE, itemId: NEW_DOC, filename: "../x.pdf", mimeType: "application/pdf", sizeBytes: 10 });
    expect(status).toBe(200);
    expect(json.path).toMatch(new RegExp(`^${MINE}/${NEW_DOC}/[0-9a-f-]{36}-.+\\.pdf$`));
    expect(json.path).not.toContain("..");
    expect(json.url).toBe(`s3://put/documents/${json.path}`);
  });

  it("refuses an upload into another household", async () => {
    expect((await call({ op: "upload", kind: "document", groupId: THEIRS, itemId: NEW_DOC, filename: "x.pdf", mimeType: "application/pdf", sizeBytes: 10 })).status).toBe(404);
  });

  it("refuses an upload past the household's plan", async () => {
    usedBytes = 2 * 1024 ** 3;
    const res = await call({ op: "upload", kind: "document", groupId: MINE, itemId: NEW_DOC, filename: "x.pdf", mimeType: "application/pdf", sizeBytes: 2048 });
    expect(res).toEqual({ status: 400, json: { error: "Your household's 2 GB of document storage is full. Delete some documents to make room.", refused: true } });
  });

  it("works the same on a self-hosted server, through Supabase", async () => {
    s3Configured = false;
    expect((await call({ op: "view", kind: "document", id: DOC })).status).toBe(404); // the fake Supabase store has no file
  });

  it("rejects an unknown kind", async () => {
    expect((await call({ op: "view", kind: "anything", id: DOC })).status).toBe(400);
  });
});

describe("POST /api/storage, by path (apps from before the gate)", () => {
  it("gives a member the R2 link for a document row's file", async () => {
    expect((await call({ op: "view", bucket: "documents", path: PATH })).json).toEqual({ provider: "r2", url: `s3://get/documents/${PATH}` });
  });

  it("sends the app to Supabase when the file has no copy in R2 yet", async () => {
    s3Keys.clear();
    expect((await call({ op: "view", bucket: "documents", path: PATH })).json).toEqual({ provider: "supabase" });
  });

  it.each(["view", "delete", "upload"])("refuses %s on another household's path", async (op) => {
    const { status, json } = await call({ op, bucket: "documents", path: THEIR_PATH, mimeType: "application/pdf", sizeBytes: 10 });
    expect(status).toBe(404);
    expect(json.url).toBeUndefined();
    expect(removed).toEqual([]);
  });

  it("opens a file someone brought from a household they left, and still takes no upload there", async () => {
    const path = `${THEIRS}/${NEW_DOC}/lease.pdf`;
    s3Keys.add(`documents/${path}`);
    tables.documents.push({ id: NEW_DOC, group_id: MINE, storage_path: path, source: "upload", deleted: false });
    tables.household_files_moved = [{ path: THEIRS, group_id: MINE }];
    expect((await call({ op: "view", bucket: "documents", path })).json).toEqual({ provider: "r2", url: `s3://get/documents/${path}` });
    expect((await call({ op: "upload", bucket: "documents", path: `${THEIRS}/${NEW_DOC}/new.pdf`, mimeType: "application/pdf", sizeBytes: 10 })).status).toBe(404);
  });

  it("gives no link for a path no row names", async () => {
    expect((await call({ op: "view", bucket: "documents", path: `${MINE}/${NEW_DOC}/other.pdf` })).status).toBe(404);
  });

  it("lets a member delete their household's leftover file that no row names", async () => {
    expect((await call({ op: "delete", bucket: "documents", path: `${MINE}/${NEW_DOC}/left.pdf` })).json).toEqual({ provider: "r2", ok: true });
    expect(removed).toEqual([`s3:documents/${MINE}/${NEW_DOC}/left.pdf`, `s3:file-previews/documents/${MINE}/${NEW_DOC}/left.pdf.webp`]);
  });

  it("never deletes a file whose document still exists, even when its row was pointed elsewhere", async () => {
    tables.documents[0].storage_path = `${MINE}/${DOC}/moved.pdf`;
    expect((await call({ op: "delete", bucket: "documents", path: PATH })).status).toBe(404);
    expect(removed).toEqual([]);
  });

  it("gives a link through a live row when a deleted row names the same file", async () => {
    tables.documents.unshift({ id: NEW_DOC, group_id: MINE, storage_path: PATH, source: "upload", deleted: true });
    expect((await call({ op: "view", bucket: "documents", path: PATH })).json).toEqual({ provider: "r2", url: `s3://get/documents/${PATH}` });
  });

  it.each([`${MINE}/../${THEIRS}/d/f.pdf`, `/${THEIRS}/d/f.pdf`, `not-a-group/d/f.pdf`, `${MINE}`, `${MINE}\\..\\${THEIRS}/f.pdf`, `${MINE}/%2e%2e/${THEIRS}/f.pdf`])(
    "rejects a path that could escape the household folder: %s",
    async (path) => {
      const { status, json } = await call({ op: "view", bucket: "documents", path });
      expect(status).toBe(400);
      expect(json.url).toBeUndefined();
    },
  );

  it("signs an upload only for a new file of an allowed type within the cap", async () => {
    const path = `${MINE}/${NEW_DOC}/new.pdf`;
    expect((await call({ op: "upload", bucket: "documents", path, mimeType: "text/html", sizeBytes: 10 })).status).toBe(400);
    expect((await call({ op: "upload", bucket: "documents", path, mimeType: "application/pdf", sizeBytes: 0 })).status).toBe(400);
    expect((await call({ op: "upload", bucket: "documents", path, mimeType: "application/pdf", sizeBytes: 21 * 1024 * 1024 })).json).toEqual({
      provider: "refused",
      error: "File is too large (max 20 MB).",
    });
    expect((await call({ op: "upload", bucket: "documents", path, mimeType: "application/pdf", sizeBytes: 10 })).json).toEqual({
      provider: "r2",
      url: `s3://put/documents/${path}`,
      headers: { "Content-Type": "application/pdf" },
    });
  });

  it("never signs an upload over a file that exists", async () => {
    expect((await call({ op: "upload", bucket: "documents", path: PATH, mimeType: "application/pdf", sizeBytes: 10 })).status).toBe(409);
  });

  it("keeps other buckets on Supabase", async () => {
    expect((await call({ op: "view", bucket: "cost-documents", path: `${MINE}/x/f.pdf` })).json).toEqual({ provider: "supabase" });
  });

  it("tells apps R2 is off on a server without an S3 store", async () => {
    s3Configured = false;
    expect((await call({ op: "view", bucket: "documents", path: PATH })).json).toEqual({ provider: "supabase", r2: false });
  });
});

describe("POST /api/storage, by path (v: 2, the apps' lists)", () => {
  it("gives a member a link, and another household not found", async () => {
    expect(await call({ v: 2, op: "view", bucket: "documents", path: PATH })).toEqual({ status: 200, json: { url: `s3://get/documents/${PATH}` } });
    expect((await call({ v: 2, op: "view", bucket: "documents", path: THEIR_PATH })).status).toBe(404);
  });

  it("answers many paths at once with only the ones for this person", async () => {
    const res = await call({ v: 2, op: "view", bucket: "documents", paths: [PATH, THEIR_PATH, `${MINE}/../${THEIRS}/x.pdf`] });
    expect(res).toEqual({ status: 200, json: { urls: { [PATH]: `s3://get/documents/${PATH}` } } });
  });

  it("deletes a member's file from both stores and refuses another household's", async () => {
    expect((await call({ v: 2, op: "delete", bucket: "documents", path: THEIR_PATH })).status).toBe(404);
    expect(removed).toEqual([]);
    expect(await call({ v: 2, op: "delete", bucket: "documents", path: PATH })).toEqual({ status: 200, json: { ok: true } });
    expect(removed).toEqual([`s3:documents/${PATH}`, `supabase:documents/${PATH}`, `s3:file-previews/documents/${PATH}.webp`, `supabase:file-previews/documents/${PATH}.webp`]);
  });

  it("refuses too many paths in one request", async () => {
    const paths = Array.from({ length: 201 }, (_, i) => `${MINE}/${DOC}/${i}.pdf`);
    expect((await call({ v: 2, op: "view", bucket: "documents", paths })).status).toBe(400);
  });
});
