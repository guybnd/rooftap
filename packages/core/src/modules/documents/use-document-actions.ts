'use client';

// What a person can do to one file, on the phone and on the web: take an old
// bill or receipt file into the store, remind about it, ask before deleting it.

import { useCallback } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Document } from '../../types';
import { appToast } from '../../app-toast';
import { useStoreHelpers } from '../../data/create-group-store';
import { documents$ } from '../../data/stores';
import { dialog } from '../../dialog-store';
import { reportError } from '../../report';
import { createManualReminder, reminderKey, syncDocumentReminder } from '../../reminders';
import { adoptLegacyDocument, SOURCE_LABEL, type UnifiedDocument } from './documents';

/** The name a file goes by. */
export const documentName = (doc: Pick<UnifiedDocument, 'title' | 'filename'>): string => doc.title || doc.filename;

/**
 * Old files (bill attachments, grocery receipts) have no store row to edit,
 * file or remind on. The first such action takes the file into the store and
 * seeds the store with the new row, so the action lands on it at once. Null
 * when the server refused.
 */
export function useAdoptDocument(groupId: string | null, getClient: () => SupabaseClient) {
  const { seedRow } = useStoreHelpers(documents$(groupId), null);
  return useCallback(
    async (doc: UnifiedDocument, opts: { quiet?: boolean } = {}): Promise<Document | null> => {
      try {
        const row = await adoptLegacyDocument(getClient(), doc);
        seedRow(row);
        return row;
      } catch (e) {
        reportError('Adopting a legacy file failed:', e);
        if (!opts.quiet) appToast.error("Couldn't open that file for editing");
        return null;
      }
    },
    [getClient, seedRow]
  );
}

/** Saves a reminder for a file in the store: before its expiry date, or a plain "Renew" to-do when it has none. Gives its to-do's id. Throws when the server refuses. */
export async function saveDocumentReminder(supabase: SupabaseClient, storeId: string, doc: UnifiedDocument): Promise<string | null> {
  const name = documentName(doc);
  if (doc.expiryDate) return syncDocumentReminder(supabase, { id: storeId, groupId: doc.groupId, name, expiryDate: doc.expiryDate, asked: true });
  return createManualReminder(supabase, { groupId: doc.groupId, templateKey: reminderKey('document', storeId, 'expiry'), title: `Renew ${name}` });
}

/** The same from a file's own menu: it says so when the server refuses. */
export async function remindAboutDocument(supabase: SupabaseClient, storeId: string, doc: UnifiedDocument): Promise<void> {
  try {
    await saveDocumentReminder(supabase, storeId, doc);
  } catch (error) {
    reportError('Adding a document reminder failed:', error);
    appToast.error("Couldn't add the reminder");
  }
}

/** Asks before one file goes. An old file also leaves the bill or receipt it came from. */
export function confirmDeleteDocument(doc: UnifiedDocument): Promise<boolean> {
  return dialog.confirm({
    title: `Delete "${documentName(doc)}"?`,
    message: doc.storeId ? 'This removes it from the store.' : `This removes the file from ${SOURCE_LABEL[doc.source] ?? 'its source'}.`,
    destructive: true,
  });
}
