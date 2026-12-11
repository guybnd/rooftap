import { randomUUID } from "node:crypto";
import { SIGNED_URL_TTL_SECONDS } from "@homeup/core";
import type { createAdminClient } from "@/lib/supabase/admin";
import { documentUploadRefusal } from "@/lib/document-files";
import { FILE_KINDS, type FileKind, type FileKindId, type FileRef, type FoundFile } from "./kinds";
import { isUuid, safeFileName } from "./paths";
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
//   4. checks the row's path sits in that household's folder;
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
}

export type UploadAnswer =
  | { ok: true; path: string; url: string; headers: Record<string, string>; store: FileStore["name"] }
  | { ok: false; status: 400 | 404; error: string };

export type FileGate = ReturnType<typeof fileGate>;

export function fileGate(admin: Admin, userId: string, stores: GateStores = defaultStores(admin)) {
  async function isMember(groupId: string): Promise<boolean> {
    if (!isUuid(groupId)) return false;
    const { data, error } = await admin.from("group_members").select("user_id").eq("group_id", groupId).eq("user_id", userId).maybeSingle();
    if (error) throw new Error(`group_members: ${error.message}`);
    return !!data;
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
      await stores.primary.remove([file.key]);
      if (stores.fallback) await stores.fallback.remove([file.key]);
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
      if (spec.upload.area === "documents" || spec.upload.area === "cost-documents") {
        // Each household's cap comes from its plan (packages/core/src/entitlements.ts).
        const refusal = await documentUploadRefusal(admin, groupId, sizeBytes);
        if (refusal) return { ok: false, status: 400, error: refusal };
      }
      const path = `${groupId}/${itemId}/${randomUUID()}-${safeFileName(filename)}`;
      const { url, headers } = await stores.primary.uploadUrl(`${spec.upload.area}/${path}`, mimeType, sizeBytes, UPLOAD_URL_TTL_SECONDS);
      return { ok: true, path, url, headers, store: stores.primary.name };
    },
  };
}
