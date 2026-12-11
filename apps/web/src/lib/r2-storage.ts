// Server-only R2 helpers for the documents store (.docs/r2-storage.md).
// Each call presigns a short-lived request with r2-sign.mjs and runs it with
// fetch, so there is no S3 SDK. When R2 isn't configured (self-host, or before
// the hosted secrets exist) getR2Config() is null and callers fall back to
// Supabase Storage.

import { presignR2, r2ConfigFromEnv, r2Key } from "./r2-sign.mjs";

export { r2Key };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// A URL parser drops tabs and newlines, reads a backslash as a slash and
// "%2e" as a dot, so any of them could turn a stored path into "../" once it
// goes into a storage URL. The service-role client then reads or deletes
// another household's file (security audit, Dec 11 2026).
const UNSAFE_PATH_CHARS = /[\u0000-\u001f\u007f%?#\\]/;

/** The group id a storage path belongs to, or null when the path is malformed. */
export function groupIdFromPath(path: string): string | null {
  if (typeof path !== "string" || !path || path.startsWith("/") || UNSAFE_PATH_CHARS.test(path)) return null;
  const parts = path.split("/");
  if (parts.length < 2 || parts.some((p) => p === "" || p === "." || p === "..")) return null;
  return UUID.test(parts[0]) ? parts[0] : null;
}

/** True when a storage path is well formed and sits in this household's folder. */
export function isPathInGroup(path: string | null | undefined, groupId: string): path is string {
  return typeof path === "string" && groupIdFromPath(path) === groupId;
}

/** Supabase buckets whose objects may live in R2. Only the documents store for now. */
export const R2_BUCKETS = new Set(["documents"]);

export function getR2Config() {
  return r2ConfigFromEnv(process.env);
}

type R2Config = NonNullable<ReturnType<typeof getR2Config>>;

/** True when the object exists in R2. A non-404 failure throws so callers don't mistake an outage for "not copied". */
export async function r2Exists(config: R2Config, key: string): Promise<boolean> {
  const res = await fetch(presignR2(config, { method: "HEAD", key, expiresIn: 60 }), { method: "HEAD", signal: AbortSignal.timeout(30_000) });
  if (res.ok) return true;
  if (res.status === 404) return false;
  throw new Error(`R2 HEAD failed: ${res.status}`);
}

export function r2ViewUrl(config: R2Config, key: string, expiresIn: number): string {
  return presignR2(config, { method: "GET", key, expiresIn });
}

/** A PUT URL pinned to this exact content type and byte length. */
export function r2UploadUrl(config: R2Config, key: string, mimeType: string, sizeBytes: number, expiresIn: number): string {
  return presignR2(config, {
    method: "PUT",
    key,
    expiresIn,
    headers: { "content-type": mimeType, "content-length": String(sizeBytes) },
  });
}

export async function r2Delete(config: R2Config, key: string): Promise<void> {
  const res = await fetch(presignR2(config, { method: "DELETE", key, expiresIn: 60 }), { method: "DELETE", signal: AbortSignal.timeout(30_000) });
  // R2 answers 204 whether or not the object existed.
  if (!res.ok && res.status !== 404) throw new Error(`R2 DELETE failed: ${res.status}`);
}

/** The object's bytes, or null when it isn't in R2. */
export async function r2Download(config: R2Config, key: string): Promise<ArrayBuffer | null> {
  const res = await fetch(r2ViewUrl(config, key, 60), { signal: AbortSignal.timeout(30_000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`R2 GET failed: ${res.status}`);
  return res.arrayBuffer();
}
