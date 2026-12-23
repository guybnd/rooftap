// HOUP-908: the household's own aisles (grocery_aisles), read and changed here
// so web and phone screens never query the table by hand.
import type { SupabaseClient } from '@supabase/supabase-js';
import type { GroceryCustomAisle } from '../../types';
import { answered, keepAnswer, keptAnswer } from '../../data/kept-reads';

/** A change made here goes into the kept aisles too, so the next look does not bring the old ones back. */
function keepAisles(groupId: string, change: (aisles: GroceryCustomAisle[]) => GroceryCustomAisle[]) {
  const kept = keptAnswer<GroceryCustomAisle[]>(`aisles:${groupId}`);
  if (kept) keepAnswer(`aisles:${groupId}`, change(kept));
}

/** The household's custom aisles, in their saved order. */
export async function fetchCustomAisles(supabase: SupabaseClient, groupId: string): Promise<GroceryCustomAisle[]> {
  const result = await supabase
    .from('grocery_aisles')
    .select('*')
    .eq('group_id', groupId)
    .order('sort_order', { ascending: true });
  return answered<GroceryCustomAisle>(result);
}

/** Adds a custom aisle at the end of the list. Throws when the insert fails. */
export async function addCustomAisle(
  supabase: SupabaseClient,
  groupId: string,
  aisle: { name: string; color: string; sortOrder: number },
): Promise<GroceryCustomAisle> {
  const { data, error } = await supabase
    .from('grocery_aisles')
    .insert({ group_id: groupId, name: aisle.name, color: aisle.color, sort_order: aisle.sortOrder })
    .select()
    .single();
  if (error) throw error;
  const added = data as GroceryCustomAisle;
  keepAisles(groupId, (aisles) => [...aisles.filter((a) => a.id !== added.id), added]);
  return added;
}

/** Removes a custom aisle row. Moving its items to Other is the caller's job (through the store). */
export async function deleteCustomAisle(supabase: SupabaseClient, aisle: Pick<GroceryCustomAisle, 'id' | 'group_id'>): Promise<void> {
  const { error } = await supabase.from('grocery_aisles').delete().eq('id', aisle.id);
  if (!error) keepAisles(aisle.group_id, (aisles) => aisles.filter((a) => a.id !== aisle.id));
}
