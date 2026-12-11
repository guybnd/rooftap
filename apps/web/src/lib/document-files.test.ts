import { beforeEach, describe, expect, it, vi } from "vitest";

const r2 = vi.hoisted(() => ({ config: null as null | { bucket: string }, objects: new Map<string, ArrayBuffer>() }));
vi.mock("@/lib/r2-storage", async (importOriginal) => ({
  groupIdFromPath: (await importOriginal<typeof import("@/lib/r2-storage")>()).groupIdFromPath,
  R2_BUCKETS: new Set(["documents"]),
  getR2Config: () => r2.config,
  r2Key: (bucket: string, path: string) => `${bucket}/${path}`,
  r2Download: vi.fn(async (_c: unknown, key: string) => r2.objects.get(key) ?? null),
  r2Delete: vi.fn(async (_c: unknown, key: string) => void r2.objects.delete(key)),
  r2UploadUrl: (_c: unknown, key: string) => `https://r2.test/${key}`,
}));

import { documentUploadRefusal, readDocumentFile, storeDocumentFile } from "./document-files";

const G1 = "11111111-1111-4111-8111-111111111111";
const G2 = "22222222-2222-4222-8222-222222222222";
const bytes = (s: string) => new TextEncoder().encode(s);
const text = (b: ArrayBuffer | null) => (b ? new TextDecoder().decode(b) : null);

function admin(opts: { supabase?: Record<string, string>; plan?: string | null; used?: number } = {}) {
  const uploads: { bucket: string; path: string }[] = [];
  const client = {
    storage: {
      from: (bucket: string) => ({
        download: async (path: string) => {
          const v = opts.supabase?.[`${bucket}/${path}`];
          return v ? { data: new Blob([v]), error: null } : { data: null, error: { message: "not found" } };
        },
        upload: async (path: string) => (uploads.push({ bucket, path }), { error: null }),
        remove: async () => ({ error: null }),
      }),
    },
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: opts.plan ? { plan: opts.plan, plan_expires_at: null, billing_exempt: false } : null }) }) }),
    }),
    rpc: async () => ({ data: opts.used ?? 0, error: null }),
  };
  return { client: client as never, uploads };
}

beforeEach(() => {
  r2.config = null;
  r2.objects.clear();
  vi.unstubAllGlobals();
});

describe("readDocumentFile", () => {
  it("reads R2 first, then Supabase for a file not copied yet", async () => {
    r2.config = { bucket: "b" };
    r2.objects.set(`documents/${G1}/a.pdf`, bytes("from r2").buffer as ArrayBuffer);
    const { client } = admin({ supabase: { [`documents/${G1}/b.pdf`]: "from supabase" } });
    expect(text(await readDocumentFile(client, G1, { storage_path: `${G1}/a.pdf`, source: "capture" }))).toBe("from r2");
    expect(text(await readDocumentFile(client, G1, { storage_path: `${G1}/b.pdf`, source: "capture" }))).toBe("from supabase");
    expect(await readDocumentFile(client, G1, { storage_path: `${G1}/c.pdf`, source: "capture" })).toBeNull();
  });

  it("never reads a path outside the household's own folder", async () => {
    r2.config = { bucket: "b" };
    r2.objects.set(`documents/${G2}/a.pdf`, bytes("other house").buffer as ArrayBuffer);
    const { client } = admin({ supabase: { [`documents/${G2}/b.pdf`]: "other house", [`documents/${G1}/../${G2}/b.pdf`]: "other house" } });
    for (const storage_path of [`${G2}/a.pdf`, `${G2}/b.pdf`, `${G1}/../${G2}/b.pdf`, `/${G1}/a.pdf`]) {
      expect(await readDocumentFile(client, G1, { storage_path, source: "capture" })).toBeNull();
    }
  });

  it("reads a cost file from its own bucket, which is never in R2", async () => {
    r2.config = { bucket: "b" };
    const { client } = admin({ supabase: { [`cost-documents/${G1}/r.pdf`]: "receipt" } });
    expect(text(await readDocumentFile(client, G1, { storage_path: `${G1}/r.pdf`, source: "cost" }))).toBe("receipt");
  });
});

describe("storeDocumentFile", () => {
  it("puts the file in R2 when it is set up, with a timeout", async () => {
    r2.config = { bucket: "b" };
    const fetchMock = vi.fn(async () => new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const { client, uploads } = admin();
    expect(await storeDocumentFile(client, { path: `${G1}/d/x.pdf`, bytes: bytes("%PDF"), mimeType: "application/pdf" })).toBe("r2");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`https://r2.test/documents/${G1}/d/x.pdf`);
    expect(init).toMatchObject({ method: "PUT", headers: { "Content-Type": "application/pdf" } });
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(uploads).toEqual([]);
  });

  it("uses Supabase Storage on a server without R2", async () => {
    const { client, uploads } = admin();
    expect(await storeDocumentFile(client, { path: `${G1}/d/x.pdf`, bytes: bytes("%PDF"), mimeType: "application/pdf" })).toBe("supabase");
    expect(uploads).toEqual([{ bucket: "documents", path: `${G1}/d/x.pdf` }]);
  });
});

describe("documentUploadRefusal", () => {
  it("allows a small file and refuses one past the free plan's 2 GB total or 20 MB file", async () => {
    expect(await documentUploadRefusal(admin().client, G1, 1000)).toBeNull();
    expect(await documentUploadRefusal(admin({ used: 2 * 1024 ** 3 }).client, G1, 1000)).toMatch(/2 GB of document storage is full/);
    expect(await documentUploadRefusal(admin().client, G1, 21 * 1024 ** 2)).toBe("File is too large (max 20 MB).");
  });
});
