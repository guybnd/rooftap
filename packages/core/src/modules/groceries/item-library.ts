import type { SupabaseClient } from '@supabase/supabase-js';
import { readAllRows } from '../../data/read-all-rows';
import { answered } from '../../data/kept-reads';
import { lookupDefault, lookupDefaultShelfLife, lookupDefaultPriceCents, canonicalizeItemName } from './shelf-life-defaults';

/** A per-group override row from the grocery_item_library table. */
export interface LibraryOverride {
  item_name: string;
  shelf_life_days: number | null;
  typical_price_cents: number | null;
  aisle: string | null;
  /** FLUX-208: tombstone flag — hides a built-in from the catalog picker. */
  hidden?: boolean | null;
  /** FLUX-208: supports the catalog's "Last added" sort. */
  created_at?: string | null;
}

export interface ItemDefaults {
  days: number | null;
  priceCents: number | null;
  aisle: string | null;
}

/** Fetch all library overrides for a group. Throws when the read fails, so a caller keeps what it has. */
export async function fetchItemLibrary(supabase: SupabaseClient, groupId: string): Promise<LibraryOverride[]> {
  const result = await readAllRows<LibraryOverride>(
    () =>
      supabase
        .from('grocery_item_library')
        .select('item_name, shelf_life_days, typical_price_cents, aisle, hidden, created_at')
        .eq('group_id', groupId),
    { key: 'item_name' },
  );
  return answered<LibraryOverride>(result);
}

/** Build a canonical name → override lookup (singular/plural-insensitive). */
export function buildLibraryMap(overrides: LibraryOverride[]): Map<string, LibraryOverride> {
  return new Map(overrides.map((o) => [canonicalizeItemName(o.item_name), o]));
}

/** Resolve shelf life + typical price for a name: per-group override wins, else code defaults. */
export function resolveItemDefaults(name: string, library?: Map<string, LibraryOverride>): ItemDefaults {
  const l = canonicalizeItemName(name);
  let override: LibraryOverride | undefined;
  if (library) {
    override = library.get(l);
    if (!override && l.length >= 4) {
      for (const [k, v] of library) {
        if (k.length >= 4 && (l.includes(k) || k.includes(l))) { override = v; break; }
      }
    }
  }
  return {
    days: override?.shelf_life_days ?? lookupDefaultShelfLife(name),
    priceCents: override?.typical_price_cents ?? lookupDefaultPriceCents(name),
    aisle: override?.aisle ?? null,
  };
}

// The item library each open household read last, so a grocery item made where
// the library is not at hand (a recipe, the meal plan) still lands in the aisle
// the household taught. Screens hold it; the server passes its own.
const heldLibraries = new Map<string, Map<string, LibraryOverride>>();

/** Remembers the household's item library for groceryAisleFor's callers. */
export function holdItemLibrary(groupId: string, library: LibraryOverride[]): void {
  heldLibraries.set(groupId, buildLibraryMap(library));
}

/** Reads the household's item library and holds it: how every screen reads it. */
export async function readItemLibrary(supabase: SupabaseClient, groupId: string): Promise<LibraryOverride[]> {
  const library = await fetchItemLibrary(supabase, groupId);
  holdItemLibrary(groupId, library);
  return library;
}

/** The library a screen of this household read last, if any did. */
export function heldItemLibrary(groupId: string): Map<string, LibraryOverride> | undefined {
  return heldLibraries.get(groupId);
}

/**
 * The aisle a new grocery item goes in, from its name: the household's own
 * library, else the built-in catalog, else Other. The one guess for quick add,
 * recipes, the meal plan, Home and the Assistant.
 */
export function groceryAisleFor(name: string, library?: Map<string, LibraryOverride>): string {
  return resolveItemDefaults(name, library).aisle || lookupDefault(name)?.aisle || 'other';
}

/** Upserts one library row for the item without touching its other fields (Shelf life edits, learn-on-edit). */
export async function upsertLibrary(
  supabase: SupabaseClient,
  groupId: string,
  name: string,
  patch: Partial<Omit<LibraryOverride, 'item_name'>>,
) {
  await supabase
    .from('grocery_item_library')
    .upsert({ group_id: groupId, item_name: name, ...patch }, { onConflict: 'group_id,item_name' });
}

/** Record/refresh the typical price the household pays for an item (learn-on-edit). */
export async function learnItemPrice(
  supabase: SupabaseClient,
  groupId: string,
  name: string,
  cents: number | null,
): Promise<void> {
  if (!name.trim()) return;
  await upsertLibrary(supabase, groupId, name.trim(), { typical_price_cents: cents });
}

/**
 * Upsert an item's full learnable details (shelf life + typical price + aisle)
 * into the library in one merge — used when archiving an item so its details
 * survive removal from the active list and can be restored on re-add (FLUX-188).
 * Only defined fields are written, so a null aisle won't clobber a learned one.
 */
export async function learnItemLibrary(
  supabase: SupabaseClient,
  groupId: string,
  name: string,
  fields: { shelf_life_days?: number | null; typical_price_cents?: number | null; aisle?: string | null },
): Promise<void> {
  if (!name.trim()) return;
  const patch: Partial<Omit<LibraryOverride, 'item_name'>> = {};
  if (fields.shelf_life_days !== undefined) patch.shelf_life_days = fields.shelf_life_days;
  if (fields.typical_price_cents !== undefined) patch.typical_price_cents = fields.typical_price_cents;
  if (fields.aisle !== undefined && fields.aisle !== null && fields.aisle !== '') patch.aisle = fields.aisle;
  if (Object.keys(patch).length === 0) return;
  await upsertLibrary(supabase, groupId, name.trim(), patch);
}

/** Removes the household's own row for an item, so a built-in falls back to its defaults. */
export async function deleteItemLibraryEntry(supabase: SupabaseClient, groupId: string, name: string): Promise<void> {
  await supabase.from('grocery_item_library').delete().eq('group_id', groupId).eq('item_name', name);
}

/** The names and aisles on the household's grocery list (the Shelf life screen lists them). */
export async function fetchGroceryListAisles(supabase: SupabaseClient, groupId: string): Promise<{ name: string; aisle: string | null }[]> {
  const result = await readAllRows<{ name: string; aisle: string | null }>(() =>
    supabase.from('grocery_items').select('id, name, aisle').eq('group_id', groupId),
  );
  return answered<{ name: string; aisle: string | null }>(result);
}
