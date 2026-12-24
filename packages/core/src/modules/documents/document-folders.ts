// Hierarchical filing for the Documents section. Adapted from
// Dorilan/ZuHause PR #12, which shipped the whole feature as ~290 lines inside
// apps/web's documents page; the tree logic lives here instead so both
// platforms share one implementation and the awkward parts (cycles,
// breadcrumbs, recursive counts) are testable without a database.
//
// Deliberate limits, both inherited from how documents already work rather
// than introduced here:
//  - Legacy documents (cost_documents / grocery receipts with no row in the
//    `documents` table) cannot be filed. There is no column to file them in
//    until they are adopted into the store. listFilableDocuments encodes that.
//  - New uploads land at root. The capture flow is shared across many sections
//    and is not folder-aware; filing afterwards is a move.
import type { SupabaseClient } from '@supabase/supabase-js';
import type { DocumentFolder } from '../../types';
import { envRandomUUID } from '../../data/store-environment';
import { compareStrings } from '../../sort';
import { dockOrder } from '../../carry/carry';
import type { FolderChoice } from './folder-look';

export const ROOT_FOLDER_ID = null;

/** Depth cap, matching the database trigger's hop limit. */
export const MAX_FOLDER_DEPTH = 100;

// ── Pure tree logic ─────────────────────────────────────────────────────────

/** Direct children of `parentId`, name-sorted for stable rendering. */
export function foldersInParent(
  folders: DocumentFolder[],
  parentId: string | null
): DocumentFolder[] {
  return folders
    .filter((f) => (f.parent_id ?? null) === parentId)
    .sort((a, b) => compareStrings(a.name, b.name));
}

/**
 * Root-to-folder path, for the breadcrumb. Returns [] for the root.
 *
 * Defends against a cycle even though the database rejects them: a row written
 * before that trigger existed would otherwise hang the render loop.
 */
/**
 * HOUP-851: the "My files" view. It is not a folder: it lists the open
 * person's own "Just me" files from every folder. Screens open it like a
 * folder, with this id in place of a folder id, and its crumb reads "My files".
 */
export const MY_FILES_VIEW = 'my-files';

const MY_FILES_CRUMB: DocumentFolder = {
  id: MY_FILES_VIEW,
  group_id: '',
  name: 'My files',
  parent_id: null,
  created_by: '',
  created_at: '',
  updated_at: '',
};

export function folderBreadcrumb(
  folders: DocumentFolder[],
  folderId: string | null
): DocumentFolder[] {
  if (!folderId) return [];
  if (folderId === MY_FILES_VIEW) return [MY_FILES_CRUMB];
  const byId = new Map(folders.map((f) => [f.id, f]));
  const path: DocumentFolder[] = [];
  const seen = new Set<string>();

  let cursor: string | null = folderId;
  while (cursor && !seen.has(cursor) && path.length < MAX_FOLDER_DEPTH) {
    seen.add(cursor);
    const folder: DocumentFolder | undefined = byId.get(cursor);
    if (!folder) break;
    path.unshift(folder);
    cursor = folder.parent_id ?? null;
  }
  return path;
}

/** Every folder beneath `folderId`, excluding the folder itself. */
export function folderDescendantIds(folders: DocumentFolder[], folderId: string): Set<string> {
  const childrenOf = new Map<string | null, DocumentFolder[]>();
  for (const f of folders) {
    const key = f.parent_id ?? null;
    const list = childrenOf.get(key) ?? [];
    list.push(f);
    childrenOf.set(key, list);
  }

  const out = new Set<string>();
  const queue = [folderId];
  while (queue.length > 0) {
    const current = queue.pop() as string;
    for (const child of childrenOf.get(current) ?? []) {
      if (out.has(child.id)) continue; // cycle backstop
      out.add(child.id);
      queue.push(child.id);
    }
  }
  return out;
}

/**
 * Whether `folderId` may be reparented under `nextParentId`. A folder cannot
 * become its own parent or descend into its own subtree; either would detach
 * the subtree from the root.
 */
export function canMoveFolder(
  folders: DocumentFolder[],
  folderId: string,
  nextParentId: string | null
): boolean {
  if (nextParentId === null) return true;
  if (nextParentId === folderId) return false;
  return !folderDescendantIds(folders, folderId).has(nextParentId);
}

const FOLDER_KEY = 'folder:';
/** A folder's key in a list it shares with files. */
export const folderKey = (id: string): string => FOLDER_KEY + id;
/** The folder a list key names, or null for a file's. */
export const folderIdOfKey = (key: string): string | null => (key.startsWith(FOLDER_KEY) ? key.slice(FOLDER_KEY.length) : null);

/** Whether what is in hand can go into a folder (null is the top level). One that holds all of it already is no place to go, nor is a folder's own inside. */
export function canTakeItems(keys: readonly string[], into: string | null, docs: readonly { key: string; folderId?: string | null }[], folders: DocumentFolder[]): boolean {
  return keys.some((key) => {
    const id = folderIdOfKey(key);
    if (id === null) return docs.some((d) => d.key === key && (d.folderId ?? null) !== into);
    const folder = folders.find((f) => f.id === id);
    return !!folder && (folder.parent_id ?? null) !== into && canMoveFolder(folders, id, into);
  });
}

/** Folder options for a move picker, excluding any destination that would cycle. */
export function moveTargetsFor(
  folders: DocumentFolder[],
  movingFolderId: string | null
): DocumentFolder[] {
  const targets = movingFolderId
    ? folders.filter((f) => canMoveFolder(folders, movingFolderId, f.id))
    : folders;
  return [...targets].sort((a, b) => compareStrings(a.name, b.name));
}

/** One destination row in the move sheet: a folder and how deep it sits. */
export interface FolderMoveOption {
  folder: DocumentFolder;
  depth: number;
  /** Ancestor names, root first, so a search hit still says where it lives. */
  path: string[];
}

/**
 * The move sheet's destinations as an indented tree: depth-first, siblings
 * name-sorted, with any destination that would cycle left out. Dropping the
 * moving folder drops its whole subtree with it, which is exactly the set
 * canMoveFolder refuses.
 */
export function folderMoveOptions(
  folders: DocumentFolder[],
  movingFolderId: string | null
): FolderMoveOption[] {
  const out: FolderMoveOption[] = [];
  const seen = new Set<string>();
  const walk = (parentId: string | null, depth: number, path: string[]) => {
    if (depth >= MAX_FOLDER_DEPTH) return;
    for (const f of foldersInParent(folders, parentId)) {
      if (f.id === movingFolderId || seen.has(f.id)) continue; // cycle backstop
      seen.add(f.id);
      out.push({ folder: f, depth, path });
      walk(f.id, depth + 1, [...path, f.name]);
    }
  };
  walk(null, 0, []);
  return out;
}

/**
 * Documents filed directly in `folderId`. Legacy documents have no store row
 * and therefore no folder_id, so they always read as root.
 */
export function documentsInFolder<T extends { folderId?: string | null }>(
  documents: T[],
  folderId: string | null
): T[] {
  return documents.filter((d) => (d.folderId ?? null) === folderId);
}

/**
 * How many documents sit in a folder including its whole subtree, for the
 * folder row's count. A folder showing "0" while holding a full sub-folder
 * would read as empty.
 */
export function folderDocumentCount<T extends { folderId?: string | null }>(
  folders: DocumentFolder[],
  documents: T[],
  folderId: string
): number {
  const subtree = folderDescendantIds(folders, folderId);
  subtree.add(folderId);
  return documents.filter((d) => d.folderId != null && subtree.has(d.folderId)).length;
}

/**
 * A folder tile's one line of contents, documents first: "3 documents",
 * "3 documents · 1 folder", "2 folders", or "Empty". The document count
 * covers the whole subtree (folderDocumentCount); the folder count is the
 * direct children, the ones a tap on the tile shows. Both apps' folder tiles
 * print this, so they never disagree on what a folder holds.
 */
/** "1 document", "4 documents", "Empty": a folder row's count words, also for "My files". */
export function documentCountLabel(count: number): string {
  return count > 0 ? `${count} ${count === 1 ? 'document' : 'documents'}` : 'Empty';
}

export function folderContentsLabel<T extends { folderId?: string | null }>(
  folders: DocumentFolder[],
  documents: T[],
  folderId: string
): string {
  const docs = folderDocumentCount(folders, documents, folderId);
  const subfolders = foldersInParent(folders, folderId).length;
  const parts: string[] = [];
  if (docs > 0) parts.push(documentCountLabel(docs));
  if (subfolders > 0) parts.push(`${subfolders} ${subfolders === 1 ? 'folder' : 'folders'}`);
  return parts.length > 0 ? parts.join(' · ') : 'Empty';
}

/** Only store-backed documents can be filed; legacy ones have nowhere to record it. */
export function isFilable<T extends { legacy: boolean; storeId: string | null }>(doc: T): boolean {
  return !doc.legacy && !!doc.storeId;
}

// ── Supabase calls ──────────────────────────────────────────────────────────

/**
 * PostgREST's ways of saying "that table isn't there". 42P01 is Postgres's own
 * undefined_table; the PGRST codes are the schema-cache miss you actually get
 * back through the API.
 */
const MISSING_TABLE_CODES = new Set(['42P01', 'PGRST205', 'PGRST106']);

function isMissingTable(error: { code?: string | null } | null): boolean {
  return !!error?.code && MISSING_TABLE_CODES.has(error.code);
}

/**
 * A group's folders, or [] when the folders table does not exist yet.
 *
 * Both Documents screens fetch this inside the same Promise.all as the
 * documents themselves, so throwing here takes the whole screen down rather
 * than just the folder rows. That matters because the app and the database
 * deploy independently: Vercel ships the web build and the Supabase
 * integration applies migrations off the same push, in no guaranteed order,
 * and mobile clients get JS over the air without a store release at all. A
 * client running ahead of its database has to degrade to the flat list, not
 * hang on a spinner.
 *
 * Only a missing table is swallowed. A permission or network failure is a
 * real error and still throws.
 */
export async function listDocumentFolders(
  supabase: SupabaseClient,
  groupId: string
): Promise<DocumentFolder[]> {
  const { data, error } = await supabase
    .from('document_folders')
    .select('*')
    .eq('group_id', groupId)
    .order('name');
  if (error) {
    if (isMissingTable(error)) return [];
    throw error;
  }
  return (data ?? []) as DocumentFolder[];
}

/** A chosen look as columns; nothing at all when there is none, so an older server takes the row. */
function lookColumns(look: FolderChoice | undefined): Pick<DocumentFolder, 'icon' | 'color'> {
  return look && (look.icon || look.colour) ? { icon: look.icon, color: look.colour } : {};
}

/**
 * A new folder row built on the client with its final id, so a screen can
 * show it before the insert lands; pass the same id to createDocumentFolder.
 */
export function draftDocumentFolder(args: {
  groupId: string;
  name: string;
  parentId: string | null;
  createdBy: string;
  /** The picture and colour picked in the sheet; leave out on a server without documents.folder-looks. */
  look?: FolderChoice;
}): DocumentFolder {
  const now = new Date().toISOString();
  return {
    id: envRandomUUID(),
    group_id: args.groupId,
    name: args.name.trim(),
    parent_id: args.parentId,
    created_by: args.createdBy,
    created_at: now,
    updated_at: now,
    ...lookColumns(args.look),
  };
}

export async function createDocumentFolder(
  supabase: SupabaseClient,
  args: { groupId: string; name: string; parentId: string | null; createdBy: string; id?: string; look?: FolderChoice }
): Promise<DocumentFolder> {
  const name = args.name.trim();
  if (!name) throw new Error('Folder name is required');

  const { data, error } = await supabase
    .from('document_folders')
    .insert({
      ...(args.id ? { id: args.id } : {}),
      group_id: args.groupId,
      name,
      parent_id: args.parentId,
      created_by: args.createdBy,
      ...lookColumns(args.look),
    })
    .select()
    .single();
  if (error) throw error;
  return data as DocumentFolder;
}

/**
 * Saves what the Icon and colour sheet changed (folderLookChanges). A field
 * left out stays as it is stored; null puts it back to automatic.
 */
export async function updateDocumentFolderLook(
  supabase: SupabaseClient,
  folderId: string,
  changes: Partial<FolderChoice & { name: string; showsExpiry: boolean }>
): Promise<void> {
  const name = changes.name?.trim();
  if (name === '') throw new Error('Folder name is required');
  const patch = {
    ...(name ? { name } : {}),
    ...(changes.icon !== undefined ? { icon: changes.icon } : {}),
    ...(changes.colour !== undefined ? { color: changes.colour } : {}),
    ...(changes.showsExpiry !== undefined ? { shows_expiry: changes.showsExpiry } : {}),
  };
  if (Object.keys(patch).length === 0) return;

  const { error } = await supabase
    .from('document_folders')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', folderId);
  if (error) throw error;
}

export async function moveDocumentFolder(
  supabase: SupabaseClient,
  folderId: string,
  nextParentId: string | null
): Promise<void> {
  const { error } = await supabase
    .from('document_folders')
    .update({ parent_id: nextParentId, updated_at: new Date().toISOString() })
    .eq('id', folderId);
  if (error) throw error;
}

/**
 * Delete a folder. Its sub-folders cascade, but every document underneath is
 * unfiled back to root first rather than deleted.
 *
 * The unfile is explicit rather than relying on the column's ON DELETE SET
 * NULL, because that only fires for documents in this folder — documents in
 * cascading sub-folders would be reassigned as those rows go, and the order is
 * not something to depend on.
 */
export async function deleteDocumentFolder(
  supabase: SupabaseClient,
  folders: DocumentFolder[],
  folderId: string
): Promise<void> {
  const affected = folderDescendantIds(folders, folderId);
  affected.add(folderId);

  const { error: unfileError } = await supabase
    .from('documents')
    .update({ folder_id: null })
    .in('folder_id', [...affected]);
  if (unfileError) throw unfileError;

  const { error } = await supabase.from('document_folders').delete().eq('id', folderId);
  if (error) throw error;
}

// Filing a document is deliberately not here: it is a folder_id write on a
// documents$ store row (patchRow), never a direct UPDATE. The store upserts
// whole rows, so a direct write is undone by the next store write of that
// document.

/**
 * The folders a file picked up in `openId` can go to from the dock: the ones
 * inside the open folder, then the ones next to it. At the top, every top
 * folder. `bestId` leads, from wherever it is.
 */
export function dockFolders(folders: DocumentFolder[], openId: string | null, bestId: string | null): DocumentFolder[] {
  const inside = openId === MY_FILES_VIEW ? foldersInParent(folders, null) : foldersInParent(folders, openId);
  const open = folders.find((f) => f.id === openId);
  const beside = open ? foldersInParent(folders, open.parent_id ?? null).filter((f) => f.id !== open.id) : [];
  const parent = open?.parent_id ? folders.filter((f) => f.id === open.parent_id) : [];
  const near = [...inside, ...beside, ...parent];
  const best = folders.filter((f) => f.id === bestId && !near.includes(f));
  return dockOrder([...best, ...near], bestId);
}
