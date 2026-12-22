// HOUP-1057 (pick "where", A): the one way a file is added to Documents, for
// every entry point (the Documents page's Add files and drop, the + button's
// Doc shortcut, and the phone's capture and share-in). A file is saved at once,
// with no questions: named and filed by the rules guesser (newFileFields,
// HOUP-1053), shown on the Filed card (HOUP-1055), then read by the server
// and refiled by what it says (readNewFile, HOUP-1054). The person fixes a
// guess on the card afterwards, never before the file is saved.

import type { SupabaseClient } from '@supabase/supabase-js';
import type { ApiClient } from '../../api-client';
import type { Document } from '../../types';
import { reportError } from '../../report';
import type { DocumentSource } from '../../types';
import { unifiedStoreDocuments, uploadDocument, type DocumentUploadInput } from './documents';
import { documents$ } from '../../data/stores';
import { readableRows } from '../../data/use-rows';
import { listDocumentFolders } from './document-folders';
import { newFileFields } from './file-guess';
import { filedWasUndone, markFiledRead, plainFiled, showFiled } from './filed-card';
import { readNewFile } from './read-new-file';

export interface AddNewFilesArgs {
  api: ApiClient;
  supabase: SupabaseClient;
  groupId: string;
  files: DocumentUploadInput[];
  /** The folder the files were dropped into; none files them where the guesser says. */
  folderId?: string | null;
  /** A file added to My files is Just me (HOUP-851). */
  justMe?: boolean;
  source?: DocumentSource;
  /** The household's files, so the guesser learns from earlier fixes. Left out: the synced documents store. */
  history?: Parameters<typeof newFileFields>[1]['docs'];
  /** The household's folders; left out, they are loaded. */
  folders?: ReadonlyArray<{ id: string; name: string }>;
  /** Called as each file is saved or fails, for a progress count. */
  onEach?: (ok: boolean) => void;
}

export interface AddNewFilesResult {
  added: Document[];
  failed: { filename: string; error: string }[];
}

/** Saves each file at once and opens the Filed card for them; never asks anything first. */
export async function addNewFiles({
  api,
  supabase,
  groupId,
  files,
  folderId = null,
  justMe = false,
  source = 'capture',
  history,
  folders,
  onEach,
}: AddNewFilesArgs): Promise<AddNewFilesResult> {
  const known =
    folders ??
    (await listDocumentFolders(supabase, groupId).catch((e: unknown) => {
      reportError('[documents] could not load folders for a new file', e instanceof Error ? e.message : String(e));
      return [];
    }));
  // Every entry point learns from the same files: the store, when the caller has none at hand.
  const past = history ?? unifiedStoreDocuments(readableRows(documents$(groupId).peek()));
  const out: AddNewFilesResult = { added: [], failed: [] };
  for (const input of files) {
    try {
      const guess = newFileFields({ filename: input.filename, mimeType: input.mimeType }, { docs: past, folders: [...known], folderId, justMe });
      const doc = await uploadDocument({ supabase, groupId, input, source, justMe, ...guess });
      out.added.push(doc);
      // The card shows it at once; the read comes after and never holds the upload up.
      showFiled(groupId, [plainFiled(doc, folderId)]);
      void readNewFile({ api, supabase, groupId, doc, uploaded: guess, droppedFolderId: folderId, stillWanted: () => !filedWasUndone(doc.id) }).finally(() =>
        markFiledRead(doc.id)
      );
      onEach?.(true);
    } catch (e) {
      out.failed.push({ filename: input.filename, error: e instanceof Error ? e.message : "Couldn't add that file" });
      onEach?.(false);
    }
  }
  return out;
}
