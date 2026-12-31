// FLUX-98 / FLUX-103 / HOUP-83: the central documents store — moved here from
// apps/web/src/lib/documents.ts (HOUP-83) so both apps/web and apps/mobile
// share one implementation. All capture/intake flows upload through
// `uploadDocument`, then attach the row to any number of services via
// `linkDocument` (polymorphic many-to-many). Files live in the private
// `documents` bucket (hosted: Cloudflare R2 first, see document-storage.ts);
// the bucket enforces a 50 MB cap and image/pdf only server-side. These helpers add the same checks client-side for fast
// feedback and wrap upload/link/list/sign/delete.
//
// Land here first for anything touching document storage. Additive — it does
// not replace the legacy cost_documents / warranty_files / grocery receipt
// silos (FLUX-106 unifies via `listUnifiedDocuments`).
//
// HOUP-83: `uploadDocument`/`registerDocument` take a platform-neutral
// `DocumentUploadInput` instead of a browser `File` — web builds one from a
// `File` in its thin facade (apps/web/src/lib/documents.ts); native builds
// one from an expo-image-picker/expo-document-picker asset.

import { authGateway } from '../../auth/gateway';
import { ADDED_VIA_ASSISTANT } from './assistant-files';
import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  Document,
  DocumentEntityType,
  DocumentLink,
  DocumentSource,
  DocType,
  PickerOption,
} from '../../types';
import { syncState, type Observable } from '@legendapp/state';
import { onChangeRemote } from '@legendapp/state/sync';
import { writeErrorAction } from '../../data/create-group-store';
import { documents$ } from '../../data/stores';
import { answered, keptRead } from '../../data/kept-reads';
import { envRandomUUID } from '../../data/store-environment';
import { readAllRows } from '../../data/read-all-rows';
import { deleteDocumentReminder } from '../../reminders';
import type { ModuleFeatureId } from '../../module-features';
import { getDocumentStorage, requestDocumentStorage } from './document-storage';
import { deleteCostReceipt, gateFileUrl, gateRemoveFile, gateUpload, putToUploadLink, removeStoredFile } from '../../data/file-gate-client';
import { DOCUMENT_FILE_LIMITS } from '../../entitlements';
import type { SectionHue } from '../../section-hues';
import { daysUntilISO } from '../../date-utils';
import { formatDate } from '../../locale';
import type { PopPair } from '../../pop-look';
import { DOC_TYPE_META, DOC_TYPES, EXPIRY_CATEGORIES, documentDay, normalizeTags } from './doc-kinds';
export { DOC_TYPE_META, DOC_TYPES, EXPIRY_CATEGORIES, documentDay, normalizeTags };

/** Human label for a document category, falling back to the raw value. */
export function docTypeLabel(docType: string): string {
  return DOC_TYPE_META[docType]?.label ?? docType;
}

/** doc_type options for category pickers — all categories except the legacy 'bill'. */
export const DOC_TYPE_PICKER_OPTIONS: PickerOption[] = Object.keys(DOC_TYPE_META)
  .filter((k) => k !== 'bill')
  .map((k) => ({ value: k, primary: DOC_TYPE_META[k].label, group: null }));


/** Default name: "<Category> – <date>[ – <OCR title>]". */
export function defaultDocName(docType: DocType, ocrTitle?: string | null): string {
  const datePart = formatDate(new Date(), { day: 'numeric', month: 'short', year: 'numeric' });
  const base = `${docTypeLabel(docType)} – ${datePart}`;
  return ocrTitle ? `${base} – ${ocrTitle}` : base;
}

export const DOCUMENTS_BUCKET = 'documents';

// The largest document any household may upload (a comped household on R2,
// .docs/r2-storage.md). Clients only pre-check against this; the /api/storage
// route enforces each household's own cap (entitlements.ts).
export const DOCUMENT_MAX_BYTES = DOCUMENT_FILE_LIMITS.exempt.bytes;
/** The standard (Free) cap as users read it, for upload hints. */
export const DOCUMENT_MAX_LABEL = DOCUMENT_FILE_LIMITS.free.label;
// Supabase Storage's cap: the documents bucket's file_size_limit, and the most
// a Supabase Free project allows per file. Applies when a file falls back to
// Supabase (self-host, or R2 unreachable); keep it in step with the bucket.
export const SUPABASE_DOCUMENT_MAX_BYTES = 50 * 1024 * 1024;
export const SUPABASE_DOCUMENT_MAX_LABEL = '50 MB';
export const DOCUMENT_ACCEPTED_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
] as const;

/**
 * Platform-neutral upload payload. Web passes the in-memory `body`; native
 * may pass a local file `uri` instead, which is streamed to R2 from disk and
 * only read into memory if the file falls back to Supabase Storage.
 */
export interface DocumentUploadInput {
  body?: Blob | ArrayBuffer | FormData;
  uri?: string;
  filename: string;
  mimeType: string | null;
  sizeBytes: number;
}

/** Returns an error message if the file metadata is invalid, or null if it passes. */
export function validateDocumentMeta({
  mimeType,
  sizeBytes,
}: {
  mimeType: string | null;
  sizeBytes: number;
}): string | null {
  if (!mimeType || !(DOCUMENT_ACCEPTED_TYPES as readonly string[]).includes(mimeType)) {
    return 'Only images (JPG, PNG, WebP) or PDF files are allowed.';
  }
  if (sizeBytes > DOCUMENT_MAX_BYTES) {
    return `File is too large (max ${DOCUMENT_FILE_LIMITS.exempt.label}).`;
  }
  return null;
}

export interface UploadDocumentArgs {
  supabase: SupabaseClient;
  groupId: string;
  input: DocumentUploadInput;
  docType: DocType;
  source: DocumentSource;
  title?: string;
  parsed?: unknown;
  expiryDate?: string | null;  // FLUX-113: YYYY-MM-DD
  tags?: string[];             // FLUX-113: free-text filing tags
  metadata?: Record<string, unknown>;  // FLUX-133: per-category sub-fields
  /** Filing folder (document_folders); left out = root. */
  folderId?: string | null;
  /** HOUP-851: file it as "Just me" (an upload into My files). Needs documents.just-me. */
  justMe?: boolean;
}


/**
 * Validate, upload to the documents bucket, and record a `documents` row.
 * Throws with a user-presentable message on validation/upload failure.
 */
export async function uploadDocument({
  supabase,
  groupId,
  input,
  docType,
  source,
  title,
  parsed,
  expiryDate,
  tags,
  metadata,
  folderId,
  justMe,
}: UploadDocumentArgs): Promise<Document> {
  const validationError = validateDocumentMeta({ mimeType: input.mimeType, sizeBytes: input.sizeBytes });
  if (validationError) throw new Error(validationError);

  const { data: { user } } = await authGateway.getUser(supabase);
  if (!user) throw new Error('Not signed in');

  // Pre-generate the row id so the storage path and the metadata row agree.
  const documentId = envRandomUUID();
  const safeName = input.filename.replace(/[^\w.\-]/g, '_');
  let path = `${groupId}/${documentId}/${envRandomUUID()}-${safeName}`;

  // The file gate names the path and checks the household's plan.
  const gated = input.mimeType
    ? await gateUpload('document', { groupId, itemId: documentId, filename: input.filename, mimeType: input.mimeType, sizeBytes: input.sizeBytes, body: input.body, uri: input.uri })
    : undefined;
  if (gated && 'error' in gated) throw new Error(gated.error);
  if (gated) path = gated.path;
  const storedInR2 = !!gated || (await uploadToR2(path, input));
  if (!storedInR2) {
    if (input.sizeBytes > SUPABASE_DOCUMENT_MAX_BYTES) {
      throw new Error(`File is too large (max ${SUPABASE_DOCUMENT_MAX_LABEL}).`);
    }
    const env = getDocumentStorage();
    const body = input.body ?? (input.uri && env?.readFile ? await env.readFile(input.uri) : undefined);
    if (!body) throw new Error('Could not read the file. Please try again.');
    const { error: upErr } = await supabase.storage
      .from(DOCUMENTS_BUCKET)
      .upload(path, body, { contentType: input.mimeType ?? undefined });
    if (upErr) throw new Error('Upload failed. Please try again.');
  }

  const { data, error: insErr } = await supabase
    .from('documents')
    .insert({
      id: documentId,
      group_id: groupId,
      storage_path: path,
      filename: input.filename,
      mime_type: input.mimeType || null,
      size_bytes: input.sizeBytes,
      doc_type: docType,
      title: title ?? null,
      parsed: parsed ?? null,
      source,
      expiry_date: expiryDate ?? null,
      tags: normalizeTags(tags),
      metadata: metadata ?? {},
      uploaded_by: user.id,
      ...(folderId ? { folder_id: folderId } : {}),
      ...(justMe ? { private: true } : {}),
    })
    .select()
    .single();

  if (insErr || !data) {
    // Roll back the orphaned storage object so we don't leak files.
    if (gated) await gateRemoveFile(DOCUMENTS_BUCKET, path);
    else if (storedInR2) await requestDocumentStorage({ op: 'delete', bucket: DOCUMENTS_BUCKET, path });
    else await supabase.storage.from(DOCUMENTS_BUCKET).remove([path]);
    throw new Error('Could not save the document. Please try again.');
  }

  // FLUX-150: upload stays online-only, but pull the new row into the local
  // store immediately rather than waiting for the next fallback sync.
  void syncState(documents$(groupId)).sync();

  return data as Document;
}

/**
 * Put a new document straight into R2 when the server offers it. false means
 * the caller should upload to Supabase Storage instead: R2 isn't configured,
 * the server couldn't be asked, or the R2 upload itself failed.
 */
async function uploadToR2(path: string, input: DocumentUploadInput): Promise<boolean> {
  const reply = await requestDocumentStorage({
    op: 'upload',
    bucket: DOCUMENTS_BUCKET,
    path,
    mimeType: input.mimeType ?? undefined,
    sizeBytes: input.sizeBytes,
  });
  // The server knows this household's cap; a refusal is final, not a fallback.
  if (reply?.provider === 'refused') throw new Error(reply.error);
  if (reply?.provider !== 'r2' || !reply.url) return false;
  try {
    return await putToUploadLink(reply.url, reply.headers ?? {}, { body: input.body, uri: input.uri });
  } catch {
    return false;
  }
}

/**
 * Register an existing storage object as a `documents` row WITHOUT re-uploading.
 * Used by the grocery flow: the FLUX-95 pipeline already uploaded the receipt to
 * the cost-documents bucket — we register it in the store pointing at that same
 * object so groceries appear in the store without a second upload or an orphan.
 */
export interface RegisterDocumentArgs {
  supabase: SupabaseClient;
  groupId: string;
  storagePath: string;
  filename: string;
  docType: DocType;
  source: DocumentSource;
  mimeType?: string | null;
  sizeBytes?: number | null;
  title?: string;
  parsed?: unknown;
  expiryDate?: string | null;  // FLUX-113
  tags?: string[];             // FLUX-113
  metadata?: Record<string, unknown>;  // FLUX-133
}

export async function registerDocument({
  supabase,
  groupId,
  storagePath,
  filename,
  docType,
  source,
  mimeType,
  sizeBytes,
  title,
  parsed,
  expiryDate,
  tags,
  metadata,
}: RegisterDocumentArgs): Promise<Document> {
  const { data: { user } } = await authGateway.getUser(supabase);
  if (!user) throw new Error('Not signed in');

  const { data, error } = await supabase
    .from('documents')
    .insert({
      group_id: groupId,
      storage_path: storagePath,
      filename,
      mime_type: mimeType ?? null,
      size_bytes: sizeBytes ?? null,
      doc_type: docType,
      title: title ?? null,
      parsed: parsed ?? null,
      source,
      expiry_date: expiryDate ?? null,
      tags: normalizeTags(tags),
      metadata: metadata ?? {},
      uploaded_by: user.id,
    })
    .select()
    .single();

  if (error || !data) throw new Error('Could not register the document.');

  // FLUX-150: same as uploadDocument — pull the newly-registered row into the
  // local store right away instead of waiting for the next fallback sync.
  void syncState(documents$(groupId)).sync();

  return data as Document;
}

export interface LinkDocumentArgs {
  supabase: SupabaseClient;
  documentId: string;
  groupId: string;
  entityType: DocumentEntityType;
  entityId: string;
  linkRole?: string;
}

/** Attach a document to a service. Idempotent via the UNIQUE constraint. */
/**
 * HOUP-851: make a file "Just me" (or shared again). It writes straight to the
 * server, not through the synced store, because the server can refuse: a file
 * that someone else's older receipt row or a shop also names stays shared.
 * The server carries the setting to the file's older receipt rows and its
 * reminder. Returns null on success, else the words to show.
 */
export async function setDocumentJustMe(supabase: SupabaseClient, documentId: string, isPrivate: boolean): Promise<string | null> {
  const { data, error } = await supabase.from('documents').update({ private: isPrivate }).eq('id', documentId).select('id');
  if (error) {
    return /stays shared/.test(error.message)
      ? 'This file belongs to a cost line or a shop, so it stays shared.'
      : 'Could not change who sees this file. Try again.';
  }
  return data && data.length > 0 ? null : 'Could not change who sees this file. Try again.';
}

export async function linkDocument({
  supabase,
  documentId,
  groupId,
  entityType,
  entityId,
  linkRole,
}: LinkDocumentArgs): Promise<DocumentLink> {
  const { data, error } = await supabase
    .from('document_links')
    .upsert(
      {
        document_id: documentId,
        group_id: groupId,
        entity_type: entityType,
        entity_id: entityId,
        link_role: linkRole ?? null,
      },
      { onConflict: 'document_id,entity_type,entity_id' }
    )
    .select()
    .single();

  if (error || !data) throw new Error('Could not link the document.');
  return data as DocumentLink;
}

/** Remove a single document↔service link (leaves the document in the store). */
export async function unlinkDocument(
  supabase: SupabaseClient,
  link: Pick<DocumentLink, 'document_id' | 'entity_type' | 'entity_id'>
): Promise<void> {
  await supabase
    .from('document_links')
    .delete()
    .eq('document_id', link.document_id)
    .eq('entity_type', link.entity_type)
    .eq('entity_id', link.entity_id);
}

export interface ListDocumentsFilters {
  docType?: DocType;
  source?: DocumentSource;
}

/** List all of a group's documents, newest first, with optional filters. */
export async function listDocuments(
  supabase: SupabaseClient,
  groupId: string,
  filters?: ListDocumentsFilters
): Promise<Document[]> {
  return keptRead(`documents:${groupId}:${filters?.docType ?? ''}:${filters?.source ?? ''}`, async () =>
    answered<Document>(
      await readAllRows<Document>(
        () => {
          let query = supabase.from('documents').select('*').eq('group_id', groupId);
          if (filters?.docType) query = query.eq('doc_type', filters.docType);
          if (filters?.source) query = query.eq('source', filters.source);
          return query;
        },
        { by: 'created_at', descending: true },
      ),
    ),
  );
}

/** Distinct tags used across a group's documents — for tag autocomplete (FLUX-114). */
export async function listDocumentTags(
  supabase: SupabaseClient,
  groupId: string
): Promise<string[]> {
  const rows = await readAllRows<{ tags: string[] | null }>(() =>
    supabase.from('documents').select('id, tags').eq('group_id', groupId),
  );
  const set = new Set<string>();
  for (const row of answered<{ tags: string[] | null }>(rows)) {
    for (const t of row.tags ?? []) set.add(t);
  }
  return [...set].sort();
}

/** All document links for a group — for resolving link chips in the browse view. */
export async function listLinksForGroup(
  supabase: SupabaseClient,
  groupId: string
): Promise<DocumentLink[]> {
  return answered<DocumentLink>(
    await readAllRows<DocumentLink>(() => supabase.from('document_links').select('*').eq('group_id', groupId)),
  );
}

/** List the documents linked to one service (e.g. a cost item), newest first. */
export async function listDocumentsForEntity(
  supabase: SupabaseClient,
  entityType: DocumentEntityType,
  entityId: string
): Promise<Document[]> {
  return keptRead(`linked-documents:${entityType}:${entityId}`, async () => {
    const result = await supabase
      .from('document_links')
      .select('documents(*)')
      .eq('entity_type', entityType)
      .eq('entity_id', entityId)
      .order('created_at', { ascending: false });
    // A deleted document keeps its links (soft delete) but its file is gone.
    return answered<{ documents: Document | null }>(result)
      .map((row) => row.documents)
      .filter((d): d is Document => d != null && !d.deleted);
  });
}

/** Storage paths of a cost item's legacy cost_documents — for dedup on the cost card. */
export async function listCostDocumentPaths(
  supabase: SupabaseClient,
  costItemId: string
): Promise<string[]> {
  return keptRead(`cost-document-paths:${costItemId}`, async () =>
    answered<{ storage_path: string }>(await supabase.from('cost_documents').select('storage_path').eq('cost_item_id', costItemId)).map((r) => r.storage_path)
  );
}

// ── Read-merge (FLUX-106) ────────────────────────────────────────────────────
// The store doesn't own legacy files (cost_documents, warranty_files, grocery
// receipts) — those silos still exist. listUnifiedDocuments surfaces EVERYTHING
// in /documents by unioning store rows with live legacy rows, deduped by storage
// path (a store row wins, since it's richer/manageable). Legacy entries are
// open-only and carry the service they belong to as a static chip.

type LegacyCostDocument = { id: string; storage_path: string; filename: string; doc_type: string; created_at: string; cost_item_id: string };
type LegacyReceipt = { id: string; receipt_path: string; receipt_name: string | null; created_at: string };

export interface UnifiedDocument {
  key: string;                 // stable react key
  storeId: string | null;      // documents.id when a real store row, else null (legacy)
  title: string | null;
  filename: string;
  docType: string;             // DocType for store rows; legacy kind/doc_type otherwise
  source: DocumentSource;
  createdAt: string;
  storagePath: string;
  bucket: string;
  legacy: boolean;
  groupId: string;
  expiryDate: string | null;   // FLUX-113: store rows only; legacy entries are null
  tags: string[];               // FLUX-113: store rows only; legacy entries are empty
  metadata: Record<string, unknown>;  // FLUX-133: store rows only; legacy entries are empty
  uploadedBy: string | null;   // FLUX-125: store rows only; legacy entries are null
  /** HOUP-851: "Just me", only the uploader sees it. Store rows only. */
  private?: boolean;
  /** HOUP-1138: when it was pinned to the top of Documents. Store rows only. */
  pinnedAt?: string | null;
  /** Filing folder; null = root. Always null for legacy entries, which have
   *  no store row to record a folder on and so always read as root. */
  folderId: string | null;
  /** For legacy entries: the service this file belongs to (rendered as a static chip). */
  impliedEntity?: { type: DocumentEntityType; id: string };
}

/** Which legacy silos listUnifiedDocuments merges in. Both default to on. */
export interface UnifiedLegacySources {
  /** Legacy cost_documents. Pass `documents.costs` (module-features.ts). */
  costs?: boolean;
  /** Legacy grocery receipts. Pass `documents.groceries` (module-features.ts). */
  groceries?: boolean;
}

// One shared empty value, so a row rebuilt from the same store row compares
// equal one level down (ui memoRow) instead of drawing again for a fresh {}.
const NO_TAGS: string[] = [];
const NO_METADATA: Record<string, unknown> = {};

function newestFirst(a: UnifiedDocument, b: UnifiedDocument): number {
  return a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0;
}

// One unified document per store row, kept while the row reads the same: a
// page that rebuilds its list keeps every unchanged row's object, so those
// rows never draw again (HOUP-1042). Checked field by field, since a reader
// that takes Legend's own objects (not useRows copies) sees them change in place.
const unifiedByRow = new WeakMap<Document, { from: unknown[]; doc: UnifiedDocument }>();

function rowFields(d: Document): unknown[] {
  return [d.id, d.title, d.filename, d.doc_type, d.source, d.created_at, d.storage_path, d.group_id, d.expiry_date, d.tags, d.metadata, d.uploaded_by, d.folder_id, d.private, d.pinned_at];
}

/** The list key of a file with a row in the store. */
export const storedDocumentKey = (id: string): string => `store:${id}`;

/** A store row as a unified document (the store's side of listUnifiedDocuments). */
function unifiedStoreDocument(d: Document): UnifiedDocument {
  const from = rowFields(d);
  const held = unifiedByRow.get(d);
  if (held && held.from.every((v, i) => Object.is(v, from[i]))) return held.doc;
  const doc: UnifiedDocument = {
    key: storedDocumentKey(d.id), storeId: d.id, title: d.title, filename: d.filename,
    docType: d.doc_type, source: d.source, createdAt: d.created_at,
    storagePath: d.storage_path, bucket: documentBucket(d.source), legacy: false, groupId: d.group_id,
    expiryDate: d.expiry_date, tags: d.tags ?? NO_TAGS, metadata: d.metadata ?? NO_METADATA, uploadedBy: d.uploaded_by,
    folderId: d.folder_id ?? null, private: d.private === true, pinnedAt: d.pinned_at ?? null,
  };
  unifiedByRow.set(d, { from, doc });
  return doc;
}

/**
 * The store's documents as unified documents, newest first, with no network
 * read. A screen draws these the moment it opens, while listLegacyDocuments
 * fetches the legacy files to merge in (HOUP-968: Documents waited on six
 * server reads before it drew a single file it already held).
 */
export function unifiedStoreDocuments(storeRows: Document[]): UnifiedDocument[] {
  const out: UnifiedDocument[] = [];
  for (const d of storeRows) if (!d.deleted) out.push(unifiedStoreDocument(d));
  return out.sort(newestFirst);
}

/**
 * The legacy files (bill attachments, grocery receipts) as unified documents,
 * newest first. `legacy` drops a silo (and skips its query) when the module
 * that owns it is switched off. Merge them with the store's own files through
 * mergeUnifiedDocuments.
 */
export async function listLegacyDocuments(
  supabase: SupabaseClient,
  groupId: string,
  legacy: UnifiedLegacySources = {}
): Promise<UnifiedDocument[]> {
  // Legacy cost_documents (group via the parent cost_item).
  // Modules: legacy bill files need documents and costs (module-features.ts).
  // Legacy grocery receipts (grocery_sessions.receipt_path, cost-documents bucket).
  // Modules: grocery receipts as documents need documents and groceries (module-features.ts).
  if (legacy.costs === false && legacy.groceries === false) return [];
  const [costDocs, sessions, deleted] = await Promise.all([
    legacy.costs === false
      ? []
      : readAllRows<LegacyCostDocument>(() =>
          supabase
            .from('cost_documents')
            .select('id, storage_path, filename, doc_type, created_at, cost_item_id, cost_items!inner(group_id)')
            .eq('cost_items.group_id', groupId),
        ).then((r) => answered<LegacyCostDocument>(r)),
    legacy.groceries === false
      ? []
      : readAllRows<LegacyReceipt>(() =>
          supabase
            .from('grocery_sessions')
            .select('id, receipt_path, receipt_name, created_at')
            .eq('group_id', groupId)
            .not('receipt_path', 'is', null),
        ).then((r) => answered<LegacyReceipt>(r)),
    // A file deleted here whose bill or receipt row is still there (deleted
    // offline, or by an older app) stays deleted.
    readAllRows<{ id: string; storage_path: string }>(() =>
      supabase.from('documents').select('id, storage_path').eq('group_id', groupId).eq('deleted', true).in('source', RECEIPT_SOURCES),
    ).then((r) => answered<{ id: string; storage_path: string }>(r)),
  ]);
  const gone = new Set(deleted.map((d) => d.storage_path));
  const out: UnifiedDocument[] = [];
  for (const r of costDocs) {
    if (gone.has(r.storage_path)) continue;
    out.push({
      key: `cost_documents:${r.id}`, storeId: null, title: null, filename: r.filename,
      docType: r.doc_type, source: 'cost', createdAt: r.created_at,
      storagePath: r.storage_path, bucket: COST_DOCUMENTS_BUCKET, legacy: true, groupId,
      expiryDate: null, tags: [], metadata: {}, uploadedBy: null, folderId: null,
      impliedEntity: { type: 'cost_item', id: r.cost_item_id },
    });
  }
  for (const r of sessions) {
    if (gone.has(r.receipt_path)) continue;
    out.push({
      key: `grocery_sessions:${r.id}`, storeId: null, title: null, filename: r.receipt_name ?? 'Receipt',
      docType: 'receipt', source: 'grocery', createdAt: r.created_at,
      storagePath: r.receipt_path, bucket: COST_DOCUMENTS_BUCKET, legacy: true, groupId,
      expiryDate: null, tags: [], metadata: {}, uploadedBy: null, folderId: null,
      impliedEntity: { type: 'grocery_session', id: r.id },
    });
  }
  return out.sort(newestFirst);
}

/**
 * The store's files and the legacy ones as one list, newest first. A file
 * the store registered from a legacy flow points at the same object: the
 * store's row wins and the legacy copy is dropped. With no legacy files the
 * store's list comes back as it is.
 */
export function mergeUnifiedDocuments(store: UnifiedDocument[], legacy: readonly UnifiedDocument[]): UnifiedDocument[] {
  if (legacy.length === 0) return store;
  const seen = new Set(store.map((d) => d.storagePath));
  const out = store.slice();
  for (const d of legacy) {
    if (seen.has(d.storagePath)) continue;
    seen.add(d.storagePath);
    out.push(d);
  }
  return out.sort(newestFirst);
}

/**
 * List a group's unified documents. `storeRows`, when provided, is used in
 * place of a fresh `documents`-table fetch for the native-row portion — FLUX-150
 * passes the `documents$` Legend store's current (offline-first) rows here so
 * the native portion no longer needs a network round-trip. The two legacy
 * silos (cost_documents, grocery receipts) are read side by side.
 * `legacy` drops a legacy silo (and skips its query) when the module that owns
 * it is switched off.
 */
export async function listUnifiedDocuments(
  supabase: SupabaseClient,
  groupId: string,
  storeRows?: Document[],
  legacy: UnifiedLegacySources = {}
): Promise<UnifiedDocument[]> {
  const [store, legacyDocs] = await Promise.all([
    storeRows ?? listDocuments(supabase, groupId),
    keptRead(`legacy-files:${groupId}:${legacy.costs !== false}:${legacy.groceries !== false}`, () => listLegacyDocuments(supabase, groupId, legacy)).catch(() => {
      // Never read here: the documents themselves are still found.
      return [];
    }),
  ]);
  // A kept answer can hold the bill or receipt of a file deleted since.
  const gone = new Set(store.filter((d) => d.deleted).map((d) => d.storage_path));
  return mergeUnifiedDocuments(unifiedStoreDocuments(store), gone.size ? legacyDocs.filter((d) => !gone.has(d.storagePath)) : legacyDocs);
}

// Legacy file silos live in their own buckets; documents registered into the
// store from those flows (grocery receipts, FLUX-106 cost/warranty dual-writes)
// point at the SAME object without re-upload. `source` is the discriminator —
// use it to resolve the right bucket.
const COST_DOCUMENTS_BUCKET = 'cost-documents';

/** Documents whose file is a bill or a grocery receipt, stored by Costs or Groceries. */
const RECEIPT_SOURCES: DocumentSource[] = ['cost', 'grocery'];

/** The storage bucket a document's object actually lives in. */
export function documentBucket(source: DocumentSource): string {
  return RECEIPT_SOURCES.includes(source) ? COST_DOCUMENTS_BUCKET : DOCUMENTS_BUCKET;
}

// HOUP-291: URLs are minted fresh on every view and consumed once (an
// embedded <img>/PDF fetch), so nothing depends on a long lifetime — 5
// minutes leaves headroom for a slow first paint while minimizing the window
// a leaked URL stays valid. Every signed-URL call site must reference this
// constant rather than a bare TTL number.
export const SIGNED_URL_TTL_SECONDS = 300;

/** Mint a short-lived signed URL to view a stored document (default 5 min). */
export async function signedDocumentUrl(
  supabase: SupabaseClient,
  storagePath: string,
  expiresIn = SIGNED_URL_TTL_SECONDS,
  bucket: string = DOCUMENTS_BUCKET
): Promise<string | null> {
  // The file gate signs from wherever the file is (.docs/r2-storage.md).
  const gated = await gateFileUrl(bucket, storagePath);
  if (gated !== undefined) return gated;
  // A server from before the gate: its R2 copy when there is one.
  if (bucket === DOCUMENTS_BUCKET) {
    const reply = await requestDocumentStorage({ op: 'view', bucket, path: storagePath });
    if (reply?.provider === 'r2' && reply.url) return reply.url;
  }
  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrl(storagePath, expiresIn);
  if (error || !data) return null;
  return data.signedUrl;
}

/** Signed URL for a document row, resolving its bucket from `source`. */
export function signedUrlForDocument(
  supabase: SupabaseClient,
  doc: Pick<Document, 'storage_path' | 'source'>,
  expiresIn = SIGNED_URL_TTL_SECONDS
): Promise<string | null> {
  return signedDocumentUrl(supabase, doc.storage_path, expiresIn, documentBucket(doc.source));
}

/** Rename a document's user-facing title. */
export async function renameDocument(
  supabase: SupabaseClient,
  documentId: string,
  title: string
): Promise<void> {
  await supabase
    .from('documents')
    .update({ title: title.trim() || null })
    .eq('id', documentId);
}

/**
 * Update a document's filing metadata (category, tags, expiry). Any group member
 * may recategorise/retag a shared document (RLS allows update group-wide); pass
 * only the fields you want to change. Tags are normalised before write.
 */
export interface UpdateDocumentMetadataArgs {
  docType?: DocType;
  tags?: string[];
  expiryDate?: string | null;
  title?: string;
  metadata?: Record<string, unknown>;
}

/**
 * Pure transform: a UI-facing metadata patch → raw `documents` row fields.
 * FLUX-150: shared by `updateDocumentMetadata` (Supabase-direct) and the
 * Documents page's Legend `patchRow` write, so the field mapping lives once.
 */
export function documentMetadataPatch(patch: UpdateDocumentMetadataArgs): Partial<Document> {
  const update: Partial<Document> = {};
  if (patch.docType !== undefined) update.doc_type = patch.docType;
  if (patch.tags !== undefined) update.tags = normalizeTags(patch.tags);
  if (patch.expiryDate !== undefined) update.expiry_date = patch.expiryDate || null;
  if (patch.title !== undefined) update.title = patch.title.trim() || null;
  if (patch.metadata !== undefined) update.metadata = patch.metadata;
  return update;
}

const sameValue = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** The stored row behind a file in the list, or null for an old file that the store does not hold. */
export function storedDocumentOf(doc: UnifiedDocument): Document | null {
  if (!doc.storeId) return null;
  return {
    id: doc.storeId,
    group_id: doc.groupId,
    title: doc.title,
    filename: doc.filename,
    storage_path: doc.storagePath,
    source: doc.source,
    doc_type: (doc.docType ?? 'other') as DocType,
    tags: doc.tags ?? [],
    expiry_date: doc.expiryDate ?? null,
    metadata: doc.metadata ?? {},
  } as Document;
}

/**
 * What Save in an edit form writes: only the fields the person changed since
 * the form opened, with their detail fields laid over the row as it is now.
 * A form copies the row when it opens, so writing every field back would undo
 * what another device, or the read of a new file, changed meanwhile.
 */
export function documentEditPatch(
  opened: Pick<Document, 'title' | 'filename' | 'doc_type' | 'tags' | 'expiry_date' | 'metadata'>,
  current: Pick<Document, 'metadata'>,
  form: Required<UpdateDocumentMetadataArgs>
): Partial<Document> {
  const next = documentMetadataPatch(form);
  const patch: Partial<Document> = {};
  if (form.title !== (opened.title ?? opened.filename)) patch.title = next.title;
  if (next.doc_type !== opened.doc_type) patch.doc_type = next.doc_type;
  if (!sameValue(next.tags, normalizeTags(opened.tags ?? []))) patch.tags = next.tags;
  if (!sameValue(next.expiry_date, opened.expiry_date)) patch.expiry_date = next.expiry_date;
  const before = opened.metadata ?? {};
  const changed = [...new Set([...Object.keys(before), ...Object.keys(form.metadata)])].filter((k) => !sameValue(before[k], form.metadata[k]));
  if (changed.length > 0) {
    const metadata = { ...(current.metadata ?? {}) };
    for (const k of changed) {
      if (form.metadata[k] === undefined) delete metadata[k];
      else metadata[k] = form.metadata[k];
    }
    patch.metadata = metadata;
  }
  return patch;
}

export async function updateDocumentMetadata(
  supabase: SupabaseClient,
  documentId: string,
  patch: UpdateDocumentMetadataArgs
): Promise<void> {
  const update = documentMetadataPatch(patch);
  if (Object.keys(update).length === 0) return;

  await supabase.from('documents').update(update).eq('id', documentId);
}

/**
 * Delete a document: tombstone the row (`deleted: true`, never a hard delete,
 * which would come back from a device's cache), then remove the stored file.
 * The row goes first, straight to the server: the file can't be brought back,
 * so nothing may touch it until the server has agreed to the delete. A refused
 * delete throws and leaves both in place. Offline the row's delete waits in
 * the store like any other change, and the file is left alone.
 * A bill or grocery receipt goes with the rows Costs and Groceries keep for it
 * (removeReceipt), or the list would show it again from those.
 */
export async function deleteDocument(
  supabase: SupabaseClient,
  doc: Pick<Document, 'id' | 'storage_path' | 'source' | 'group_id'>
): Promise<void> {
  const store$ = documents$(doc.group_id) as unknown as Record<string, Observable<Document>>;
  const { data, error, status } = await supabase.from('documents').update({ deleted: true }).eq('id', doc.id).select('id');
  if (error) {
    if (writeErrorAction(error, status, { online: true, attempts: 0 }) === 'drop') throw new Error(error.message);
    store$[doc.id].assign({ deleted: true });
    return;
  }
  if (!data?.length) throw new Error('The server did not delete the document');
  onChangeRemote(() => {
    store$[doc.id].delete();
  });
  if (documentBucket(doc.source) !== DOCUMENTS_BUCKET) {
    const failed = await removeReceipt(supabase, doc.storage_path);
    if (failed) throw new Error(failed);
    return;
  }
  // Before the file gate, the R2 copy had its own delete (a no-op elsewhere).
  await removeStoredFile(supabase, DOCUMENTS_BUCKET, doc.storage_path, () =>
    requestDocumentStorage({ op: 'delete', bucket: DOCUMENTS_BUCKET, path: doc.storage_path }),
  );
}

/**
 * Removes a bill or grocery receipt where Costs and Groceries keep it: the
 * trip's receipt, every cost line's row, then the stored file. Answers what
 * went wrong, or null.
 */
async function removeReceipt(supabase: SupabaseClient, path: string): Promise<string | null> {
  const [{ data: trips, error: noTrips }, { data: bills, error: noBills }] = await Promise.all([
    readAllRows<{ id: string }>(() => supabase.from('grocery_sessions').select('id').eq('receipt_path', path)),
    readAllRows<{ id: string }>(() => supabase.from('cost_documents').select('id').eq('storage_path', path)),
  ]);
  const unread = noTrips ?? noBills;
  if (unread) return unread.message;
  for (const { id } of trips ?? []) {
    const { data, error } = await supabase.from('grocery_sessions').update({ receipt_path: null, receipt_name: null }).eq('id', id).select('id');
    if (error) return error.message;
    if (!data?.length) return 'The server did not delete the document';
  }
  for (const { id } of bills ?? []) {
    const failed = await deleteCostReceipt(supabase, id, COST_DOCUMENTS_BUCKET, path);
    if (failed) return failed;
  }
  if (!bills?.length) await removeStoredFile(supabase, COST_DOCUMENTS_BUCKET, path);
  return null;
}

/**
 * Deletes a bill or grocery receipt from Costs or Groceries: its document and
 * that one's reminders, then the rest (removeReceipt). Answers what went
 * wrong, or null.
 */
export async function deleteReceiptFile(supabase: SupabaseClient, path: string): Promise<string | null> {
  const { data, error } = await supabase
    .from('documents')
    .update({ deleted: true })
    .eq('storage_path', path)
    .eq('deleted', false)
    .in('source', RECEIPT_SOURCES)
    .select('id, group_id');
  if (error) return error.message;
  for (const { id, group_id } of (data ?? []) as Pick<Document, 'id' | 'group_id'>[]) {
    const store$ = documents$(group_id) as unknown as Record<string, Observable<Document>>;
    onChangeRemote(() => {
      store$[id].delete();
    });
    await deleteDocumentReminder(supabase, group_id, id);
  }
  return removeReceipt(supabase, path);
}

// ── Legacy file management (FLUX-138) ────────────────────────────────────────
// Legacy files (cost_documents / warranty_files / grocery receipts) surface
// read-only in /documents via the read-merge. These let a user promote one into
// the store (so it becomes editable) or delete it from its owning origin.

/** Coerce a legacy doc_type string into a valid store DocType. */
function coerceDocType(raw: string): DocType {
  if (raw === 'bill') return 'invoice';
  if (raw in DOC_TYPE_META && raw !== 'bill') return raw as DocType;
  return 'other';
}

/**
 * Adopt a legacy file into the store: register a `documents` row pointing at the
 * same storage object (no re-upload) and re-link it to its origin service, so it
 * gains full store controls (rename/category/expiry/tags/links). Idempotent-ish:
 * the read-merge dedups by storage path, so the new store row supersedes the
 * legacy entry.
 */
export async function adoptLegacyDocument(
  supabase: SupabaseClient,
  doc: UnifiedDocument
): Promise<Document> {
  const row = await registerDocument({
    supabase,
    groupId: doc.groupId,
    storagePath: doc.storagePath,
    filename: doc.filename,
    docType: coerceDocType(doc.docType),
    source: doc.source,
  });
  if (doc.impliedEntity) {
    await linkDocument({
      supabase, documentId: row.id, groupId: doc.groupId,
      entityType: doc.impliedEntity.type, entityId: doc.impliedEntity.id,
    });
  }
  return row;
}

/** Delete a legacy file (the store has no row for it) from every place that keeps it. */
export async function deleteLegacyDocument(
  supabase: SupabaseClient,
  doc: UnifiedDocument
): Promise<void> {
  const failed = await deleteReceiptFile(supabase, doc.storagePath);
  if (failed) throw new Error(failed);
}

// ── Browse-view pure helpers (HOUP-83) ──────────────────────────────────────
// Lifted out of apps/web/src/app/documents/page.tsx so the native Documents
// list can reuse the exact same filter/preset/grouping logic rather than
// re-typing it. Pure — no React/DOM dependency.

export const SOURCE_LABEL: Record<DocumentSource, string> = {
  capture: 'Capture', cost: 'Costs', warranty: 'Warranties', grocery: 'Groceries', other: 'Other',
};

export const TYPE_FILTERS: DocType[] = [
  'invoice', 'receipt', 'warranty', 'manual', 'contract', 'photo',
  'id_personal', 'insurance', 'lease_contract', 'tax_financial', 'medical', 'vehicle', 'appliance_manual', 'other',
];

/** "Expiring soon" window for the grouped section (FLUX-118). */
export const SOON_DAYS = 30;

/** Quick-filter presets (FLUX-135): one tap selects a category set. */
export const PRESETS: { label: string; types: DocType[] }[] = [
  { label: 'Warranties', types: ['warranty', 'appliance_manual'] },
  { label: 'Insurance', types: ['insurance'] },
  { label: 'Vehicle', types: ['vehicle'] },
  { label: 'Leases', types: ['lease_contract'] },
  { label: 'IDs', types: ['id_personal'] },
  { label: 'Receipts', types: ['receipt', 'invoice'] },
];

export const sameSet = (a: Set<DocType>, b: DocType[]) =>
  a.size === b.length && b.every((t) => a.has(t));

/** Documents' own section colour (manifest), the tile colour for types with none of their own. */
export const DOCUMENTS_HUE: SectionHue = '#2D5BFF';

/**
 * Each document type's leading-tile colour (Guy's pick, Dec 7: type at a
 * glance). Types not listed, and legacy kinds, wear Documents' own colour.
 */
const DOC_TYPE_HUE: Partial<Record<string, SectionHue>> = {
  receipt: 'mint',
  invoice: 'mint',
  bill: 'mint',
  warranty: 'teal',
  manual: 'sun',
  appliance_manual: 'sun',
  contract: 'lilac',
  lease_contract: 'orchid',
  insurance: 'sky',
  vehicle: 'peach',
  id_personal: 'rose',
  medical: 'cherry',
  photo: 'fern',
  tax_financial: 'lime',
};

/** The leading-tile colour for a document type. */
export function documentTypeHue(docType: string | null | undefined): SectionHue {
  return (docType && DOC_TYPE_HUE[docType]) || DOCUMENTS_HUE;
}

/**
 * The expiry band down a row's left edge under Pop (Guy's pick, Dec 7):
 * red once expired, gold within SOON_DAYS, none otherwise.
 */
export type DocumentExpiryBand = 'expired' | 'soon';
export function documentExpiryBand(days: number | null): DocumentExpiryBand | null {
  if (days == null) return null;
  if (days < 0) return 'expired';
  return days <= SOON_DAYS ? 'soon' : null;
}

/** Band colours, day and night (Vapor). */
export const DOCUMENT_EXPIRY_BAND_COLOR: Record<DocumentExpiryBand, PopPair> = {
  expired: { day: '#FF3D5E', night: '#FF6B8A' },
  soon: { day: '#FFC21F', night: '#FFE14D' },
};

/** Whole days until a doc's expiry (negative = expired), or null when no expiry. */
export function expiryDaysOf(d: Pick<UnifiedDocument, 'expiryDate'>): number | null {
  return d.expiryDate ? daysUntilISO(d.expiryDate.slice(0, 10)) : null;
}

/**
 * Expiry state across a set of documents, for a Documents Hero lede's
 * caption: how many have expired, and how many are still valid but expire
 * within SOON_DAYS.
 */
export function documentExpiryCounts(docs: Pick<UnifiedDocument, 'expiryDate'>[]): { soon: number; expired: number } {
  let soon = 0;
  let expired = 0;
  for (const d of docs) {
    const n = expiryDaysOf(d);
    if (n == null) continue;
    if (n < 0) expired += 1;
    else if (n <= SOON_DAYS) soon += 1;
  }
  return { soon, expired };
}

/** One labelled run of documents on a Documents list, under its folders. */
export interface DocumentListSection<T> {
  key: 'expired' | 'soon' | 'files';
  /** The section's micro label. */
  label: string;
  docs: T[];
}

/**
 * The sections a Documents list shows under its folders, so web and mobile
 * split and label it the same way. With `splitSoon`, anything already
 * expired leads as "Expired", then anything expiring within SOON_DAYS as
 * "Expiring soon"; everything else is "Files". Order inside each section is kept and empty sections are dropped.
 * Callers pass splitSoon only when the list isn't already filtered or sorted
 * by expiry, where a separate soon section would just repeat the list.
 */
export function documentListSections<T extends Pick<UnifiedDocument, 'expiryDate'>>(
  docs: T[],
  splitSoon: boolean,
  filesLabel = 'Files'
): DocumentListSection<T>[] {
  if (!splitSoon) return docs.length > 0 ? [{ key: 'files', label: filesLabel, docs }] : [];
  const expired: T[] = [];
  const soon: T[] = [];
  const rest: T[] = [];
  for (const d of docs) {
    const n = expiryDaysOf(d);
    (n == null || n > SOON_DAYS ? rest : n < 0 ? expired : soon).push(d);
  }
  const sections: DocumentListSection<T>[] = [];
  if (expired.length > 0) sections.push({ key: 'expired', label: 'Expired', docs: expired });
  if (soon.length > 0) sections.push({ key: 'soon', label: 'Expiring soon', docs: soon });
  if (rest.length > 0) sections.push({ key: 'files', label: filesLabel, docs: rest });
  return sections;
}

export function serviceLabel(type: DocumentEntityType, id: string, costNames: Record<string, string>): string {
  switch (type) {
    case 'cost_item': return costNames[id] ?? 'Cost item';
    case 'grocery_session': return 'Groceries';
    case 'setup_item': return 'Setup';
    case 'recipe': return 'Recipe';
    case 'event': return 'Event';
    case 'household_task': return 'To-do';
    case 'insurance_policy': return 'Policy';
    case 'place': return 'Place';
    case 'car': return 'Car';
    case 'health_check': return 'Health';
    default: return type;
  }
}

/**
 * A document row's footer, the same on web and phone: who filed it, and where
 * it came from when that isn't a capture here (the connected app
 * that added it, the Assistant, or the service a legacy file belongs to, as
 * plain text: it has no portal to open, PC1).
 */
export function documentFooter(
  doc: Pick<UnifiedDocument, 'uploadedBy' | 'source' | 'impliedEntity' | 'metadata'>,
  memberName: (userId: string) => string | null,
  costNames: Record<string, string>,
): string {
  const origin = doc.impliedEntity
    ? serviceLabel(doc.impliedEntity.type, doc.impliedEntity.id, costNames)
    : doc.metadata?.added_via === ADDED_VIA_ASSISTANT
      ? (typeof doc.metadata.added_via_app === 'string' && doc.metadata.added_via_app) || 'Assistant'
      : doc.source !== 'capture' && doc.source !== 'other'
        ? SOURCE_LABEL[doc.source]
        : null;
  return [doc.uploadedBy ? memberName(doc.uploadedBy) : null, origin].filter(Boolean).join(' · ');
}

/** Where a document's link chip goes: the linked recipe itself, otherwise the
 *  linked item's section. Both apps' documents screens use it. */
export function documentLinkHref(link: Pick<DocumentLink, 'entity_type' | 'entity_id'>): string {
  switch (link.entity_type) {
    case 'cost_item': return '/costs';
    case 'grocery_session': return '/groceries';
    case 'setup_item': return '/setup';
    case 'event': return '/calendar';
    case 'recipe': return `/recipes/${link.entity_id}`;
    case 'household_task': return '/tasks';
    case 'insurance_policy': return '/insurance';
    case 'place': return `/places?open=${link.entity_id}`;
    case 'car': return `/cars?open=${link.entity_id}`;
    case 'health_check': return `/health?open=${link.entity_id}`;
  }
}

// ── Module gates (module-features.ts) ────────────────────────────────────────
// Both apps' documents screens and capture flows decide what to show from
// these, so web and mobile drop the same links and categories.

/** The cross-module feature each kind of document link needs. */
const DOCUMENT_LINK_FEATURE: Record<DocumentEntityType, ModuleFeatureId> = {
  cost_item: 'documents.costs',
  grocery_session: 'documents.groceries',
  setup_item: 'documents.setup',
  event: 'calendar.event-documents',
  recipe: 'documents.recipes',
  household_task: 'documents.tasks',
  insurance_policy: 'documents.insurance',
  place: 'places.documents',
  car: 'cars.documents',
  health_check: 'health.documents',
};

/** The links to show on a document: a link into a switched-off module is
 *  dropped (the row stays stored). `feature` is useModules().feature. */
export function visibleDocumentLinks<T extends Pick<DocumentLink, 'entity_type'>>(
  links: T[],
  feature: (id: ModuleFeatureId) => boolean
): T[] {
  // A kind this app doesn't know yet (a newer app linked it) is dropped.
  return links.filter((l) => {
    const id = DOCUMENT_LINK_FEATURE[l.entity_type] as ModuleFeatureId | undefined;
    return !!id && feature(id);
  });
}
