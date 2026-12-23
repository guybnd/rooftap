import { beforeEach, describe, expect, it, vi } from "vitest";

// HOUP-1104: a file sent by link, end to end through the real tools, file
// gate and document helpers. Only the file store (memory here), the plan and
// the Assistant model are stood in for.
const world = vi.hoisted(() => ({
  store: new Map<string, Uint8Array>(),
  removed: [] as string[],
  used: 0,
  linkLasts: undefined as number | undefined,
  model: null as null | Record<string, unknown>,
}));
vi.mock("@/lib/files/store", () => ({
  defaultStores: () => ({
    primary: {
      name: "s3",
      uploadUrl: async (key: string, mime: string) => ({ url: `https://store.test/${key}?signature=secret`, headers: { "Content-Type": mime }, lastsSeconds: world.linkLasts }),
      exists: async (key: string) => world.store.has(key),
      get: async (key: string) => {
        const b = world.store.get(key);
        return b ? b.slice().buffer : null;
      },
      put: async (key: string, bytes: Uint8Array) => void world.store.set(key, bytes.slice()),
      remove: async (keys: string[]) => keys.forEach((k) => (world.removed.push(k), world.store.delete(k))),
    },
    fallback: null,
  }),
}));
vi.mock("@/lib/limits", () => ({
  householdEntitlements: async () => null,
  holdDocumentSpace: async (_: unknown, _group: string, size: number, limit: number) => world.used + size <= limit,
  storedDocumentBytes: async () => world.used,
}));
vi.mock("@/lib/ai/access", () => {
  class AiBlockedError extends Error {}
  return {
    AiBlockedError,
    resolveAiKey: async () => {
      if (!world.model) throw new AiBlockedError("off");
      return {};
    },
    recordAiRead: async () => {},
  };
});
vi.mock("@/lib/ai/document-reader", () => ({ readDocumentWithModel: async () => world.model }));
vi.mock("@/lib/pdf-server", () => ({ extractPdfTextPages: async () => ({ text: "Policy text", pagesRead: 1, totalPages: 1 }), extractImagesFromPdf: async () => [] }));

import { fakeAdmin } from "@/lib/mcp/fake-admin";
import { documentsTools } from "@/lib/mcp/tools/documents-tools";
import { cleanUpUploads } from "./pending-uploads";

type Row = Record<string, unknown>;
const G = "aaaaaaaa-0000-4000-8000-000000000001";
const OTHER_G = "aaaaaaaa-0000-4000-8000-000000000002";
const ME = "bbbbbbbb-0000-4000-8000-000000000001";
const PARTNER = "bbbbbbbb-0000-4000-8000-000000000002";
const FOLDER = "cccccccc-0000-4000-8000-000000000001";

const pdf = (size = 5000) => {
  const b = new Uint8Array(size).fill(65);
  b.set(new TextEncoder().encode("%PDF-1.7 "));
  return b;
};
const hours = (n: number) => new Date(Date.now() - n * 3600_000).toISOString();

let tables: Record<string, Row[]>;
let admin: ReturnType<typeof fakeAdmin>;
function app(connection: string | undefined = "oauth:1", userId = ME, groupId = G) {
  const tools = documentsTools({ admin, userId, groupId, connection: { id: connection, app: "Duet" }, enabled: new Set(["documents"]) as never });
  return async (name: string, args: Row) => {
    const res = await tools.find((t) => t.name === name)!.handler(args);
    return JSON.parse(res.content[0].text) as Row;
  };
}
/** What the app's PUT to the link does. */
const waitingKey = (started: Row) => new URL(String(started.upload_url)).pathname.slice(1);
const put = (started: Row, bytes: Uint8Array) => {
  // Supabase Storage refuses a second PUT over a file that is there, so no step may need one.
  if (world.store.has(waitingKey(started))) throw new Error("409: the file is already there");
  world.store.set(waitingKey(started), bytes);
};
const start = (call = app(), over: Row = {}) => call("start_upload", { filename: "Scan 0042.pdf", mime_type: "application/pdf", size_bytes: 5000, ...over });
const filedBytes = (doc: Row) => world.store.get(`documents/${doc.storage_path}`);

beforeEach(() => {
  world.store.clear();
  world.removed = [];
  world.used = 0;
  world.linkLasts = undefined;
  world.model = null;
  tables = {
    groups: [{ id: G }, { id: OTHER_G }],
    group_members: [{ group_id: G, user_id: ME }, { group_id: G, user_id: PARTNER }, { group_id: OTHER_G, user_id: ME }],
    documents: [],
    document_folders: [{ id: FOLDER, group_id: G, name: "Insurance", parent_id: null }],
    pending_uploads: [],
    user_settings: [],
  };
  admin = fakeAdmin(tables);
});

describe("sending a file by link", () => {
  it("files what was sent, named and filed by the household's Assistant model", async () => {
    world.model = { title: "AAMI home policy", docType: "insurance", folderId: FOLDER, expiryDate: "2027-10-27", tags: ["home"], summary: "Home policy.", suggestions: [] };
    const started = await start();
    expect(started).toMatchObject({ method: "PUT", headers: { "Content-Type": "application/pdf" } });
    expect(tables.documents).toHaveLength(0);
    put(started, pdf());
    const done = await app()("finish_upload", { upload_id: started.upload_id });
    expect(done).toMatchObject({ ok: true, title: "AAMI home policy", type: "insurance", folder: "Insurance", expiry_date: "2027-10-27" });
    const doc = tables.documents[0];
    expect(doc).toMatchObject({ group_id: G, uploaded_by: ME, size_bytes: 5000, mime_type: "application/pdf", metadata: { added_via: "assistant", added_via_app: "Duet" } });
    expect(filedBytes(doc)).toHaveLength(5000);
    // The waiting copy is gone: one file is left.
    expect([...world.store.keys()]).toEqual([`documents/${doc.storage_path}`]);
  });

  it("keeps what the app said over what the model read", async () => {
    world.model = { title: "Other", docType: "insurance", folderId: FOLDER, expiryDate: "2027-10-27", tags: ["home"], summary: null, suggestions: [] };
    const started = await start();
    put(started, pdf());
    await app()("finish_upload", { upload_id: started.upload_id, title: "Mine", doc_type: "manual", folder: "Kitchen / Oven", tags: ["oven"], expiry_date: "2030-01-01" });
    const oven = tables.document_folders.find((f) => f.name === "Oven")!;
    expect(tables.documents[0]).toMatchObject({ title: "Mine", doc_type: "manual", folder_id: oven.id, tags: ["oven"], expiry_date: "2030-01-01" });
  });

  it("says how long the link really works, also when the store picks that itself", async () => {
    const minutes = async () => Math.round((Date.parse(String((await start()).expires_at)) - Date.now()) / 60_000);
    expect(await minutes()).toBe(15);
    world.linkLasts = 7200;
    expect(await minutes()).toBe(120);
  });

  it("files it by the rules when the household has no model", async () => {
    const started = await start(app(), { filename: "Invoice 42.pdf" });
    put(started, pdf());
    expect(await app()("finish_upload", { upload_id: started.upload_id })).toMatchObject({ ok: true, type: "invoice" });
  });
});

describe("who may finish an upload", () => {
  it("only the person, household and connection that started it", async () => {
    const started = await start();
    put(started, pdf());
    for (const [who, call] of [
      ["another app of the same person", app("oauth:2")],
      ["the person's bot key", app("pat:1")],
      ["another member", app("oauth:1", PARTNER)],
      ["the same person in another household", app("oauth:1", ME, OTHER_G)],
    ] as const) {
      expect((await call("finish_upload", { upload_id: started.upload_id })).error, who).toMatch(/No upload with that id/);
    }
    expect((await app()("finish_upload", { upload_id: "nope" })).error).toMatch(/No upload/);
    expect(tables.documents).toHaveLength(0);
    expect((await app()("finish_upload", { upload_id: started.upload_id })).ok).toBe(true);
  });

  it("not a caller with no connection, and not for a household the person is not in", async () => {
    // app(undefined) would take the default, so build the tools by hand.
    const tools = documentsTools({ admin, userId: ME, groupId: G, enabled: new Set(["documents"]) as never });
    const res = await tools.find((t) => t.name === "start_upload")!.handler({ filename: "a.pdf", mime_type: "application/pdf", size_bytes: 10 });
    expect(res.isError).toBe(true);
    expect((await start(app("oauth:1", PARTNER, OTHER_G))).error).toBeTruthy();
    expect(tables.pending_uploads).toHaveLength(0);
  });
});

describe("what may be filed", () => {
  const finishAfter = async (bytes: Uint8Array | null, over: Row = {}) => {
    const started = await start(app(), over);
    if (bytes) put(started, bytes);
    return { started, done: await app()("finish_upload", { upload_id: started.upload_id }) };
  };

  it("refuses a file that is too big, before any link is made", async () => {
    expect((await start(app(), { size_bytes: 25 * 1024 * 1024 + 1 })).error).toMatch(/max 25 MB/);
    expect(tables.pending_uploads).toHaveLength(0);
  });

  it("refuses a missing file, another size and another kind of file, and lets the app send it again", async () => {
    expect((await finishAfter(null)).done.error).toMatch(/has not arrived/);
    expect((await finishAfter(pdf(4999))).done.error).toMatch(/4999 bytes arrived/);
    const { started, done } = await finishAfter(new TextEncoder().encode("<html>".padEnd(5000)));
    expect(done.error).toMatch(/Only PDF files and pictures/);
    expect(tables.documents).toHaveLength(0);
    put(started, pdf());
    expect((await app()("finish_upload", { upload_id: started.upload_id })).ok).toBe(true);
  });

  it("takes the type from the bytes, not from what the app said", async () => {
    const png = new Uint8Array(5000);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    await finishAfter(png);
    expect(tables.documents[0]).toMatchObject({ mime_type: "image/png", filename: "Scan 0042.png" });
  });

  it("asks for space again once the link's 15 minutes are over", async () => {
    const started = await start();
    put(started, pdf());
    tables.pending_uploads[0].created_at = hours(1);
    world.used = 100 * 1024 ** 3;
    expect((await app()("finish_upload", { upload_id: started.upload_id })).error).toMatch(/storage is full/);
    expect(tables.documents).toHaveLength(0);
  });

  it("stops at 20 waiting uploads, and a finished one makes room", async () => {
    const first = await start();
    for (let i = 1; i < 20; i++) expect((await start(app(`oauth:${i}`))).upload_id).toBeTruthy();
    expect((await start()).error).toMatch(/20 uploads are already waiting/);
    put(first, pdf());
    await app()("finish_upload", { upload_id: first.upload_id });
    expect((await start()).upload_id).toBeTruthy();
  });
});

describe("finishing twice", () => {
  it("answers the same document and files it once, also at the same moment", async () => {
    const started = await start();
    put(started, pdf());
    const finish = () => app()("finish_upload", { upload_id: started.upload_id });
    const [a, b] = await Promise.all([finish(), finish()]);
    const c = await finish();
    expect([a.id, b.id, c.id]).toEqual([a.id, a.id, a.id]);
    expect(c.already_filed).toBe(true);
    expect(tables.documents).toHaveLength(1);
    expect(world.store.size).toBe(1);
  });

  it("a link used again after the file is filed changes nothing", async () => {
    const started = await start();
    put(started, pdf());
    await app()("finish_upload", { upload_id: started.upload_id });
    const other = pdf().fill(66, 9);
    put(started, other);
    await app()("finish_upload", { upload_id: started.upload_id });
    expect(filedBytes(tables.documents[0])![100]).toBe(65);
    // Nor does the app ever learn where the file really is.
    expect(JSON.stringify(started)).not.toContain(String(tables.documents[0].storage_path));
  });

  it("picks up after a call that died, before or after it filed the document", async () => {
    const started = await start();
    put(started, pdf());
    tables.pending_uploads[0].claimed_at = new Date(Date.now() - 91_000).toISOString();
    const done = await app()("finish_upload", { upload_id: started.upload_id });
    expect(done.ok).toBe(true);
    Object.assign(tables.pending_uploads[0], { finished_at: null, claimed_at: new Date(Date.now() - 91_000).toISOString() });
    expect(await app()("finish_upload", { upload_id: started.upload_id })).toMatchObject({ id: done.id, already_filed: true });
    expect(tables.documents).toHaveLength(1);
  });

  it("does not bring back a file a person deleted", async () => {
    const started = await start();
    put(started, pdf());
    await app()("finish_upload", { upload_id: started.upload_id });
    tables.documents[0].deleted = true;
    const finish = async () => (await app()("finish_upload", { upload_id: started.upload_id })).error;
    expect(await finish()).toMatch(/deleted in Rooftap/);
    // Also when the first call died before it marked the upload finished.
    Object.assign(tables.pending_uploads[0], { finished_at: null, claimed_at: null });
    put(started, pdf());
    expect(await finish()).toMatch(/deleted in Rooftap/);
    expect(tables.documents).toHaveLength(1);
  });
});

describe("cleaning up", () => {
  it("removes only what an old upload names, and keeps documents and other files", async () => {
    const old = await start();
    put(old, pdf());
    const finished = await start(app("oauth:2"));
    put(finished, pdf());
    await app("oauth:2")("finish_upload", { upload_id: finished.upload_id });
    put(finished, pdf()); // the link used once more
    const fresh = await start(app("oauth:3"));
    put(fresh, pdf());
    world.store.set(`documents/${G}/stray/file.pdf`, pdf());
    for (const row of tables.pending_uploads.slice(0, 2)) row.created_at = hours(26);

    expect((await app()("finish_upload", { upload_id: old.upload_id })).error).toMatch(/expired/);
    expect(await cleanUpUploads(admin)).toEqual({ removed: 2, failed: 0 });
    expect(tables.pending_uploads.map((r) => r.id)).toEqual([fresh.upload_id]);
    expect([...world.store.keys()].sort()).toEqual(
      [`documents/${tables.documents[0].storage_path}`, waitingKey(fresh), `documents/${G}/stray/file.pdf`].sort(),
    );
  });

  it("removes the copy of a call that died before its document was saved", async () => {
    await start();
    const row = tables.pending_uploads[0];
    world.store.set(`documents/${row.filed_path}`, pdf());
    row.created_at = hours(26);
    await cleanUpUploads(admin);
    expect(world.store.size).toBe(0);
  });

  it("leaves an upload alone while a finish_upload that began in time may still run", async () => {
    const started = await start();
    put(started, pdf());
    // Claimed in the last second: its copy is stored, its document not saved yet.
    Object.assign(tables.pending_uploads[0], { created_at: hours(24.01), claimed_at: hours(0) });
    world.store.set(`documents/${tables.pending_uploads[0].filed_path}`, pdf());
    expect(await cleanUpUploads(admin)).toEqual({ removed: 0, failed: 0 });
    expect(world.store.size).toBe(2);
  });

  it("removes the files of a household that is gone, and works through more than one batch", async () => {
    const started = await start();
    put(started, pdf());
    tables.groups = [];
    const row = tables.pending_uploads[0];
    tables.pending_uploads = Array.from({ length: 450 }, (_, i) => ({
      ...row,
      id: crypto.randomUUID(),
      document_id: crypto.randomUUID(),
      pending_path: i ? `${G}/x/${i}.pdf` : row.pending_path,
      created_at: new Date(Date.now() - 40 * 3600_000 + i * 1000).toISOString(),
    }));
    expect(await cleanUpUploads(admin)).toEqual({ removed: 450, failed: 0 });
    expect(world.store.size).toBe(0);
    expect(tables.pending_uploads).toEqual([]);
  });

  it("never removes the file of a document, even when its upload was not marked finished", async () => {
    const started = await start();
    put(started, pdf());
    await app()("finish_upload", { upload_id: started.upload_id });
    Object.assign(tables.pending_uploads[0], { finished_at: null, created_at: hours(26) });
    await cleanUpUploads(admin);
    expect(filedBytes(tables.documents[0])).toHaveLength(5000);
  });
});

it("never logs the link", async () => {
  const lines: unknown[] = [];
  for (const m of ["log", "info", "warn", "error"] as const) vi.spyOn(console, m).mockImplementation((...a) => void lines.push(...a));
  const started = await start();
  put(started, pdf(10));
  await app()("finish_upload", { upload_id: started.upload_id });
  put(started, pdf());
  await app()("finish_upload", { upload_id: started.upload_id });
  vi.restoreAllMocks();
  expect(lines.map(String).join("\n")).not.toMatch(/signature|store\.test/);
});
