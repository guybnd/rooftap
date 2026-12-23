// HOUP-908: the legacy cost_documents rows behind the web cost card's files.
// Opening and uploading a file goes through the file gate; these are the table
// reads and writes, so the screen never queries the table by hand.
import type { SupabaseClient } from '@supabase/supabase-js';
import type { CostDocument } from '../../types';
import { answered, keptRead } from '../../data/kept-reads';
import { deleteReceiptFile } from '../documents/documents';

/** A cost line's files, newest first. */
export async function listCostDocuments(supabase: SupabaseClient, costItemId: string): Promise<CostDocument[]> {
  return keptRead(`cost-documents:${costItemId}`, async () =>
    answered<CostDocument>(await supabase.from('cost_documents').select('*').eq('cost_item_id', costItemId).order('created_at', { ascending: false }))
  );
}

/** Saves the row for a file already stored at `storage_path`. Throws when the insert fails. */
export async function insertCostDocument(
  supabase: SupabaseClient,
  row: Pick<CostDocument, 'cost_item_id' | 'storage_path' | 'filename' | 'doc_type' | 'uploaded_by'>,
): Promise<void> {
  const { error } = await supabase.from('cost_documents').insert(row);
  if (error) throw error;
}

/** Removes a file here and in Documents. Returns false if that failed. */
export async function deleteCostDocument(supabase: SupabaseClient, doc: Pick<CostDocument, 'storage_path'>): Promise<boolean> {
  return (await deleteReceiptFile(supabase, doc.storage_path)) === null;
}
