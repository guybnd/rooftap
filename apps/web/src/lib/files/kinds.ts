import {
  APARTMENT_PHOTO_BUCKET,
  ASSISTANT_PHOTOS_BUCKET,
  ASSISTANT_PHOTO_MAX_BYTES,
  ASSISTANT_PHOTO_TYPES,
  DOCUMENT_ACCEPTED_TYPES,
  RECIPE_PHOTO_BUCKET,
  RECIPE_PHOTO_TYPES,
  apartmentPhotoPath,
  documentBucket,
  readAllRows,
  type DocumentSource,
} from "@homeup/core";
import type { createAdminClient } from "@/lib/supabase/admin";
import { canSee } from "@/lib/mcp/tool-data";
import { householdOfPath, isHouseholdFile } from "./moved";
import { isUuid, safePathParts } from "./paths";
import { canSee as canSeeRow } from "@homeup/core";

// Every kind of hosted file, and how the file gate finds one from its row.
// A file is always named by the row that owns it (a document, a cost line's
// receipt, a recipe, a home search photo, an Assistant message), never by a
// path from the app: the row says which household it belongs to, who may see
// it, and where its bytes are. A new kind of file gets its entry here, and
// gate.test.ts runs the household and privacy checks on every entry.

type Admin = ReturnType<typeof createAdminClient>;
type Row = Record<string, unknown>;

export const COST_DOCUMENTS_AREA = "cost-documents";

/** A file found from its row: where it is and who may open it. */
export interface FoundFile {
  groupId: string;
  /** The Supabase bucket name; the first part of the file's key. */
  area: string;
  path: string;
  /** Whether this member of the household may open the file. */
  visibleTo(userId: string): boolean;
}

export interface FileRef {
  id: string;
  /** For a kind whose row holds several files (an Assistant message's photos). */
  index?: number;
}

export interface FileKind {
  /** The buckets this kind's files may live in. */
  areas: readonly string[];
  /**
   * The file a row names, or null when the row is missing, deleted, or its
   * path is not in its household. With `anyState`, a deleted row still
   * answers, so its privacy rule keeps applying to its file.
   */
  find(admin: Admin, ref: FileRef, opts?: { anyState?: boolean }): Promise<FoundFile | null>;
  /** Every row of this kind that names this file, deleted rows included. */
  namedBy(admin: Admin, groupId: string, area: string, path: string): Promise<FoundFile[]>;
  /** Where a new file goes: the area, and whether `itemId` is an item this person may add a file to. */
  upload: {
    area: string;
    types: readonly string[];
    /** Size cap for kinds without a household plan cap (documents use the plan). */
    maxBytes?: number;
    /** True when the item the file is for is in this household and the person may see it. */
    itemOk(admin: Admin, groupId: string, itemId: string, userId: string): Promise<boolean>;
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Query = any;

/** The ids of rows that name a path, for namedBy. */
async function idsWhere(admin: Admin, table: string, where: (q: Query) => Query): Promise<string[]> {
  const { data, error } = await where((admin as Query).from(table).select("id"));
  if (error) throw new Error(`${table}: ${error.message}`);
  return ((data ?? []) as Row[]).map((r) => String(r.id));
}

/** Finds each id with anyState, keeping files in this area and household. */
async function foundAll(kind: FileKind, admin: Admin, ids: string[], groupId: string, area: string, refs?: (id: string) => FileRef[]): Promise<FoundFile[]> {
  const out: FoundFile[] = [];
  for (const id of ids) {
    for (const ref of refs ? refs(id) : [{ id }]) {
      const f = await kind.find(admin, ref, { anyState: true });
      if (f && f.groupId === groupId && f.area === area) out.push(f);
    }
  }
  return out;
}

async function one(admin: Admin, table: string, columns: string, id: string): Promise<Row | null> {
  if (!isUuid(id)) return null;
  // The tables differ per kind, so the builder is used through a loose shape.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (admin as any).from(table).select(columns).eq("id", id).maybeSingle();
  if (error) throw new Error(`${table}: ${error.message}`);
  return (data as Row | null) ?? null;
}

const everyone = () => true;

/** Home search photos: what phones and the web picker hand over, as Supabase Storage took before. */
const HOME_PHOTO_TYPES = [...RECIPE_PHOTO_TYPES, "image/gif", "image/heic", "image/heif"];

/**
 * Where a home search photo may sit for this home: "<uploader or household>/<home>/<file>"
 * for uploads; listing PDF pictures in "pdf-extracts/<household>/<file>", or,
 * from before that, "pdf-extracts/<file>" and "<uploader>/pdf-extracts/<file>".
 */
async function homePhotoPathFits(admin: Admin, path: string, home: Row): Promise<boolean> {
  const parts = safePathParts(path);
  if (!parts) return false;
  if (parts.length === 3 && isUuid(parts[0]) && parts[1] === home.id) return true;
  if (parts[0] === "pdf-extracts") return parts.length === 2 || (parts.length === 3 && (await householdOfPath(admin, path)) === home.group_id);
  return parts.length === 3 && isUuid(parts[0]) && parts[1] === "pdf-extracts";
}

/** "pdf-extracts/<file>" or "<uploader>/pdf-extracts/<file>": listing PDF pictures from before household folders. */
export function isLegacyPdfPath(path: string): boolean {
  const parts = safePathParts(path);
  return !!parts && ((parts[0] === "pdf-extracts" && parts.length === 2) || (parts.length === 3 && parts[1] === "pdf-extracts"));
}

/** The households whose homes have rows naming this home search photo. */
export async function homePhotoGroups(admin: Admin, path: string): Promise<Set<string>> {
  const ids = await homePhotoRowIds(admin, path);
  if (!ids.length) return new Set();
  const q = admin as Query;
  const { data: photos, error } = await q.from("photos").select("apartment_id").in("id", ids);
  if (error) throw new Error(`photos: ${error.message}`);
  const homeIds = [...new Set(((photos ?? []) as Row[]).map((p) => String(p.apartment_id)))];
  if (!homeIds.length) return new Set();
  const { data: homes, error: homeError } = await q.from("apartments").select("group_id").in("id", homeIds);
  if (homeError) throw new Error(`apartments: ${homeError.message}`);
  return new Set(((homes ?? []) as Row[]).map((h) => String(h.group_id)));
}

const likeEscape = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

/** Photo rows naming this path, as a path or as one of the bucket's URLs (public or signed). */
export async function homePhotoRowIds(admin: Admin, path: string): Promise<string[]> {
  // PostgREST reads "*" in a like filter as "%": such a path matches nothing here.
  if (path.includes("*")) return [];
  const inUrl = `%/${APARTMENT_PHOTO_BUCKET}/${likeEscape(path)}`;
  const lists = await Promise.all([
    idsWhere(admin, "photos", (q) => q.eq("storage_path", path)),
    idsWhere(admin, "photos", (q) => q.like("storage_path", inUrl)),
    idsWhere(admin, "photos", (q) => q.like("storage_path", `${inUrl}?%`)),
  ]);
  return [...new Set(lists.flat())];
}

/** A row of a table in the Assistant's privacy layer, checked with that table's rule. */
function ruled(table: "documents" | "recipes" | "cost_items" | "apartments", row: Row, groupId: string) {
  return (userId: string) => canSee(table, row, { userId, groupId, shared: false });
}

/** The item a new file is for: a live row of this household that the person may see. */
function itemIn(table: "cost_items" | "recipes" | "apartments") {
  return async (admin: Admin, groupId: string, itemId: string, userId: string) => {
    const row = await one(admin, table, "*", itemId);
    return !!row && row.group_id === groupId && row.deleted !== true && canSee(table, row, { userId, groupId, shared: false });
  };
}

/** A new document or receipt names a fresh id of its own (the row is saved after the upload). */
const freshItem = async (_admin: Admin, _groupId: string, itemId: string) => isUuid(itemId);

export const FILE_KINDS = {
  document: {
    areas: ["documents", COST_DOCUMENTS_AREA],
    async find(admin, ref, opts) {
      const row = await one(admin, "documents", "*", ref.id);
      if (!row || (row.deleted === true && !opts?.anyState)) return null;
      const groupId = String(row.group_id);
      if (!(await isHouseholdFile(admin, row.storage_path, groupId))) return null;
      return {
        groupId,
        area: documentBucket(row.source as DocumentSource),
        path: row.storage_path as string,
        visibleTo: ruled("documents", row, groupId),
      };
    },
    namedBy(admin, groupId, area, path): Promise<FoundFile[]> {
      return idsWhere(admin, "documents", (q) => q.eq("group_id", groupId).eq("storage_path", path)).then((ids) => foundAll(this, admin, ids, groupId, area));
    },
    upload: { area: "documents", types: DOCUMENT_ACCEPTED_TYPES, itemOk: freshItem },
  },

  "cost-document": {
    areas: [COST_DOCUMENTS_AREA],
    async find(admin, ref, opts) {
      const row = await one(admin, "cost_documents", "*", ref.id);
      if (!row) return null;
      const item = await one(admin, "cost_items", "*", String(row.cost_item_id));
      if (!item || (item.deleted === true && !opts?.anyState)) return null;
      const groupId = String(item.group_id);
      if (!(await isHouseholdFile(admin, row.storage_path, groupId))) return null;
      const itemVisible = ruled("cost_items", item, groupId);
      return {
        groupId,
        area: COST_DOCUMENTS_AREA,
        path: row.storage_path as string,
        // HOUP-851: a "Just me" receipt is only for the person who uploaded it.
        visibleTo: (userId) => itemVisible(userId) && canSeeRow("cost_documents", row, { userId }),
      };
    },
    namedBy(admin, groupId, area, path): Promise<FoundFile[]> {
      return idsWhere(admin, "cost_documents", (q) => q.eq("storage_path", path)).then((ids) => foundAll(this, admin, ids, groupId, area));
    },
    upload: { area: COST_DOCUMENTS_AREA, types: DOCUMENT_ACCEPTED_TYPES, itemOk: itemIn("cost_items") },
  },

  "grocery-receipt": {
    areas: [COST_DOCUMENTS_AREA],
    async find(admin, ref) {
      const row = await one(admin, "grocery_sessions", "id, group_id, receipt_path", ref.id);
      if (!row) return null;
      const groupId = String(row.group_id);
      if (!(await isHouseholdFile(admin, row.receipt_path, groupId))) return null;
      return { groupId, area: COST_DOCUMENTS_AREA, path: row.receipt_path as string, visibleTo: everyone };
    },
    namedBy(admin, groupId, area, path): Promise<FoundFile[]> {
      return idsWhere(admin, "grocery_sessions", (q) => q.eq("group_id", groupId).eq("receipt_path", path)).then((ids) => foundAll(this, admin, ids, groupId, area));
    },
    upload: {
      area: COST_DOCUMENTS_AREA,
      types: DOCUMENT_ACCEPTED_TYPES,
      async itemOk(admin, groupId, itemId) {
        const row = await one(admin, "grocery_sessions", "id, group_id", itemId);
        return !!row && row.group_id === groupId;
      },
    },
  },

  "recipe-photo": {
    areas: [RECIPE_PHOTO_BUCKET],
    async find(admin, ref, opts) {
      const row = await one(admin, "recipes", "*", ref.id);
      if (!row || (row.deleted === true && !opts?.anyState)) return null;
      const groupId = String(row.group_id);
      if (!(await isHouseholdFile(admin, row.photo_path, groupId))) return null;
      return { groupId, area: RECIPE_PHOTO_BUCKET, path: row.photo_path as string, visibleTo: ruled("recipes", row, groupId) };
    },
    namedBy(admin, groupId, area, path): Promise<FoundFile[]> {
      return idsWhere(admin, "recipes", (q) => q.eq("group_id", groupId).eq("photo_path", path)).then((ids) => foundAll(this, admin, ids, groupId, area));
    },
    upload: { area: RECIPE_PHOTO_BUCKET, types: RECIPE_PHOTO_TYPES, maxBytes: 20 * 1024 * 1024, itemOk: itemIn("recipes") },
  },

  "home-photo": {
    areas: [APARTMENT_PHOTO_BUCKET],
    async find(admin, ref, opts) {
      const row = await one(admin, "photos", "id, apartment_id, storage_path", ref.id);
      if (!row) return null;
      const home = await one(admin, "apartments", "*", String(row.apartment_id));
      if (!home || (home.deleted === true && !opts?.anyState)) return null;
      // Rows from a listing PDF hold the bucket's own URL; it maps back to the path.
      const path = apartmentPhotoPath(String(row.storage_path ?? ""));
      if (!path || !(await homePhotoPathFits(admin, path, home))) return null;
      // An older listing PDF picture's path names no household: every row naming
      // it must be in this one, so a row can't be pointed at another's file.
      if (isLegacyPdfPath(path)) {
        const groups = await homePhotoGroups(admin, path);
        if (groups.size !== 1 || !groups.has(String(home.group_id))) return null;
      }
      const groupId = String(home.group_id);
      return { groupId, area: APARTMENT_PHOTO_BUCKET, path, visibleTo: ruled("apartments", home, groupId) };
    },
    async namedBy(admin, groupId, area, path): Promise<FoundFile[]> {
      const found = await foundAll(this, admin, await homePhotoRowIds(admin, path), groupId, area);
      return found.filter((f) => f.path === path);
    },
    upload: { area: APARTMENT_PHOTO_BUCKET, types: HOME_PHOTO_TYPES, maxBytes: 20 * 1024 * 1024, itemOk: itemIn("apartments") },
  },

  "assistant-photo": {
    areas: [ASSISTANT_PHOTOS_BUCKET],
    async find(admin, ref, opts) {
      const row = await one(admin, "assistant_messages", "id, group_id, conversation_id, photos", ref.id);
      const photos = (row?.photos as string[] | null | undefined) ?? [];
      const path = photos[ref.index ?? 0];
      if (!row || !path) return null;
      const chat = await one(admin, "assistant_conversations", "id, group_id, kind, owner_id, deleted", String(row.conversation_id));
      if (!chat || (chat.deleted === true && !opts?.anyState) || chat.group_id !== row.group_id) return null;
      const groupId = String(row.group_id);
      if (!(await isHouseholdFile(admin, path, groupId))) return null;
      // Same rule as the chat itself: a household chat is everyone's, a private chat its owner's.
      return { groupId, area: ASSISTANT_PHOTOS_BUCKET, path, visibleTo: (userId) => chat.kind === "household" || chat.owner_id === userId };
    },
    async namedBy(admin, groupId, area, path): Promise<FoundFile[]> {
      // Matched here rather than with a "contains" filter, which breaks on a path with a comma or brace.
      const { data, error } = await readAllRows<{ id: string; photos: string[] | null }>(() =>
        (admin as Query).from("assistant_messages").select("id, photos").eq("group_id", groupId).not("photos", "is", null),
      );
      if (error) throw new Error(`assistant_messages: ${error.message}`);
      const rows = (data ?? []).filter((r) => (r.photos ?? []).includes(path));
      const at = new Map(rows.map((r) => [r.id, (r.photos ?? []).flatMap((p, i) => (p === path ? [{ id: r.id, index: i }] : []))]));
      return foundAll(this, admin, [...at.keys()], groupId, area, (id) => at.get(id) ?? []);
    },
    upload: {
      area: ASSISTANT_PHOTOS_BUCKET,
      types: ASSISTANT_PHOTO_TYPES,
      maxBytes: ASSISTANT_PHOTO_MAX_BYTES,
      async itemOk(admin, groupId, itemId, userId) {
        const chat = await one(admin, "assistant_conversations", "id, group_id, kind, owner_id, deleted", itemId);
        return !!chat && chat.group_id === groupId && chat.deleted !== true && (chat.kind === "household" || chat.owner_id === userId);
      },
    },
  },
} satisfies Record<string, FileKind>;

export type FileKindId = keyof typeof FILE_KINDS;

export function isFileKind(value: unknown): value is FileKindId {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(FILE_KINDS, value);
}
