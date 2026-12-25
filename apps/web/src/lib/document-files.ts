import { holdDocumentSpace, householdEntitlements, storedDocumentBytes } from "@/lib/limits";
import {
  DOCUMENTS_BUCKET,
  SUPABASE_DOCUMENT_MAX_BYTES,
  SUPABASE_DOCUMENT_MAX_LABEL,
  documentBucket,
  documentFileLimit,
  documentStorageLimit,
  type DocumentSource,
} from "@homeup/core";
import type { createAdminClient } from "@/lib/supabase/admin";
import { isHouseholdFile } from "@/lib/files/moved";
import { removeFiles } from "@/lib/files/previews";
import { defaultStores, type FileStore, type GateStores } from "@/lib/files/store";

// Server-side reads and writes of documents-store files, for the routes and
// Assistant tools that handle a file on the server (the apps upload straight
// from the device through /api/storage). The bytes go through the file
// stores (files/store.ts): hosted files live in R2 (or another S3 store),
// older ones in Supabase Storage (.docs/r2-storage.md); a read tries the S3
// store first, then Supabase.

type Admin = ReturnType<typeof createAdminClient>;

/**
 * Why this household can't store a file of this size, in words for the
 * person, or null when it can: one file's cap and the household's total
 * both come from its plan (packages/core/src/entitlements.ts). The space is
 * held from this moment, so call it once, right before the upload.
 */
export async function documentUploadRefusal(admin: Admin, groupId: string, sizeBytes: number): Promise<string | null> {
  const entitlements = await householdEntitlements(admin, groupId);
  const limit = documentFileLimit(entitlements);
  if (sizeBytes > limit.bytes) return `File is too large (max ${limit.label}).`;
  const total = documentStorageLimit(entitlements);
  if (total && !(await holdDocumentSpace(admin, groupId, sizeBytes, total.bytes))) {
    // Uploads that started in the last minutes hold their space, also one that
    // failed halfway. Say so when that is all that is in the way.
    if (sizeBytes + (await storedDocumentBytes(admin, groupId)) <= total.bytes) {
      return "Other uploads are using the last of your document storage. Try again in 15 minutes.";
    }
    return `Your household's ${total.label} of document storage is full. Delete some documents to make room.`;
  }
  return null;
}

/**
 * A stored document's bytes, or null when the file is missing from every
 * store or it is not this household's. The admin client
 * skips the bucket policies, and a member can edit a row's storage_path, so
 * the path's own household is checked here, as the file gate does.
 */
export async function readDocumentFile(
  admin: Admin,
  groupId: string,
  doc: { storage_path: string; source: DocumentSource | string },
  stores: GateStores = defaultStores(admin),
): Promise<ArrayBuffer | null> {
  if (!(await isHouseholdFile(admin, doc.storage_path, groupId))) return null;
  const key = `${documentBucket(doc.source as DocumentSource)}/${doc.storage_path}`;
  const bytes = await stores.primary.get(key);
  if (bytes || !stores.fallback) return bytes;
  return stores.fallback.get(key);
}

/** Puts a new file in the documents store: the S3 store when set up, else Supabase Storage. */
export async function storeDocumentFile(
  admin: Admin,
  file: { path: string; bytes: Uint8Array; mimeType: string },
  stores: GateStores = defaultStores(admin),
): Promise<FileStore["name"]> {
  if (stores.primary.name === "supabase" && file.bytes.length > SUPABASE_DOCUMENT_MAX_BYTES) {
    throw new Error(`File is too large (max ${SUPABASE_DOCUMENT_MAX_LABEL}).`);
  }
  await stores.primary.put(`${DOCUMENTS_BUCKET}/${file.path}`, file.bytes, file.mimeType);
  return stores.primary.name;
}

/** Removes a file storeDocumentFile put away, when its row could not be saved. */
export async function removeStoredDocumentFile(
  admin: Admin,
  path: string,
  where: FileStore["name"],
  stores: GateStores = defaultStores(admin),
): Promise<void> {
  const store = stores.primary.name === where ? stores.primary : stores.fallback;
  if (store) await removeFiles({ primary: store, fallback: null }, [`${DOCUMENTS_BUCKET}/${path}`]);
}
