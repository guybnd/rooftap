// HOUP-1054: after a file is added to Documents, the server reads it
// (/api/documents/read, the household's Assistant model or the rules with the
// file's text) and this lays the answer on the new row. Both apps call it
// right after uploadDocument. A field the person changed in the meantime
// stays as they left it (readingPatch). A server too old for the route, or
// any failure, leaves the row as it was uploaded: the read is a bonus.

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Observable } from '@legendapp/state';
import type { Document } from '../../types';
import { documents$ } from '../../data/stores';
import { reportError } from '../../report';
import { ApiError, type ApiClient } from '../../api-client';
import { readingPatch, type FileReadResult } from './file-reading';
import type { FileGuess } from './file-guess';

/** Long enough for a model to read a policy's first pages; the server stops at 60 s. */
const READ_TIMEOUT_MS = 60_000;

export interface ReadNewFileArgs {
  api: ApiClient;
  supabase: SupabaseClient;
  groupId: string;
  /** The row uploadDocument returned. */
  doc: Document;
  /** The fields it was uploaded with (core newFileFields). */
  uploaded: Pick<FileGuess, 'title' | 'docType' | 'folderId' | 'expiryDate' | 'tags'>;
  /** The folder the person dropped it into, which the read never moves it out of. */
  droppedFolderId?: string | null;
  /** Asked when the answer comes back: false leaves the row alone (the person pressed Undo). */
  stillWanted?: () => boolean;
}

/** Reads a new file on the server and files it by the answer. The answer, or null when there is none. */
export async function readNewFile({ api, supabase, groupId, doc, uploaded, droppedFolderId, stillWanted }: ReadNewFileArgs): Promise<FileReadResult | null> {
  let read: FileReadResult;
  try {
    read = await api.json<FileReadResult>(
      '/api/documents/read',
      { method: 'POST', body: JSON.stringify({ id: doc.id, folderId: droppedFolderId ?? null }) },
      { timeoutMs: READ_TIMEOUT_MS }
    );
  } catch (e) {
    // 404: a server from before this route, or the file went away. Either way the upload stands.
    if (!(e instanceof ApiError && e.status === 404)) {
      reportError('[documents] could not read a new file', e instanceof Error ? e.message : String(e));
    }
    return null;
  }
  if (stillWanted && !stillWanted()) return read;
  const row$ = (documents$(groupId) as unknown as Record<string, Observable<Document | undefined>>)[doc.id];
  const inStore = row$.peek();
  if (inStore) {
    if (inStore.deleted) return read;
    const patch = readingPatch(uploaded, inStore, read);
    if (Object.keys(patch).length > 0) row$.assign(patch);
    return read;
  }
  // The store has not pulled the new row yet (or dropped it as deleted):
  // check the server's row, never write a deleted one, and write on the server.
  const { data: row, error: readErr } = await supabase
    .from('documents')
    .select('title, doc_type, folder_id, expiry_date, tags, metadata, deleted')
    .eq('id', doc.id)
    .maybeSingle();
  if (readErr || !row || (row as Document).deleted) return read;
  const patch = readingPatch(uploaded, row as Document, read);
  if (Object.keys(patch).length === 0 || (stillWanted && !stillWanted())) return read;
  const { error } = await supabase.from('documents').update(patch).eq('id', doc.id).eq('deleted', false);
  if (error) reportError('[documents] could not file a read file', error.message);
  return read;
}
