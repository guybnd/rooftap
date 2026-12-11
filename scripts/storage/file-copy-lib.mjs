// The parts of scripts/storage/copy-files.mjs that tests can run without a
// network: two store adapters over injected clients, the copy loop, and the
// plan that moves older listing PDF pictures into their household's folder.
// See .docs/r2-storage.md ("Copy existing files").
//
// Rules this file keeps:
// - Never delete anything, in either store. The originals stay as the backup.
// - A copy counts only when the destination's bytes have the source's MD5.
// - Safe to run again: a file already at the destination with the same size is skipped.

import { createHash } from "node:crypto";
import { presignS3 } from "../../apps/web/src/lib/r2-sign.mjs";

/** Every Supabase Storage bucket the app keeps files in (the file gate's areas). */
export const ALL_BUCKETS = ["documents", "cost-documents", "recipe-photos", "apartment-photos", "assistant-photos"];

export const md5Hex = (bytes) => createHash("md5").update(bytes).digest("hex");
const md5Base64 = (bytes) => createHash("md5").update(bytes).digest("base64");

/** Supabase Storage through a service-role client. */
export function supabaseStore(client) {
  const bucketOf = (b) => client.storage.from(b);
  async function list(bucket, prefix = "") {
    const out = [];
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await bucketOf(bucket).list(prefix, { limit: 1000, offset, sortBy: { column: "name", order: "asc" } });
      if (error) throw new Error(`list ${bucket}/${prefix}: ${error.message}`);
      for (const item of data ?? []) {
        const path = prefix ? `${prefix}/${item.name}` : item.name;
        if (item.id === null) out.push(...(await list(bucket, path)));
        else out.push({ bucket, path, size: item.metadata?.size ?? null, mimeType: item.metadata?.mimetype ?? "application/octet-stream" });
      }
      if (!data || data.length < 1000) return out;
    }
  }
  return {
    name: "supabase",
    list,
    async get(bucket, path) {
      const { data, error } = await bucketOf(bucket).download(path);
      if (error) {
        const code = String(error.statusCode ?? error.status ?? "");
        if (code === "404" || code === "400" || /not.?found/i.test(error.message ?? "")) return null;
        throw new Error(`download ${bucket}/${path}: ${error.message}`);
      }
      return data ? Buffer.from(await data.arrayBuffer()) : null;
    },
    async head(bucket, path) {
      const slash = path.lastIndexOf("/");
      const { data, error } = await bucketOf(bucket).list(slash < 0 ? "" : path.slice(0, slash), { search: path.slice(slash + 1), limit: 100 });
      if (error) throw new Error(`list ${bucket}/${path}: ${error.message}`);
      const hit = (data ?? []).find((o) => o.name === path.slice(slash + 1) && o.id !== null);
      return hit ? { size: hit.metadata?.size ?? null } : null;
    },
    async put(bucket, path, bytes, mimeType) {
      // Never over a file that is there: copyFile checks first, and this refuses a race.
      const { error } = await bucketOf(bucket).upload(path, bytes, { contentType: mimeType, upsert: false });
      if (error) throw new Error(`upload ${bucket}/${path}: ${error.message}`);
    },
    /** Supabase gives no checksum, so the copy is read back and hashed. */
    async md5(bucket, path) {
      const bytes = await this.get(bucket, path);
      return bytes ? md5Hex(bytes) : null;
    },
  };
}

/** Any S3-compatible store (R2, AWS S3, B2, MinIO): keys are "<bucket>/<path>" in one store bucket. */
export function s3Store(config, fetchImpl = fetch) {
  const sign = (method, key, opts = {}) => presignS3(config, { method, key, expiresIn: 900, ...opts });
  const keyOf = (bucket, path) => `${bucket}/${path}`;
  const xml = (text, tag) => [...text.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, "g"))].map((m) => m[1]);
  const decode = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
  return {
    name: "s3",
    async list(bucket) {
      const out = [];
      let token;
      do {
        const query = { "list-type": "2", prefix: `${bucket}/` };
        if (token) query["continuation-token"] = token;
        const res = await fetchImpl(sign("GET", "", { query }), { signal: AbortSignal.timeout(30_000) });
        if (!res.ok) throw new Error(`LIST ${bucket}: ${res.status}`);
        const text = await res.text();
        for (const block of xml(text, "Contents")) {
          const key = decode(xml(block, "Key")[0] ?? "");
          out.push({ bucket, path: key.slice(bucket.length + 1), size: Number(xml(block, "Size")[0] ?? 0), mimeType: "application/octet-stream" });
        }
        token = xml(text, "IsTruncated")[0] === "true" ? decode(xml(text, "NextContinuationToken")[0] ?? "") : undefined;
      } while (token);
      return out;
    },
    async get(bucket, path) {
      const res = await fetchImpl(sign("GET", keyOf(bucket, path)), { signal: AbortSignal.timeout(60_000) });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`GET ${bucket}/${path}: ${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    },
    async head(bucket, path) {
      const res = await fetchImpl(sign("HEAD", keyOf(bucket, path)), { method: "HEAD", signal: AbortSignal.timeout(30_000) });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`HEAD ${bucket}/${path}: ${res.status}`);
      return { size: Number(res.headers.get("content-length")), etag: (res.headers.get("etag") ?? "").replaceAll('"', "") };
    },
    async put(bucket, path, bytes, mimeType) {
      // Content-MD5 makes the store refuse bytes that changed on the way.
      const headers = { "content-type": mimeType, "content-length": String(bytes.length), "content-md5": md5Base64(bytes) };
      const res = await fetchImpl(sign("PUT", keyOf(bucket, path), { headers }), { method: "PUT", headers, body: bytes, signal: AbortSignal.timeout(120_000) });
      if (!res.ok) throw new Error(`PUT ${bucket}/${path}: ${res.status} ${await res.text()}`);
    },
    /** A single-part upload's ETag is its MD5. */
    async md5(bucket, path) {
      const h = await this.head(bucket, path);
      return h ? h.etag : null;
    },
  };
}

/**
 * Copies one file and proves the copy. A file already at the destination is
 * "skipped" only when its MD5 matches the source; a different file there is
 * an error, never overwritten. "would-copy" on a dry run.
 */
export async function copyFile(from, to, { bucket, path, mimeType }, { apply, toPath = path }) {
  const there = await to.head(bucket, toPath);
  if (there) {
    const bytes = await from.get(bucket, path);
    if (!bytes) throw new Error("source file is gone");
    const got = await to.md5(bucket, toPath);
    if (got === md5Hex(bytes)) return "skipped";
    throw new Error(`destination differs (MD5 ${got}): left alone`);
  }
  if (!apply) return "would-copy";
  const bytes = await from.get(bucket, path);
  if (!bytes) throw new Error("source file is gone");
  const want = md5Hex(bytes);
  await to.put(bucket, toPath, bytes, mimeType || "application/octet-stream");
  const got = await to.md5(bucket, toPath);
  if (got !== want) throw new Error(`verify: destination MD5 ${got}, expected ${want}`);
  return "copied";
}

/** Runs `work` over `items`, a few at a time, collecting each outcome or error. */
export async function eachLimited(items, limit, work) {
  const results = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const item = items[next++];
        try {
          results.push({ ...item, outcome: await work(item) });
        } catch (e) {
          results.push({ ...item, outcome: "failed", error: String(e?.message ?? e) });
        }
      }
    }),
  );
  return results;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BUCKET_URL = /\/storage\/v1\/object\/(?:public|sign)\/apartment-photos\/([^?#]+)|\/apartment-photos\/(pdf-extracts\/[^?#]+)/;

/** The bucket path behind a photos row (same rule as core apartmentPhotoPath), or null. */
export function homePhotoPath(storagePath) {
  if (!storagePath) return null;
  if (!storagePath.startsWith("http")) return storagePath;
  const m = BUCKET_URL.exec(storagePath);
  const p = m ? (m[1] ?? m[2]) : null;
  if (!p) return null;
  try {
    return decodeURIComponent(p);
  } catch {
    return null;
  }
}

/** "pdf-extracts/<file>" or "<uploader>/pdf-extracts/<file>": listing PDF pictures from before household folders. */
export function isLegacyPdfPath(path) {
  const parts = path.split("/");
  return (parts[0] === "pdf-extracts" && parts.length === 2) || (parts.length === 3 && UUID.test(parts[0]) && parts[1] === "pdf-extracts");
}

/**
 * Moves for older listing PDF pictures: each goes to
 * "pdf-extracts/<household>/<file>", so the path says whose it is.
 * rows: [{ id, storage_path, group_id }] (group_id from the row's home).
 * A file that rows of two households name is left alone and reported.
 */
export function planListingPdfMoves(rows) {
  const byPath = new Map();
  for (const row of rows) {
    const path = homePhotoPath(row.storage_path);
    if (!path || !isLegacyPdfPath(path)) continue;
    byPath.set(path, [...(byPath.get(path) ?? []), row]);
  }
  const moves = [];
  const skipped = [];
  const targets = new Set();
  // A link's sign-in token is dropped: it expires, and the path is what puts a row back.
  const oldValue = (v) => (v.startsWith("http") ? v.split("?")[0] : v);
  for (const [path, named] of byPath) {
    const groups = new Set(named.map((r) => r.group_id));
    const group = [...groups][0];
    if (groups.size !== 1 || !UUID.test(group ?? "")) {
      const reason = groups.size > 1 ? "rows of more than one household name it" : "its home has no household";
      skipped.push({ path, reason, rows: named.map((r) => r.id) });
      continue;
    }
    const to = `pdf-extracts/${group}/${path.split("/").pop()}`;
    if (targets.has(to)) {
      skipped.push({ path, reason: `another picture moves to ${to}`, rows: named.map((r) => r.id) });
      continue;
    }
    targets.add(to);
    moves.push({ from: path, to, rows: named.map((r) => ({ id: r.id, old: oldValue(r.storage_path) })) });
  }
  return { moves, skipped };
}
