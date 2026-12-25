import { randomUUID } from "node:crypto";
import { reportError } from "@homeup/core";
import { APARTMENT_PHOTO_BUCKET, RECIPE_PHOTO_BUCKET, SIGNED_URL_TTL_SECONDS } from "@homeup/core";
import type { createAdminClient } from "@/lib/supabase/admin";
import { documentUploadRefusal } from "@/lib/document-files";
import { COST_DOCUMENTS_AREA, FILE_KINDS, homePhotoGroups, isLegacyPdfPath, type FileKind, type FileKindId, type FileRef, type FoundFile } from "./kinds";
import { householdOfPath } from "./moved";
import { isUuid, safeFileName, safePathParts } from "./paths";
import { NO_PREVIEW, PREVIEW_MAX_BYTES, PREVIEW_TYPE, previewKey, removeFiles } from "./previews";
import { defaultStores, type FileStore, type GateStores } from "./store";

export type { GateStores };

// The file gate: the one way to reach a hosted file (.docs/r2-storage.md).
//
// On Supabase Storage the database checked every file read. In R2 (or any
// S3 store) our server is the only lock, so every link, upload, read and
// delete goes through here and nowhere else (files-gate-only.test.ts fails a
// file elsewhere that talks to storage). For each request the gate:
//   1. finds the row that owns the file (kinds.ts), never a path the app sent;
//   2. checks the person is a member of that row's household;
//   3. checks the row's privacy rule ("Just me", hidden from, private chats);
//   4. checks the row's path sits in that household's folder (or one that moved to it, moved.ts);
//   5. only then builds the key and asks the store.
// Anything that fails answers "not found", the same as a missing file, so a
// guess learns nothing.

type Admin = ReturnType<typeof createAdminClient>;

/** How long an upload link stays valid. View links use core's SIGNED_URL_TTL_SECONDS. */
export const UPLOAD_URL_TTL_SECONDS = 900;

export interface UploadRequest {
  groupId: string;
  /** The item the file is for (the new document's id, the cost line, the recipe...). */
  itemId: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  /** The web page asking (its Origin header), when a browser asks. Native apps send none. */
  origin?: string;
}

export type UploadAnswer =
  | { ok: true; path: string; url: string; headers: Record<string, string>; lastsSeconds: number; store: FileStore["name"] }
  | { ok: false; status: 400 | 404; error: string };

export type FileGate = ReturnType<typeof fileGate>;

/** Photo lists stay on screen, so their links last an hour; a document's link lasts SIGNED_URL_TTL_SECONDS. */
/** How many files of one list request the gate checks at once. */
const VIEW_PATHS_AT_ONCE = 8;

export const PHOTO_URL_TTL_SECONDS = 60 * 60;
const PHOTO_AREAS = new Set([APARTMENT_PHOTO_BUCKET, "recipe-photos", "assistant-photos"]);

export function viewTtl(area: string): number {
  return PHOTO_AREAS.has(area) ? PHOTO_URL_TTL_SECONDS : SIGNED_URL_TTL_SECONDS;
}

/** What a person sees when the file store won't take uploads from their web address. */
export const BROWSER_BLOCKED_ERROR =
  "This server's file store doesn't accept uploads from this web address yet. Try the phone app, or ask whoever runs the server.";

/** The tables a file's folder can name an item of, for an area whose files belong to a household's item. */
const ITEM_TABLES: Record<string, readonly string[]> = {
  [RECIPE_PHOTO_BUCKET]: ["recipes"],
  [COST_DOCUMENTS_AREA]: ["cost_items", "grocery_sessions"],
  [APARTMENT_PHOTO_BUCKET]: ["apartments"],
};

/** A receipt sent straight to storage, with no trip known: "<household>/grocery-receipts/<date>-<time>.<ext>" (core uploadReceipt). */
const LOOSE_RECEIPT = /^\d{4}-\d{2}-\d{2}-\d+\.\w+$/;

// Answers per store and origin. A yes holds an hour; a no is asked again
// after a few minutes, so a fixed bucket rule takes effect without a
// redeploy; a check that failed lets uploads through and is retried a
// minute later, with one report per minute rather than one per upload.
const ALLOWED_FOR_MS = 60 * 60_000;
const REFUSED_FOR_MS = 5 * 60_000;
const UNKNOWN_FOR_MS = 60_000;
const MAX_ORIGINS = 50;
const browserChecks = new WeakMap<FileStore, Map<string, { answer: Promise<boolean>; until: number }>>();

/** The Origin header as a web origin, or null for anything else ("null", junk, a path). */
export function webOrigin(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return (url.protocol === "https:" || url.protocol === "http:") && url.origin === raw ? raw : null;
  } catch {
    return null;
  }
}

/**
 * Whether a browser on `origin` can PUT this store's upload links. Without
 * this, the browser blocks the upload itself and the page only sees "Failed
 * to fetch" (HOUP-1051). A refusal is reported for the operator, naming the
 * origin to add. A store that can't be asked counts as allowed, so an
 * outage never blocks uploads.
 */
export function browserMayUpload(store: FileStore, origin: string, now = Date.now()): Promise<boolean> {
  if (!store.allowsBrowserUploads) return Promise.resolve(true);
  let byOrigin = browserChecks.get(store);
  if (!byOrigin) browserChecks.set(store, (byOrigin = new Map()));
  const known = byOrigin.get(origin);
  if (known && known.until > now) return known.answer;
  if (!known && byOrigin.size >= MAX_ORIGINS) byOrigin.delete(byOrigin.keys().next().value as string);
  const entry = { answer: Promise.resolve(true), until: now + UNKNOWN_FOR_MS };
  entry.answer = store.allowsBrowserUploads(origin).then(
    (ok) => {
      entry.until = now + (ok ? ALLOWED_FOR_MS : REFUSED_FOR_MS);
      if (!ok) reportError(`[files] the file store's CORS rules don't allow uploads from ${JSON.stringify(origin)}. Add it to the bucket's AllowedOrigins exactly, with no trailing slash (.docs/r2-storage.md).`);
      return ok;
    },
    (err) => {
      reportError("[files] could not check the file store's CORS rules:", err);
      return true;
    }
  );
  byOrigin.set(origin, entry);
  return entry.answer;
}

export function fileGate(admin: Admin, userId: string, stores: GateStores = defaultStores(admin)) {
  // One lookup per household per request (a list asks about many files).
  const membership = new Map<string, Promise<boolean>>();
  function isMember(groupId: string): Promise<boolean> {
    if (!isUuid(groupId)) return Promise.resolve(false);
    let known = membership.get(groupId);
    if (!known) {
      known = (async () => {
        const { data, error } = await admin.from("group_members").select("user_id").eq("group_id", groupId).eq("user_id", userId).maybeSingle();
        if (error) throw new Error(`group_members: ${error.message}`);
        return !!data;
      })();
      known.catch(() => membership.delete(groupId));
      membership.set(groupId, known);
    }
    return known;
  }

  /** The file a row names, when this person may open it; null otherwise. */
  async function find(kind: FileKindId, ref: FileRef): Promise<(FoundFile & { key: string }) | null> {
    const spec: FileKind | undefined = FILE_KINDS[kind];
    if (!spec) return null;
    const file = await spec.find(admin, ref);
    if (!file || !(spec.areas as readonly string[]).includes(file.area)) return null;
    if (!(await isMember(file.groupId))) return null;
    if (!file.visibleTo(userId)) return null;
    // A member can point a row of their own (of any kind) at someone's
    // private file. So the file opens only for a person who may see every
    // row, of every kind, that names it.
    for (const other of Object.values(FILE_KINDS) as FileKind[]) {
      if (!(other.areas as readonly string[]).includes(file.area)) continue;
      const namers = await other.namedBy(admin, file.groupId, file.area, file.path);
      if (namers.some((n) => !n.visibleTo(userId))) return null;
    }
    return { ...file, key: `${file.area}/${file.path}` };
  }

  /** The household a path in this area belongs to, from the path or (home photos) from its home. */
  async function groupOfPath(area: string, path: string): Promise<string | null> {
    if (area === APARTMENT_PHOTO_BUCKET) {
      const parts = safePathParts(path);
      if (!parts) return null;
      if (parts.length === 3 && parts[0] === "pdf-extracts" && isUuid(parts[1])) return householdOfPath(admin, path);
      if (parts.length === 3 && isUuid(parts[0]) && isUuid(parts[1])) {
        const { data } = await admin.from("apartments").select("group_id").eq("id", parts[1]).maybeSingle();
        return (data as { group_id: string } | null)?.group_id ?? null;
      }
      // Older listing PDF pictures carry no household in the path: the rows naming it say, and must agree.
      if (!isLegacyPdfPath(path)) return null;
      const groups = await homePhotoGroups(admin, path);
      return groups.size === 1 ? [...groups][0] : null;
    }
    return householdOfPath(admin, path);
  }

  /**
   * A file named by its bucket and path. The path is only a lookup: the gate
   * finds every row, of every kind, that names it, and the person must be a
   * member of its household and see each of those rows. `rows` is how many
   * rows name it (0 for a leftover upload whose row was never saved).
   */
  async function findPath(area: string, path: string): Promise<{ key: string; groupId: string; rows: number } | null> {
    const kinds = (Object.values(FILE_KINDS) as FileKind[]).filter((k) => (k.areas as readonly string[]).includes(area));
    if (!kinds.length || !safePathParts(path)) return null;
    const groupId = await groupOfPath(area, path);
    if (!groupId || !(await isMember(groupId))) return null;
    let rows = 0;
    for (const kind of kinds) {
      const namers = await kind.namedBy(admin, groupId, area, path);
      if (namers.some((n) => !n.visibleTo(userId))) return null;
      rows += namers.length;
    }
    return { key: `${area}/${path}`, groupId, rows };
  }

  /**
   * A file no row names that a member may still delete: a document upload
   * whose row was never saved ("<household>/<new id>/<file>", no such
   * document), a recipe's old picture after the recipe moved to a new one
   * ("<household>/<recipe>/<file>", a recipe of this household), or a receipt
   * or home photo whose row was deleted ("<household>/<cost, grocery trip or
   * home>/<file>"): the apps delete the row first, the file after it. Two
   * older shapes count too: LOOSE_RECEIPT, and a home photo in its uploader's
   * folder ("<person>/<home>/<file>"), which belongs to the home's household.
   */
  async function isLeftover(area: string, groupId: string, path: string): Promise<boolean> {
    const parts = safePathParts(path);
    if (!parts || parts.length !== 3) return false;
    const inHousehold = (await householdOfPath(admin, path)) === groupId;
    if (inHousehold && area === COST_DOCUMENTS_AREA && parts[1] === "grocery-receipts") return LOOSE_RECEIPT.test(parts[2]);
    if (!isUuid(parts[1]) || !(inHousehold || (area === APARTMENT_PHOTO_BUCKET && isUuid(parts[0])))) return false;
    if (area === "documents") {
      const { data, error } = await admin.from("documents").select("id").eq("id", parts[1]).maybeSingle();
      if (error) throw new Error(`documents: ${error.message}`);
      return !data;
    }
    for (const table of ITEM_TABLES[area] ?? []) {
      const { data, error } = await admin.from(table).select("group_id").eq("id", parts[1]).maybeSingle();
      if (error) throw new Error(`${table}: ${error.message}`);
      if (data) return (data as { group_id: string }).group_id === groupId;
    }
    return false;
  }

  /** The store that holds this key: the primary, else the fallback, else null. */
  async function holder(key: string): Promise<FileStore | null> {
    if (await stores.primary.exists(key)) return stores.primary;
    if (stores.fallback && (await stores.fallback.exists(key))) return stores.fallback;
    return null;
  }

  return {
    find,

    /** A short-lived link to view the file, or null when it is not there or not for this person. */
    async view(kind: FileKindId, ref: FileRef, expiresIn = SIGNED_URL_TTL_SECONDS): Promise<string | null> {
      const file = await find(kind, ref);
      if (!file) return null;
      const store = await holder(file.key);
      return store ? store.viewUrl(file.key, expiresIn) : null;
    },

    findPath,

    /** Links for files named by bucket and path, for lists of photos. A path the person can't open has no entry. */
    async viewPaths(area: string, paths: readonly string[], expiresIn = viewTtl(area)): Promise<Map<string, string>> {
      const out = new Map<string, string>();
      const queue = [...new Set(paths)];
      // A few at a time: each file is a handful of row lookups and a store check.
      const worker = async () => {
        for (let path = queue.shift(); path !== undefined; path = queue.shift()) {
          const file = await findPath(area, path);
          if (!file || file.rows === 0) continue;
          const store = await holder(file.key);
          const url = store ? await store.viewUrl(file.key, expiresIn) : null;
          if (url) out.set(path, url);
        }
      };
      await Promise.all(Array.from({ length: Math.min(VIEW_PATHS_AT_ONCE, queue.length) }, worker));
      return out;
    },

    /**
     * A short-lived link to a picture of a PDF's first page, for whoever may
     * open the PDF. The first ask draws it and keeps it. Null when the person
     * can't open the file, or it gets no picture (not a PDF, too big, can't
     * be drawn).
     */
    async preview(area: string, path: string, draw: (load: () => Promise<ArrayBuffer | null>) => Promise<Uint8Array | null | undefined>): Promise<string | null> {
      const file = await findPath(area, path);
      const picture = file?.rows ? previewKey(file.key) : null;
      if (!file || !picture) return null;
      let bytes = await stores.primary.size(picture);
      if (bytes === null) {
        const store = await holder(file.key);
        const size = store ? await store.size(file.key) : null;
        if (!store || size === null || !(size <= PREVIEW_MAX_BYTES)) return null;
        // Files wait their turn, so another ask may have drawn this one by then.
        const made = await draw(async () => ((await stores.primary.size(picture)) === null ? store.get(file.key) : null));
        if (made === undefined) bytes = await stores.primary.size(picture);
        else {
          const kept = made ?? NO_PREVIEW;
          await stores.primary.put(picture, kept, PREVIEW_TYPE);
          bytes = kept.length;
        }
        if (bytes === null) return null;
        // Deleted while it was drawn: its picture goes too.
        if (!(await holder(file.key))) {
          await stores.primary.remove([picture]);
          return null;
        }
        // Made "Just me" while it was drawn.
        if (!(await findPath(area, path))?.rows) return null;
      }
      return bytes === NO_PREVIEW.length ? null : stores.primary.viewUrl(picture, SIGNED_URL_TTL_SECONDS);
    },

    /**
     * Deletes a file named by bucket and path from every store: one the person
     * may open, or a leftover in their household that no row names.
     */
    async removePath(area: string, path: string): Promise<boolean> {
      const file = await findPath(area, path);
      if (!file) return false;
      if (file.rows === 0 && !(await isLeftover(area, file.groupId, path))) return false;
      await removeFiles(stores, [file.key]);
      return true;
    },

    /** The file's bytes, for a route or Assistant tool that works on the file itself. */
    async read(kind: FileKindId, ref: FileRef): Promise<ArrayBuffer | null> {
      const file = await find(kind, ref);
      if (!file) return null;
      const bytes = await stores.primary.get(file.key);
      if (bytes || !stores.fallback) return bytes;
      return stores.fallback.get(file.key);
    },

    /** Deletes the file from every store. False when it is not this person's to reach. */
    async remove(kind: FileKindId, ref: FileRef): Promise<boolean> {
      const file = await find(kind, ref);
      if (!file) return false;
      await removeFiles(stores, [file.key]);
      return true;
    },

    /**
     * An upload link for a new file. The gate names the path itself, in the
     * household's folder, and the app saves that path on the row it creates.
     */
    async upload(kind: FileKindId, req: UploadRequest): Promise<UploadAnswer> {
      const spec: FileKind | undefined = FILE_KINDS[kind];
      if (!spec) return { ok: false, status: 400, error: "Unknown kind of file." };
      const { groupId, itemId, filename, mimeType, sizeBytes } = req;
      if (!(spec.upload.types as readonly string[]).includes(mimeType)) return { ok: false, status: 400, error: "That kind of file isn't allowed here." };
      if (!Number.isInteger(sizeBytes) || sizeBytes <= 0) return { ok: false, status: 400, error: "Invalid file size." };
      if (spec.upload.maxBytes && sizeBytes > spec.upload.maxBytes) return { ok: false, status: 400, error: "File is too large." };
      if (!isUuid(itemId) || !(await isMember(groupId))) return { ok: false, status: 404, error: "Not found" };
      if (!(await spec.upload.itemOk(admin, groupId, itemId, userId))) return { ok: false, status: 404, error: "Not found" };
      const origin = webOrigin(req.origin);
      if (origin && !(await browserMayUpload(stores.primary, origin))) {
        return { ok: false, status: 400, error: BROWSER_BLOCKED_ERROR };
      }
      if (spec.upload.area === "documents" || spec.upload.area === "cost-documents") {
        // Each household's cap comes from its plan (packages/core/src/entitlements.ts).
        // Last, because it holds the space.
        const refusal = await documentUploadRefusal(admin, groupId, sizeBytes);
        if (refusal) return { ok: false, status: 400, error: refusal };
      }
      const path = `${groupId}/${itemId}/${randomUUID()}-${safeFileName(filename)}`;
      const { url, headers, lastsSeconds = UPLOAD_URL_TTL_SECONDS } = await stores.primary.uploadUrl(`${spec.upload.area}/${path}`, mimeType, sizeBytes, UPLOAD_URL_TTL_SECONDS);
      return { ok: true, path, url, headers, lastsSeconds, store: stores.primary.name };
    },
  };
}
