// HOUP-908: the legacy cost_documents rows behind the web cost card's files.
// The files themselves go through the file gate; these are the table reads
// and writes, so the screen never queries the table by hand.
import type { SupabaseClient } from '@supabase/supabase-js';
import type { CostDocument } from '../../types';

/** A cost line's files, newest first. */
export async function listCostDocuments(supabase: SupabaseClient, costItemId: string): Promise<CostDocument[]> {
  const { data } = await supabase
    .from('cost_documents')
    .select('*')
    .eq('cost_item_id', costItemId)
    .order('created_at', { ascending: false });
  return (data ?? []) as CostDocument[];
}

/** Saves the row for a file already stored at `storage_path`. Throws when the insert fails. */
export async function insertCostDocument(
  supabase: SupabaseClient,
  row: Pick<CostDocument, 'cost_item_id' | 'storage_path' | 'filename' | 'doc_type' | 'uploaded_by'>,
): Promise<void> {
  const { error } = await supabase.from('cost_documents').insert(row);
  if (error) throw error;
}

/** Removes a file's row (the caller removes the file itself through the file gate). */
export async function deleteCostDocument(supabase: SupabaseClient, id: string): Promise<void> {
  await supabase.from('cost_documents').delete().eq('id', id);
}
