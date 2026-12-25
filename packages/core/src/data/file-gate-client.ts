// The apps' side of the server's file gate (apps/web/src/lib/files/gate.ts,
// .docs/r2-storage.md). Every hosted file (documents, receipts, recipe and
// home search photos) is opened, uploaded and deleted through
// POST /api/storage, and the server checks the row that owns the file.
//
// Each call answers `undefined` when the gate can't be asked: no server is
// registered (tests, widgets), the app is offline, or the server predates
// the gate. Callers then use Supabase Storage directly, whose bucket rules
// still guard it. A server that predates the gate answers these requests in
// its older { provider } shape, which is how it is told apart.

import type { SupabaseClient } from '@supabase/supabase-js';
import { getDocumentStorage, type DocumentStorageEnvironment } from '../modules/documents/document-storage';
import { reportError } from '../report';

/** Where an app registers its server (shared with Documents' storage). */
export { configureDocumentStorage } from '../modules/documents/document-storage';

type Reply = Record<string, unknown>;

/**
 * What a person sees when the file did not get to the store. Platforms fail
 * differently (a browser's TypeError, Expo's coded errors for both offline
 * and an unreadable file), so one plain message fits every case.
 */
export const UPLOAD_FAILED_ERROR = "Couldn't send the file. Check your connection and try again.";

/**
 * PUTs a file to an upload link. Every upload through the gate goes through
 * here, so a request that never gets an answer (offline, or a browser that
 * blocks it, which only says "Failed to fetch") becomes one clear message
 * and one report, never the browser's raw words (HOUP-1051).
 */
async function sendToUploadLink(
  env: DocumentStorageEnvironment,
  url: string,
  headers: Record<string, string>,
  file: { body?: unknown; uri?: string }
): Promise<number> {
  try {
    return await env.putFile(url, headers, file);
  } catch (e) {
    reportError('[files] upload did not reach the file store:', e);
    throw new Error(UPLOAD_FAILED_ERROR);
  }
}

/** Whether an app registered its server, so the gate can be asked at all. */
export function gateAvailable(): boolean {
  return getDocumentStorage() !== null;
}

/** The HTTP status an app's postJson attached to its error (web and native both do). */
function statusOf(e: unknown): number | undefined {
  const status = (e as { status?: unknown } | null)?.status;
  return typeof status === 'number' ? status : undefined;
}

/** The server's reply, `'denied'` for its 404, or undefined when the gate can't be asked. */
async function ask(body: Reply, route = '/api/storage'): Promise<Reply | 'denied' | undefined> {
  const env = getDocumentStorage();
  if (!env) return undefined;
  try {
    const reply = (await env.postJson(route, body)) as Reply | null;
    if (!reply || typeof reply !== 'object' || 'provider' in reply) return undefined;
    return reply;
  } catch (e) {
    // Only the gate's own 404 means "not for you". A server without the route
    // answers a bare 404 too, and then Supabase Storage is asked as before.
    const marked = (e as { reply?: { gate?: unknown } } | null)?.reply?.gate === true;
    return statusOf(e) === 404 && marked ? 'denied' : undefined;
  }
}

/** A short-lived link to a stored file. null when it isn't there or isn't for this person. */
export async function gateFileUrl(bucket: string, path: string): Promise<string | null | undefined> {
  const reply = await ask({ v: 2, op: 'view', bucket, path });
  if (reply === 'denied') return null;
  return typeof reply?.url === 'string' ? reply.url : undefined;
}

/** A short-lived link to a picture of a PDF's first page. null when there is none: no such picture, an older server, or offline. */
export async function gatePreviewUrl(bucket: string, path: string): Promise<string | null> {
  const reply = await ask({ bucket, path }, '/api/storage/preview');
  return reply && reply !== 'denied' && typeof reply.url === 'string' ? reply.url : null;
}

/** Links for many files at once, by path. A path with no link has no entry. */
export async function gateFileUrls(bucket: string, paths: readonly string[]): Promise<Map<string, string> | undefined> {
  const out = new Map<string, string>();
  const unique = [...new Set(paths)];
  for (let i = 0; i < unique.length; i += 200) {
    const reply = await ask({ v: 2, op: 'view', bucket, paths: unique.slice(i, i + 200) });
    if (!reply || reply === 'denied' || typeof reply.urls !== 'object' || !reply.urls) return undefined;
    for (const [p, url] of Object.entries(reply.urls as Record<string, unknown>)) if (typeof url === 'string') out.set(p, url);
  }
  return out;
}

/** Deletes a stored file. false when the gate refused, undefined when it can't be asked. */
export async function gateRemoveFile(bucket: string, path: string): Promise<boolean | undefined> {
  const reply = await ask({ v: 2, op: 'delete', bucket, path });
  if (reply === 'denied') return false;
  return reply?.ok === true ? true : undefined;
}

/**
 * Removes a stored file whose row is already gone. The row always goes first:
 * a file can't be brought back, so a refused delete must find it still there.
 * A failure here is only logged (and answered with false): it leaves an unused
 * file behind, never a row without one. `older` runs on a server from before
 * the gate.
 */
export async function removeStoredFile(supabase: SupabaseClient, bucket: string, path: string, older?: () => Promise<unknown>): Promise<boolean> {
  try {
    const gated = await gateRemoveFile(bucket, path);
    if (gated === false) throw new Error('the server refused');
    if (gated === undefined) {
      const { error } = await supabase.storage.from(bucket).remove([path]);
      if (error) throw error;
      await older?.();
    }
    return true;
  } catch (error) {
    console.warn('[files] a stored file was not removed', error);
    return false;
  }
}

/**
 * Deletes a cost receipt (a cost_documents row, which goes for good) and its
 * file. Answers what went wrong, or null.
 *
 * A Just me receipt goes the other way round, file first: its row is what
 * tells the storage rules that the file is one person's, so without the row
 * the household could open whatever is left of it. The row stays until the
 * file is gone, and deleting it again finishes the job.
 */
export async function deleteCostReceipt(supabase: SupabaseClient, id: string, bucket: string, path: string): Promise<string | null> {
  // Every column, not `private` by name: a server from before Just me files has none.
  const { data: row, error: unread } = await supabase.from('cost_documents').select('*').eq('id', id).maybeSingle();
  if (unread) return unread.message;
  const justMe = (row as { private?: boolean } | null)?.private === true;
  if (justMe && !(await removeStoredFile(supabase, bucket, path))) return 'The file could not be deleted';
  const { data, error } = await supabase.from('cost_documents').delete().eq('id', id).select('id');
  if (error) return error.message;
  if (!data?.length) return 'The server did not delete the document';
  if (!justMe) await removeStoredFile(supabase, bucket, path);
  return null;
}

/** The kinds of file the gate takes uploads for (apps/web/src/lib/files/kinds.ts). */
export type GateFileKind = 'document' | 'cost-document' | 'grocery-receipt' | 'recipe-photo' | 'home-photo';

export interface GateUpload {
  groupId: string;
  /** The item the file is for: the new document's id, the cost line, the grocery trip, the recipe, the home. */
  itemId: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  /** The file in memory (web), or a local file uri (native, streamed from disk). */
  body?: unknown;
  uri?: string;
}

/**
 * Uploads a file through the gate, which names its path in the household's
 * folder. Resolves with that path (to save on the row), an error for the
 * person (over the plan's cap, a type that isn't allowed), or undefined when
 * the gate can't be asked.
 */
export async function gateUpload(kind: GateFileKind, file: GateUpload): Promise<{ path: string } | { error: string } | undefined> {
  const env = getDocumentStorage();
  if (!env) return undefined;
  let reply: Reply | null;
  try {
    reply = (await env.postJson('/api/storage', {
      op: 'upload',
      kind,
      groupId: file.groupId,
      itemId: file.itemId,
      filename: file.filename,
      mimeType: file.mimeType,
      sizeBytes: file.sizeBytes,
    })) as Reply | null;
  } catch (e) {
    // The gate answers a refusal (over the plan's cap, a type it doesn't take)
    // as { error, refused: true } with words for the person. Any other failure,
    // or a server from before the gate, means the gate can't be asked.
    const reply = (e as { reply?: { error?: unknown; refused?: unknown } }).reply;
    if (reply?.refused !== true) return undefined;
    return { error: typeof reply.error === 'string' ? reply.error : 'That file could not be uploaded.' };
  }
  if (!reply || typeof reply.path !== 'string' || typeof reply.url !== 'string') return undefined;
  const status = await sendToUploadLink(env, reply.url, (reply.headers as Record<string, string>) ?? {}, { body: file.body, uri: file.uri });
  if (status < 200 || status >= 300) throw new Error('Upload failed. Please try again.');
  return { path: reply.path };
}

/**
 * PUTs a file to an upload link the server handed out, through the app's
 * uploader. False when no uploader is registered (tests, widgets).
 */
export async function putToUploadLink(
  url: string,
  headers: Record<string, string>,
  file: { body?: unknown; uri?: string }
): Promise<boolean> {
  const env = getDocumentStorage();
  if (!env) return false;
  const status = await sendToUploadLink(env, url, headers, file);
  if (status < 200 || status >= 300) throw new Error(`upload failed (${status})`);
  return true;
}
