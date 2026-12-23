'use client';

// What the Item library page (/groceries/shelf-life) reads, the same on phone
// and web: the household's library rows and the names on its grocery list. It
// goes through useServerRead, so the page opens with its last answer, also
// with no connection (HOUP-1117).
import { useCallback, useMemo } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { useServerRead } from '../../data/use-server-read';
import type { ShelfLifeOverride } from './grocery-parts';
import { fetchGroceryListAisles, fetchItemLibrary } from './item-library';

interface ItemLibraryReads {
  overrides: ShelfLifeOverride[];
  listItems: { name: string; aisle: string }[];
}
const NONE: ItemLibraryReads = { overrides: [], listItems: [] };

export interface ItemLibraryPage extends ItemLibraryReads {
  /** Nothing to draw yet (LoadingPage). */
  loading: boolean;
  /** The read failed and nothing is kept here (LoadingPage's `failed`): never draw the built-in list as if nothing was changed. */
  loadFailed: boolean;
  /** Changes the rows here at once. The next read replaces them. */
  setOverrides: (edit: (rows: ShelfLifeOverride[]) => ShelfLifeOverride[]) => void;
  /** Reads again; the last answer stays when that fails. */
  reload: () => Promise<void>;
}

/** `getClient` must be stable (a module function). */
export function useItemLibraryPage(groupId: string | null | undefined, getClient: () => SupabaseClient): ItemLibraryPage {
  const read = useCallback(async (): Promise<ItemLibraryReads> => {
    const supabase = getClient();
    const [overrides, listItems] = await Promise.all([fetchItemLibrary(supabase, groupId as string), fetchGroceryListAisles(supabase, groupId as string)]);
    return { overrides: overrides.map((o) => ({ ...o, hidden: o.hidden ?? null, created_at: o.created_at ?? null })), listItems: listItems.map((i) => ({ name: i.name, aisle: i.aisle ?? 'other' })) };
  }, [groupId, getClient]);
  const { data, loading, update, refresh } = useServerRead('groceries.item-library', groupId, read, { keep: true });
  const setOverrides = useCallback<ItemLibraryPage['setOverrides']>((edit) => update((d) => ({ ...d, overrides: edit(d.overrides) })), [update]);
  const reload = useCallback(
    () =>
      refresh().catch(() => {
        // The last answer stays.
      }),
    [refresh],
  );
  const { overrides, listItems } = data ?? NONE;
  const waiting = !data;
  const loadFailed = !data && !loading;
  return useMemo(() => ({ overrides, listItems, loading: waiting, loadFailed, setOverrides, reload }), [overrides, listItems, waiting, loadFailed, setOverrides, reload]);
}
