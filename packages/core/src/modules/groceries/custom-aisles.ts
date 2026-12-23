// HOUP-908: the household's own aisles (grocery_aisles), read and changed here
// so web and phone screens never query the table by hand.
import type { SupabaseClient } from '@supabase/supabase-js';
import type { GroceryCustomAisle } from '../../types';

/** The household's custom aisles, in their saved order. */
export async function fetchCustomAisles(supabase: SupabaseClient, groupId: string): Promise<GroceryCustomAisle[]> {
  const { data, error } = await supabase
    .from('grocery_aisles')
    .select('*')
    .eq('group_id', groupId)
    .order('sort_order', { ascending: true });
  if (error) throw error;
  return (data ?? []) as GroceryCustomAisle[];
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
  return data as GroceryCustomAisle;
}

/** Removes a custom aisle row. Moving its items to Other is the caller's job (through the store). */
export async function deleteCustomAisle(supabase: SupabaseClient, aisleId: string): Promise<void> {
  await supabase.from('grocery_aisles').delete().eq('id', aisleId);
}
