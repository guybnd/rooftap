import {
  addedViaMetadata,
  DOCUMENTS_BUCKET,
  LINK_UPLOAD_MAX_BYTES,
  LINK_UPLOAD_MAX_LABEL,
  documentDisplayFilename,
  documentMimeFromBytes,
  folderPathProblem,
  guessFileFields,
  normalizeTags,
  readingPatch,
  reportError,
  safeDocumentFilename,
  splitFolderPath,
  type AcceptedDocumentType,
  type DocType,
  type Document,
} from "@homeup/core";
import { readFiledDocument } from "@/lib/ai/filed-document";
import { documentUploadRefusal, readDocumentFile, storeDocumentFile } from "@/lib/document-files";
import { UPLOAD_URL_TTL_SECONDS, fileGate } from "@/lib/files/gate";
import { FILE_KINDS, type FileKind } from "@/lib/files/kinds";
import { isUuid } from "@/lib/files/paths";
import { serverFiles } from "@/lib/files/server-files";
import { makeFolderPath } from "@/lib/household-folders";
import type { ToolData } from "@/lib/mcp/tool-data";
import { personToday, type AppConnection } from "@/lib/mcp/tool-kit";
import type { createAdminClient } from "@/lib/supabase/admin";

// Files a connected app sends by link (HOUP-1104), for the start_upload and
// finish_upload tools. A tool call can't carry a big file, so:
//   1. start_upload answers a link that takes one file of one type and size;
//   2. the app PUTs the bytes there, straight to the file store;
//   3. finish_upload checks what arrived and files it in Documents.
//
// What keeps it safe:
// - An upload belongs to one person, household and connection. Another app of
//   the same person can't finish it, and all of them get the same "no upload".
// - The link writes to a waiting place only. finish_upload reads those bytes
//   once, checks them, and files the bytes it checked at a second path that
//   the app is never told. So a link used again can't change a filed document.
// - Finishing twice, also at the same moment, files one document: a call
//   claims the row first, and the document's id is fixed when it starts.
// - Cleanup removes only paths a row here names, a day after they started (and
//   an hour more, see CLEANUP_AFTER_MS). It never scans storage for files that look unused.
// - The link is a key: it goes in the answer and nowhere else. Never log it.

type Admin = ReturnType<typeof createAdminClient>;

/** How long an upload may wait to be finished, and how long finishing it again answers the same. */
export const UPLOAD_LIFE_MS = 24 * 60 * 60_000;
/** Unfinished uploads one person may have waiting. */
export const MAX_WAITING_UPLOADS = 20;
/** A claim older than this is from a call that died: longer than the MCP route may run. */
const CLAIM_LIFE_MS = 90_000;
/** How long a second finish waits for the first before it says to call again. */
const WAIT_FOR_OTHER_MS = 25_000;
/** How long the Assistant model may take to read the file. It is filed by then, under the name from the rules. */
const READING_MS = 25_000;
/** Cleanup starts this long after an upload can no longer be finished, so it never meets a finish_upload that is still running. */
const CLEANUP_AFTER_MS = UPLOAD_LIFE_MS + 60 * 60_000;
/** Rows cleanup reads at a time, how many it works on at once, and how long one run starts new work (the route may run 60 s). */
const CLEANUP_BATCH = 200;
const CLEANUP_AT_ONCE = 10;
const CLEANUP_RUN_MS = 40_000;

interface PendingUpload {
  id: string;
  group_id: string;
  user_id: string | null;
  connection: string;
  document_id: string;
  pending_path: string;
  filed_path: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  created_at: string;
  claimed_at: string | null;
  finished_at: string | null;
}

export interface UploadOwner {
  admin: Admin;
  db: ToolData;
  userId: string;
  groupId: string;
  connection: AppConnection;
}

export interface UploadDetails {
  title?: string;
  doc_type?: DocType;
  folder?: string;
  tags?: string[];
  expiry_date?: string;
}

type Refused = { error: string };
const NO_UPLOAD: Refused = { error: "No upload with that id from this app. Start a new one with start_upload." };

const FILED_AND_DELETED: Refused = { error: "That file was filed, and has been deleted in Rooftap since." };

const age = (since: string) => Date.now() - Date.parse(since);
const table = (admin: Admin) => admin.from("pending_uploads");

export async function startUpload(owner: UploadOwner, file: { filename: string; mimeType: AcceptedDocumentType; sizeBytes: number }) {
  const { admin, userId, groupId, connection } = owner;
  if (file.sizeBytes > LINK_UPLOAD_MAX_BYTES) return { error: `The file is too large (max ${LINK_UPLOAD_MAX_LABEL}).` };

  const { data: waiting, error } = await table(admin)
    .select("id")
    .eq("user_id", userId)
    .is("finished_at", null)
    .gte("created_at", new Date(Date.now() - UPLOAD_LIFE_MS).toISOString())
    .limit(MAX_WAITING_UPLOADS);
  if (error) throw new Error(`pending_uploads: ${error.message}`);
  if ((waiting ?? []).length >= MAX_WAITING_UPLOADS) {
    return { error: `${MAX_WAITING_UPLOADS} uploads are already waiting. Finish them first, or wait until they expire a day after they started.` };
  }

  const id = crypto.randomUUID();
  const documentId = crypto.randomUUID();
  const name = safeDocumentFilename(file.filename, file.mimeType);
  // The gate checks the person, the type and the household's space, and names the path.
  const link = await fileGate(admin, userId).upload("document", {
    groupId,
    itemId: documentId,
    filename: name,
    mimeType: file.mimeType,
    sizeBytes: file.sizeBytes,
  });
  if (!link.ok) return { error: link.error };

  const saved = await table(admin).insert({
    id,
    group_id: groupId,
    user_id: userId,
    connection: connection.id,
    document_id: documentId,
    pending_path: link.path,
    filed_path: `${groupId}/${documentId}/${crypto.randomUUID()}-${name}`,
    filename: file.filename,
    mime_type: file.mimeType,
    size_bytes: file.sizeBytes,
    created_at: new Date().toISOString(),
  });
  if (saved.error) throw new Error(`pending_uploads: ${saved.error.message}`);
  return {
    upload_id: id,
    upload_url: link.url,
    method: "PUT" as const,
    headers: link.headers,
    expires_at: new Date(Date.now() + link.lastsSeconds * 1000).toISOString(),
  };
}

/** The upload, when this person started it in this household through this connection. */
async function ownUpload({ admin, userId, groupId, connection }: UploadOwner, id: string): Promise<PendingUpload | null> {
  if (!isUuid(id)) return null;
  const { data, error } = await table(admin)
    .select("*")
    .eq("id", id)
    .eq("user_id", userId)
    .eq("group_id", groupId)
    .eq("connection", connection.id)
    .maybeSingle();
  if (error) throw new Error(`pending_uploads: ${error.message}`);
  return data as PendingUpload | null;
}

/** Takes the row for this call. False when another call took it first. */
async function claim(admin: Admin, row: PendingUpload): Promise<boolean> {
  if (row.claimed_at && age(row.claimed_at) < CLAIM_LIFE_MS) return false;
  const write = table(admin).update({ claimed_at: new Date().toISOString() }).eq("id", row.id);
  const { data, error } = await (row.claimed_at ? write.eq("claimed_at", row.claimed_at) : write.is("claimed_at", null)).select("id");
  if (error) throw new Error(`pending_uploads: ${error.message}`);
  return (data ?? []).length === 1;
}

async function patchRow(admin: Admin, id: string, patch: { claimed_at?: null; finished_at?: string }): Promise<void> {
  const { error } = await table(admin).update(patch).eq("id", id);
  // The next finish_upload sorts it out: a stale claim lapses, and a document already filed is found by its id.
  if (error) reportError("[uploads] could not update an upload's row", error.message);
}

export async function finishUpload(
  owner: UploadOwner,
  id: string,
  details: UploadDetails,
): Promise<Refused | { document: Document; already: boolean }> {
  const { admin, db } = owner;
  const names = splitFolderPath(details.folder);
  const problem = folderPathProblem(names);
  if (problem) return { error: problem };

  const giveUp = Date.now() + WAIT_FOR_OTHER_MS;
  let row = await ownUpload(owner, id);
  for (;;) {
    if (!row) return NO_UPLOAD;
    if (row.finished_at) {
      const document = await db.row<Document>("documents", row.document_id);
      return document ? { document, already: true } : FILED_AND_DELETED;
    }
    if (age(row.created_at) > UPLOAD_LIFE_MS) return { error: "That upload has expired. Start a new one with start_upload." };
    if (await claim(admin, row)) break;
    if (Date.now() > giveUp) return { error: "This file is still being filed. Call finish_upload again in a moment." };
    await new Promise((resolve) => setTimeout(resolve, 1000));
    row = await ownUpload(owner, id);
  }

  let filed = false;
  try {
    // A call that died after it filed the document: the answer is that document.
    const before = await db.row<Document>("documents", row.document_id);
    if (!before && (await becameDocument(admin, row))) return FILED_AND_DELETED;
    const result = before ? { document: before, already: true } : await fileUpload(owner, row, names, details);
    if ("error" in result) return result;
    filed = true;
    await patchRow(admin, row.id, { finished_at: new Date().toISOString() });
    await removeWaitingFile(admin, row);
    if (result.already) return result;
    return { document: await fillIn(owner, result.document, details), already: false };
  } finally {
    if (!filed) await patchRow(admin, row.id, { claimed_at: null });
  }
}

/** Whether this upload was filed as a document, also when a person deleted it since. */
async function becameDocument(admin: Admin, row: PendingUpload): Promise<boolean> {
  return !!(await FILE_KINDS.document.find(admin, { id: row.document_id }, { anyState: true }));
}

/** Takes the sent file out of the waiting place. The cleanup gets what this could not remove. */
async function removeWaitingFile(admin: Admin, row: PendingUpload): Promise<void> {
  await serverFiles(admin)
    .remove(DOCUMENTS_BUCKET, [row.pending_path])
    .catch((e: unknown) => reportError("[uploads] could not remove a waiting file", e instanceof Error ? e.message : String(e)));
}

/** Checks the bytes that arrived and files those same bytes as the document. */
async function fileUpload(
  { admin, db, userId, groupId, connection }: UploadOwner,
  row: PendingUpload,
  names: string[],
  details: UploadDetails,
): Promise<Refused | { document: Document; already: false }> {
  const buffer = await readDocumentFile(admin, groupId, { storage_path: row.pending_path, source: "capture" });
  if (!buffer) return { error: "The file has not arrived. PUT it to upload_url first, then call finish_upload." };
  const bytes = new Uint8Array(buffer);
  if (bytes.length !== Number(row.size_bytes)) {
    // A store may refuse to overwrite, so make room for the right file.
    await removeWaitingFile(admin, row);
    return { error: `${bytes.length} bytes arrived, but start_upload was told ${row.size_bytes}. Send the file again, or start again with the right size.` };
  }
  // The type comes from the bytes: the name and the header are only what the app says.
  const mimeType = documentMimeFromBytes(bytes);
  if (!mimeType) {
    await removeWaitingFile(admin, row);
    return { error: "Only PDF files and pictures (JPG, PNG, WebP) can be filed." };
  }
  if (age(row.created_at) > UPLOAD_URL_TTL_SECONDS * 1000) {
    // The space start_upload set aside has lapsed, so ask again.
    const refusal = await documentUploadRefusal(admin, groupId, bytes.length);
    if (refusal) return { error: refusal };
  }

  await storeDocumentFile(admin, { path: row.filed_path, bytes, mimeType });
  const { folderId } = names.length ? await makeFolderPath(db, names) : { folderId: null };
  const filename = documentDisplayFilename(row.filename, mimeType);
  // Named by the rules first, so the file is safe in Documents before anything slow.
  const guess = guessFileFields({ filename, mimeType, folderId, today: await personToday(admin, userId) });
  const document = {
    id: row.document_id,
    storage_path: row.filed_path,
    filename,
    mime_type: mimeType,
    size_bytes: bytes.length,
    doc_type: details.doc_type ?? guess.docType,
    title: details.title?.trim() || guess.title,
    source: "capture",
    expiry_date: details.expiry_date ?? guess.expiryDate,
    tags: normalizeTags(details.tags ?? guess.tags),
    metadata: addedViaMetadata(connection.app),
    uploaded_by: userId,
    folder_id: folderId,
  };
  // If this fails, the filed copy stays until a retry writes it again or the cleanup removes it.
  await db.insert("documents", document);
  return { document: { ...document, group_id: groupId } as unknown as Document, already: false };
}

/**
 * Names and files the document as a file added in the apps is: the
 * household's Assistant model reads it, or the rules do. What the app said
 * itself stays, and so does an edit a person made meanwhile.
 */
async function fillIn({ admin, db, userId, groupId }: UploadOwner, document: Document, details: UploadDetails): Promise<Document> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const read = await Promise.race([
      readFiledDocument({ admin, db, userId, groupId, doc: document, droppedFolderId: document.folder_id }).then((r) => r.read),
      new Promise<null>((resolve) => (timer = setTimeout(() => resolve(null), READING_MS))),
    ]);
    const now = await db.row<Document>("documents", document.id);
    if (!read || !now) return now ?? document;
    const uploaded = {
      title: document.title ?? "",
      docType: document.doc_type,
      folderId: document.folder_id ?? null,
      expiryDate: document.expiry_date ?? null,
      tags: document.tags ?? [],
    };
    const patch = readingPatch(uploaded, now, read);
    if (details.title?.trim()) delete patch.title;
    if (details.doc_type) delete patch.doc_type;
    if (details.expiry_date) delete patch.expiry_date;
    if (details.tags) delete patch.tags;
    if (document.folder_id) delete patch.folder_id;
    if (Object.keys(patch).length === 0) return now;
    await db.update("documents", document.id, patch);
    return { ...now, ...patch };
  } catch (e) {
    // The file is filed; only its better name is missing.
    reportError("[uploads] could not read a new file", e instanceof Error ? e.message : String(e));
    return document;
  } finally {
    clearTimeout(timer);
  }
}

/** Whether any row still shows the file at this path, for any person. */
async function isNamed(admin: Admin, groupId: string, path: string): Promise<boolean> {
  for (const kind of Object.values(FILE_KINDS) as FileKind[]) {
    if (!(kind.areas as readonly string[]).includes(DOCUMENTS_BUCKET)) continue;
    if ((await kind.namedBy(admin, groupId, DOCUMENTS_BUCKET, path)).length) return true;
  }
  return false;
}

/** Removes one old upload's files and its row. */
async function cleanUpOne(admin: Admin, row: PendingUpload): Promise<void> {
  const paths = [];
  if (!(await isNamed(admin, row.group_id, row.pending_path))) paths.push(row.pending_path);
  const filed = row.finished_at || (await becameDocument(admin, row));
  if (!filed && !(await isNamed(admin, row.group_id, row.filed_path))) paths.push(row.filed_path);
  await serverFiles(admin).remove(DOCUMENTS_BUCKET, paths);
  const gone = await table(admin).delete().eq("id", row.id);
  if (gone.error) throw new Error(gone.error.message);
}

/**
 * Removes uploads that can no longer be finished: the file each row names in
 * the waiting place and, when it never became a document, the copy made to
 * file it. A file that can't be removed keeps its row for next time, and
 * never holds up the rows after it.
 */
export async function cleanUpUploads(admin: Admin): Promise<{ removed: number; failed: number }> {
  const stopAt = Date.now() + CLEANUP_RUN_MS;
  const before = new Date(Date.now() - CLEANUP_AFTER_MS).toISOString();
  let after = new Date(0).toISOString();
  let removed = 0;
  let failed = 0;
  for (;;) {
    const { data, error } = await table(admin).select("*").lt("created_at", before).gt("created_at", after).order("created_at").limit(CLEANUP_BATCH);
    if (error) throw new Error(`pending_uploads: ${error.message}`);
    const rows = (data ?? []) as PendingUpload[];
    for (let i = 0; i < rows.length; i += CLEANUP_AT_ONCE) {
      if (Date.now() > stopAt) return { removed, failed };
      for (const done of await Promise.allSettled(rows.slice(i, i + CLEANUP_AT_ONCE).map((row) => cleanUpOne(admin, row)))) {
        if (done.status === "fulfilled") removed++;
        else {
          failed++;
          reportError("[uploads] could not clean up an old upload", done.reason instanceof Error ? done.reason.message : String(done.reason));
        }
      }
    }
    if (rows.length < CLEANUP_BATCH) return { removed, failed };
    after = rows[rows.length - 1].created_at;
  }
}
