import { describe, expect, it } from "vitest";
import type { FileStore, GateStores } from "@/lib/files/store";

import { documentUploadRefusal, readDocumentFile, storeDocumentFile } from "./document-files";

const G1 = "11111111-1111-4111-8111-111111111111";
const G2 = "22222222-2222-4222-8222-222222222222";
const bytes = (s: string) => new TextEncoder().encode(s);
const text = (b: ArrayBuffer | null) => (b ? new TextDecoder().decode(b) : null);

function admin(opts: { supabase?: Record<string, string>; plan?: string | null; used?: number; held?: number } = {}) {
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
      select: () => ({
        // household_files_moved: nothing moved.
        like: () => ({ order: () => ({ range: async () => ({ data: [], error: null }) }) }),
        eq: () => ({ maybeSingle: async () => ({ data: opts.plan ? { plan: opts.plan, plan_expires_at: null, billing_exempt: false } : null }) }),
      }),
    }),
    // As the database does (20261223060000_usage_limits.sql).
    // PostgREST refuses a call whose argument names are off, so this does too.
    rpc: async (fn: string, a: Record<string, unknown>) => {
      const calls: Record<string, [string[], () => unknown]> = {
        group_document_bytes: [["target_group_id"], () => opts.used ?? 0],
        hold_document_bytes: [["p_bytes", "p_group_id", "p_limit"], () => (opts.used ?? 0) + (opts.held ?? 0) + Number(a.p_bytes) <= Number(a.p_limit)],
      };
      const [names, run] = calls[fn] ?? [[], () => null];
      if (Object.keys(a).sort().join() !== names.join()) return { data: null, error: { message: `no function ${fn}(${Object.keys(a)})` } };
      return { data: run(), error: null };
    },
  };
  return { client: client as never, uploads };
}

function store(name: FileStore["name"], files: Record<string, string> = {}) {
  const puts: string[] = [];
  const st: FileStore = {
    name,
    uploadUrl: async () => ({ url: "", headers: {} }),
    viewUrl: async () => null,
    exists: async (k) => k in files,
    size: async (k) => (k in files ? 1 : null),
    get: async (k) => (k in files ? (bytes(files[k]).buffer as ArrayBuffer) : null),
    put: async (k, b) => void (puts.push(k), (files[k] = new TextDecoder().decode(b))),
    remove: async (keys) => keys.forEach((k) => delete files[k]),
    list: async () => [],
  };
  return { st, puts, files };
}

describe("readDocumentFile", () => {
  it("reads the S3 store first, then Supabase for a file not copied yet", async () => {
    const s3 = store("s3", { [`documents/${G1}/a.pdf`]: "from r2" });
    const sb = store("supabase", { [`documents/${G1}/b.pdf`]: "from supabase" });
    const stores: GateStores = { primary: s3.st, fallback: sb.st };
    const { client } = admin();
    expect(text(await readDocumentFile(client, G1, { storage_path: `${G1}/a.pdf`, source: "capture" }, stores))).toBe("from r2");
    expect(text(await readDocumentFile(client, G1, { storage_path: `${G1}/b.pdf`, source: "capture" }, stores))).toBe("from supabase");
    expect(await readDocumentFile(client, G1, { storage_path: `${G1}/c.pdf`, source: "capture" }, stores)).toBeNull();
  });

  it("never reads a path outside the household's own folder", async () => {
    const files = { [`documents/${G2}/a.pdf`]: "other house", [`documents/${G1}/../${G2}/b.pdf`]: "other house" };
    const stores: GateStores = { primary: store("s3", files).st, fallback: store("supabase", files).st };
    const { client } = admin();
    for (const storage_path of [`${G2}/a.pdf`, `${G2}/b.pdf`, `${G1}/../${G2}/b.pdf`, `/${G1}/a.pdf`, `${G1}/%2e%2e/${G2}/a.pdf`]) {
      expect(await readDocumentFile(client, G1, { storage_path, source: "capture" }, stores)).toBeNull();
    }
  });

  it("reads a cost file from its own area", async () => {
    const stores: GateStores = { primary: store("s3").st, fallback: store("supabase", { [`cost-documents/${G1}/r.pdf`]: "receipt" }).st };
    expect(text(await readDocumentFile(admin().client, G1, { storage_path: `${G1}/r.pdf`, source: "cost" }, stores))).toBe("receipt");
  });
});

describe("storeDocumentFile", () => {
  it("puts the file in the S3 store when it is set up", async () => {
    const s3 = store("s3");
    const sb = store("supabase");
    expect(await storeDocumentFile(admin().client, { path: `${G1}/d/x.pdf`, bytes: bytes("%PDF"), mimeType: "application/pdf" }, { primary: s3.st, fallback: sb.st })).toBe("s3");
    expect(s3.puts).toEqual([`documents/${G1}/d/x.pdf`]);
    expect(sb.puts).toEqual([]);
  });

  it("uses Supabase Storage on a server without an S3 store, under Supabase's own size cap", async () => {
    const sb = store("supabase");
    expect(await storeDocumentFile(admin().client, { path: `${G1}/d/x.pdf`, bytes: bytes("%PDF"), mimeType: "application/pdf" }, { primary: sb.st, fallback: null })).toBe("supabase");
    expect(sb.puts).toEqual([`documents/${G1}/d/x.pdf`]);
    const big = { path: `${G1}/d/y.pdf`, bytes: new Uint8Array(51 * 1024 * 1024), mimeType: "application/pdf" };
    await expect(storeDocumentFile(admin().client, big, { primary: sb.st, fallback: null })).rejects.toThrow(/too large/);
  });
});

describe("documentUploadRefusal", () => {
  it("allows a small file and refuses one past the free plan's 2 GB total or 20 MB file", async () => {
    expect(await documentUploadRefusal(admin().client, G1, 1000)).toBeNull();
    expect(await documentUploadRefusal(admin({ used: 2 * 1024 ** 3 }).client, G1, 1000)).toMatch(/2 GB of document storage is full/);
    expect(await documentUploadRefusal(admin({ held: 2 * 1024 ** 3 }).client, G1, 1000)).toMatch(/Other uploads .* Try again in 15 minutes/);
    expect(await documentUploadRefusal(admin().client, G1, 21 * 1024 ** 2)).toBe("File is too large (max 20 MB).");
  });
});
