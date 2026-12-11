import {
  DOCUMENTS_BUCKET,
  SUPABASE_DOCUMENT_MAX_BYTES,
  SUPABASE_DOCUMENT_MAX_LABEL,
  documentBucket,
  documentFileLimit,
  documentStorageLimit,
  type DocumentSource,
  type GroupEntitlements,
} from "@homeup/core";
import type { createAdminClient } from "@/lib/supabase/admin";
import { getR2Config, groupIdFromPath, r2Delete, r2Download, r2Key, r2UploadUrl, R2_BUCKETS } from "@/lib/r2-storage";

// Server-side reads and writes of documents-store files, for the routes and
// Assistant tools that handle a file on the server (the apps upload straight
// from the device through /api/storage). Hosted files live in R2 when it is
// configured, older ones in Supabase Storage (.docs/r2-storage.md); a read
// tries R2 first, then Supabase.

type Admin = ReturnType<typeof createAdminClient>;

/**
 * Why this household can't store a file of this size, in words for the
 * person, or null when it can: one file's cap and the household's total
 * both come from its plan (packages/core/src/entitlements.ts).
 */
export async function documentUploadRefusal(admin: Admin, groupId: string, sizeBytes: number): Promise<string | null> {
  const { data: entitlements } = await admin
    .from("group_entitlements")
    .select("plan, plan_expires_at, billing_exempt")
    .eq("group_id", groupId)
    .maybeSingle();
  const limit = documentFileLimit(entitlements as GroupEntitlements | null);
  if (sizeBytes > limit.bytes) return `File is too large (max ${limit.label}).`;
  const total = documentStorageLimit(entitlements as GroupEntitlements | null);
  if (total) {
    const { data: used, error } = await admin.rpc("group_document_bytes", { target_group_id: groupId });
    if (error) throw new Error(`group_document_bytes: ${error.message}`);
    if (Number(used ?? 0) + sizeBytes > total.bytes) {
      return `Your household's ${total.label} of document storage is full. Delete some documents to make room.`;
    }
  }
  return null;
}

/**
 * A stored document's bytes, or null when the file is missing from both
 * stores or its path is not in this household's folder. The admin client
 * skips the bucket policies, and a member can edit a row's storage_path, so
 * the path's own household is checked here, as /api/storage does.
 */
export async function readDocumentFile(
  admin: Admin,
  groupId: string,
  doc: { storage_path: string; source: DocumentSource | string },
): Promise<ArrayBuffer | null> {
  if (groupIdFromPath(doc.storage_path) !== groupId) return null;
  const bucket = documentBucket(doc.source as DocumentSource);
  const config = getR2Config();
  if (config && R2_BUCKETS.has(bucket)) {
    const bytes = await r2Download(config, r2Key(bucket, doc.storage_path));
    if (bytes) return bytes;
  }
  const { data, error } = await admin.storage.from(bucket).download(doc.storage_path);
  if (error || !data) return null;
  return data.arrayBuffer();
}

/** Puts a new file in the documents store: R2 when configured, else Supabase Storage. */
export async function storeDocumentFile(
  admin: Admin,
  file: { path: string; bytes: Uint8Array; mimeType: string },
): Promise<"r2" | "supabase"> {
  const config = getR2Config();
  if (config) {
    const url = r2UploadUrl(config, r2Key(DOCUMENTS_BUCKET, file.path), file.mimeType, file.bytes.length, 120);
    const res = await fetch(url, {
      method: "PUT",
      headers: { "Content-Type": file.mimeType },
      body: file.bytes as unknown as BodyInit,
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) throw new Error(`R2 PUT failed: ${res.status}`);
    return "r2";
  }
  if (file.bytes.length > SUPABASE_DOCUMENT_MAX_BYTES) throw new Error(`File is too large (max ${SUPABASE_DOCUMENT_MAX_LABEL}).`);
  const { error } = await admin.storage.from(DOCUMENTS_BUCKET).upload(file.path, file.bytes, { contentType: file.mimeType });
  if (error) throw new Error(`Upload failed: ${error.message}`);
  return "supabase";
}

/** Removes a file storeDocumentFile put away, when its row could not be saved. */
export async function removeStoredDocumentFile(admin: Admin, path: string, where: "r2" | "supabase"): Promise<void> {
  const config = getR2Config();
  if (where === "r2" && config) await r2Delete(config, r2Key(DOCUMENTS_BUCKET, path));
  else await admin.storage.from(DOCUMENTS_BUCKET).remove([path]);
}
