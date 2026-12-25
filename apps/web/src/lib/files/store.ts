import { reportError } from "@homeup/core";
import { envRecord } from "@/lib/env";
import type { createAdminClient } from "@/lib/supabase/admin";
import { presignS3, s3ConfigFromEnv } from "@/lib/r2-sign.mjs";

// Where file bytes live, behind one interface (.docs/r2-storage.md). The file
// gate (gate.ts) is the only caller: no screen, route or tool talks to a
// provider itself. Two adapters:
//   - s3Store: any S3-compatible store (Cloudflare R2 today; AWS S3,
//     Backblaze B2 or MinIO by changing the FILE_STORE_* settings).
//   - supabaseStore: Supabase Storage (self-host, and hosted files not copied yet).
// A key is "<area>/<path>": the area is the Supabase bucket name
// (documents, cost-documents, recipe-photos, apartment-photos,
// assistant-photos) and the path starts with the household id, so the same
// key names a file in every store and a copy between stores is one to one.

export interface StoredObject {
  key: string;
  size: number;
}

export interface FileStore {
  readonly name: "s3" | "supabase";
  /**
   * A one-time upload URL, pinned to this content type and size where the provider allows.
   * `lastsSeconds` is set when the provider picks the link's life itself, not `expiresIn`.
   */
  uploadUrl(key: string, mimeType: string, sizeBytes: number, expiresIn: number): Promise<{ url: string; headers: Record<string, string>; lastsSeconds?: number }>;
  /**
   * Whether a browser on `origin` may PUT to this store's upload links (the
   * store's CORS rules). Missing when the store needs no such rule. A store
   * that can't be asked throws, so an outage is never read as a refusal.
   */
  allowsBrowserUploads?(origin: string): Promise<boolean>;
  /** A short-lived link to view the file, or null when the store can't make one. */
  viewUrl(key: string, expiresIn: number): Promise<string | null>;
  /** True when the object is there. An outage throws, so it is never read as "missing". */
  exists(key: string): Promise<boolean>;
  /** The file's size in bytes, or null when it isn't there. Asked before a file is held in memory. */
  size(key: string): Promise<number | null>;
  /** The file's bytes, or null when it isn't there. */
  get(key: string): Promise<ArrayBuffer | null>;
  put(key: string, bytes: Uint8Array, mimeType: string): Promise<void>;
  /** Deletes the objects; a missing one is fine. */
  remove(keys: readonly string[]): Promise<void>;
  /** Every object under a prefix (for copies, audits and account deletion). */
  list(prefix: string): Promise<StoredObject[]>;
}

const TIMEOUT_MS = 30_000;

/**
 * Seconds until a Supabase Storage upload token runs out. Its server picks the
 * life (2 hours hosted, a setting when self-hosted) and writes it in the token.
 * Undefined when the token can't be read.
 */
function tokenLastsSeconds(token: string): number | undefined {
  try {
    const { exp } = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8")) as { exp?: unknown };
    return typeof exp === "number" ? Math.max(0, exp - Math.floor(Date.now() / 1000)) : undefined;
  } catch {
    // Not a token we know. Only the link's shown end time depends on it.
    return undefined;
  }
}

type S3Config = NonNullable<ReturnType<typeof s3ConfigFromEnv>>;

/** The S3-compatible store from FILE_STORE_* (or the older R2_*) settings, or null when none is set up. */
let warnedHalfSet = false;

export function s3StoreFromEnv(env: Record<string, string | undefined> = envRecord()): FileStore | null {
  const config = s3ConfigFromEnv(env);
  const required = ["ENDPOINT", "BUCKET", "ACCESS_KEY_ID", "SECRET_ACCESS_KEY"].map((k) => `FILE_STORE_${k}`);
  const r2 = ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET"];
  const half = (keys: string[]) => keys.some((k) => env[k]) && !keys.every((k) => env[k]);
  if (!config && !warnedHalfSet && (half(required) || half(r2))) {
    // Half set up: say so (once) rather than quietly keep files in Supabase.
    warnedHalfSet = true;
    reportError("[files] FILE_STORE_* or R2_* is only partly set; using Supabase Storage. See .docs/r2-storage.md.");
  }
  return config ? s3Store(config) : null;
}

function xmlText(xml: string, tag: string): string[] {
  return [...xml.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, "g"))].map((m) => m[1]);
}

function xmlDecode(s: string): string {
  return s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
}

export function s3Store(config: S3Config, fetchImpl: typeof fetch = fetch): FileStore {
  const sign = (method: string, key: string, expiresIn = 60, extra: { headers?: Record<string, string>; query?: Record<string, string> } = {}) =>
    presignS3(config, { method, key, expiresIn, ...extra });
  return {
    name: "s3",
    async uploadUrl(key, mimeType, sizeBytes, expiresIn) {
      const headers = { "content-type": mimeType, "content-length": String(sizeBytes) };
      return { url: sign("PUT", key, expiresIn, { headers }), headers: { "Content-Type": mimeType } };
    },
    async allowsBrowserUploads(origin) {
      // The preflight a browser sends before it PUTs an upload link. Needs no
      // signature, so it asks exactly what the browser will ask.
      const res = await fetchImpl(`https://${config.host}/${config.bucket}/cors-check`, {
        method: "OPTIONS",
        headers: { Origin: origin, "Access-Control-Request-Method": "PUT", "Access-Control-Request-Headers": "content-type" },
        signal: AbortSignal.timeout(5_000),
      });
      // A refusal is a 2xx without this origin, or the 403 R2 and AWS answer when
      // no rule matches. Anything else (rate limit, proxy, outage) is no answer.
      if (res.status === 403) return false;
      if (!res.ok) throw new Error(`file store CORS check failed: ${res.status}`);
      const allowed = res.headers.get("access-control-allow-origin");
      return allowed === "*" || allowed === origin;
    },
    async viewUrl(key, expiresIn) {
      return sign("GET", key, expiresIn);
    },
    async exists(key) {
      return (await this.size(key)) !== null;
    },
    async size(key) {
      const res = await fetchImpl(sign("HEAD", key), { method: "HEAD", signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (res.ok) return Number(res.headers.get("content-length") ?? NaN);
      if (res.status === 404) return null;
      // AWS S3 answers 403 for a missing key when the keys can't list the bucket.
      if (res.status === 403) throw new Error("file store HEAD refused (403): check the keys, the server clock, and that the keys may list the bucket");
      throw new Error(`file store HEAD failed: ${res.status}`);
    },
    async get(key) {
      const res = await fetchImpl(sign("GET", key), { signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`file store GET failed: ${res.status}`);
      return res.arrayBuffer();
    },
    async put(key, bytes, mimeType) {
      const headers = { "content-type": mimeType, "content-length": String(bytes.length) };
      const res = await fetchImpl(sign("PUT", key, 120, { headers }), {
        method: "PUT",
        headers: { "Content-Type": mimeType },
        body: bytes as unknown as BodyInit,
        signal: AbortSignal.timeout(60_000),
      });
      if (!res.ok) throw new Error(`file store PUT failed: ${res.status}`);
    },
    async remove(keys) {
      for (const key of keys) {
        const res = await fetchImpl(sign("DELETE", key), { method: "DELETE", signal: AbortSignal.timeout(TIMEOUT_MS) });
        if (!res.ok && res.status !== 404) throw new Error(`file store DELETE failed: ${res.status}`);
      }
    },
    async list(prefix) {
      const out: StoredObject[] = [];
      let token: string | undefined;
      do {
        const query: Record<string, string> = { "list-type": "2", prefix };
        if (token) query["continuation-token"] = token;
        const res = await fetchImpl(sign("GET", "", 60, { query }), { signal: AbortSignal.timeout(TIMEOUT_MS) });
        if (!res.ok) throw new Error(`file store LIST failed: ${res.status}`);
        const xml = await res.text();
        for (const block of xmlText(xml, "Contents")) {
          out.push({ key: xmlDecode(xmlText(block, "Key")[0] ?? ""), size: Number(xmlText(block, "Size")[0] ?? 0) });
        }
        token = xmlText(xml, "IsTruncated")[0] === "true" ? xmlDecode(xmlText(xml, "NextContinuationToken")[0] ?? "") : undefined;
      } while (token);
      return out;
    },
  };
}

type Admin = ReturnType<typeof createAdminClient>;

/** True for Supabase Storage's "no such object" answers; anything else is an outage. */
function isMissing(error: { message?: string; statusCode?: string | number; status?: number } | null): boolean {
  if (!error) return false;
  const code = String(error.statusCode ?? error.status ?? "");
  return code === "404" || code === "400" || /not.?found/i.test(error.message ?? "");
}

/** Splits "<bucket>/<path>" for Supabase Storage. */
function splitKey(key: string): { bucket: string; path: string } {
  const i = key.indexOf("/");
  if (i <= 0 || i === key.length - 1) throw new Error("Invalid file key");
  return { bucket: key.slice(0, i), path: key.slice(i + 1) };
}

/** Supabase Storage through the service-role client. Its bucket rules stay on as a second lock for the apps. */
export function supabaseStore(admin: Admin): FileStore {
  return {
    name: "supabase",
    async uploadUrl(key, mimeType) {
      const { bucket, path } = splitKey(key);
      const { data, error } = await admin.storage.from(bucket).createSignedUploadUrl(path);
      if (error || !data) throw new Error(`Supabase upload slot failed: ${error?.message ?? "no data"}`);
      // A plain PUT of the file's bytes, as supabase-js's uploadToSignedUrl sends it.
      return { url: data.signedUrl, headers: { "Content-Type": mimeType, "x-upsert": "false" }, lastsSeconds: tokenLastsSeconds(data.token) };
    },
    async viewUrl(key, expiresIn) {
      const { bucket, path } = splitKey(key);
      const { data, error } = await admin.storage.from(bucket).createSignedUrl(path, expiresIn);
      if (error && !isMissing(error)) throw new Error(`Supabase signed URL failed: ${error.message}`);
      return error || !data ? null : data.signedUrl;
    },
    async exists(key) {
      return (await this.size(key)) !== null;
    },
    async size(key) {
      const { bucket, path } = splitKey(key);
      const slash = path.lastIndexOf("/");
      const { data, error } = await admin.storage
        .from(bucket)
        .list(slash < 0 ? "" : path.slice(0, slash), { search: path.slice(slash + 1), limit: 100 });
      if (error) throw new Error(`Supabase list failed: ${error.message}`);
      const found = (data ?? []).find((o) => o.name === path.slice(slash + 1));
      return found ? Number((found.metadata as { size?: number } | null)?.size ?? NaN) : null;
    },
    async get(key) {
      const { bucket, path } = splitKey(key);
      const { data, error } = await admin.storage.from(bucket).download(path);
      if (error && !isMissing(error as never)) throw new Error(`Supabase download failed: ${error.message}`);
      return error || !data ? null : data.arrayBuffer();
    },
    async put(key, bytes, mimeType) {
      const { bucket, path } = splitKey(key);
      // Server writes replace what is there, as an S3 PUT does.
      const { error } = await admin.storage.from(bucket).upload(path, bytes, { contentType: mimeType, upsert: true });
      if (error) throw new Error(`Supabase upload failed: ${error.message}`);
    },
    async remove(keys) {
      const byBucket = new Map<string, string[]>();
      for (const key of keys) {
        const { bucket, path } = splitKey(key);
        byBucket.set(bucket, [...(byBucket.get(bucket) ?? []), path]);
      }
      for (const [bucket, paths] of byBucket) {
        for (let i = 0; i < paths.length; i += 100) {
          const { error } = await admin.storage.from(bucket).remove(paths.slice(i, i + 100));
          if (error) throw new Error(`Supabase remove failed: ${error.message}`);
        }
      }
    },
    async list(prefix) {
      const i = prefix.indexOf("/");
      const bucket = i < 0 ? prefix : prefix.slice(0, i);
      const path = i < 0 ? "" : prefix.slice(i + 1);
      if (!bucket) throw new Error("Invalid file key");
      const out: StoredObject[] = [];
      // Supabase lists one folder level at a time.
      const walk = async (folder: string): Promise<void> => {
        for (let offset = 0; ; offset += 1000) {
          const { data, error } = await admin.storage.from(bucket).list(folder, { limit: 1000, offset });
          if (error) throw new Error(`Supabase list failed: ${error.message}`);
          for (const o of data ?? []) {
            const full = folder ? `${folder}/${o.name}` : o.name;
            if (o.id === null) await walk(full);
            else out.push({ key: `${bucket}/${full}`, size: Number((o.metadata as { size?: number } | null)?.size ?? 0) });
          }
          if (!data || data.length < 1000) break;
        }
      };
      await walk(path.replace(/\/$/, ""));
      return out;
    },
  };
}

export interface GateStores {
  /** Where new files go: the S3-compatible store when set up, else Supabase. */
  primary: FileStore;
  /** Where older files may still be (Supabase, while the primary is an S3 store). */
  fallback: FileStore | null;
}

/** The hosted setup: an S3 store with Supabase behind it for files not copied yet. Self-host: Supabase alone. */
export function defaultStores(admin: Admin): GateStores {
  const s3 = s3StoreFromEnv();
  return s3 ? { primary: s3, fallback: supabaseStore(admin) } : { primary: supabaseStore(admin), fallback: null };
}
