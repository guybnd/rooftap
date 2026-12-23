'use client';

// Home Setup list: the screen state both apps' Setup screens share (the
// items store, stores, row portal chips, filters, select and reorder modes,
// the notice and starter-item seeding). Each app passes its own Supabase
// client getter and keeps its own rendering, search and haptics.

import { reportError } from '../../report';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { syncState } from '@legendapp/state';
import type { SetupItem, SetupStore } from '../../types';
import { setupItems$ } from '../../data/stores/setup-items-store';
import { useReconnectSync, useStoreHelpers } from '../../data/create-group-store';
import { useStoreLoaded } from '../../data/use-store-loaded';
import { useReadAgain } from '../../data/use-reachable';
import { useRows } from '../../data/use-rows';
import { deviceKeyValue } from '../../data/store-environment';
import { answered, keptRead } from '../../data/kept-reads';
import { localPrefKey } from '../../local-prefs';
import { listSetupStores } from '../../data/setup-stores';
import { useServerSetting } from '../../data/use-server-setting';
import { seedTemplateItems } from './setup-templates';
import { useEntityCommentCounts } from '../../data/use-entity-comments';
import { COMMENT_KINDS } from '../../comments-sheet';
import {
  liveSetupItems,
  setupDocLinks,
  setupSeedNotice,
  setupStatusFiltersFor,
  setupStatusSegment,
  SETUP_SEED_FAILED_NOTICE,
  type SetupCommentSummary,
  type SetupDocLink,
  type SetupDocLinkRow,
  type SetupStatusSegment,
} from './setup-list-view';

/** The group's setup items (live, in sort order) and the store's write helpers. */
export function useSetupItems(groupId: string | null | undefined, currentUserId: string | null | undefined) {
  const items$ = setupItems$(groupId);
  useReconnectSync(items$);
  const { writeRow, patchRow, softDeleteRow } = useStoreHelpers(items$, currentUserId);
  const loaded = useStoreLoaded(items$);
  // useRows keeps the array until an item changes, so the sorted list (and the object below) keep theirs.
  const rows = useRows(items$);
  const items = useMemo(() => liveSetupItems(rows), [rows]);
  const refresh = useCallback(() => syncState(items$).sync(), [items$]);
  return useMemo(
    () => ({ items$, items, loaded, writeRow, patchRow, softDeleteRow, refresh }),
    [items$, items, loaded, writeRow, patchRow, softDeleteRow, refresh],
  );
}

const NO_STORES: SetupStore[] = [];

/**
 * The household's stores, for the pickers and the Stores panel in Settings:
 * from the server or, out of reach, as this device last saw them.
 */
export function useSetupStores(groupId: string | null | undefined, getClient: () => SupabaseClient) {
  // setup_stores isn't in a Legend store: fetch when the group loads.
  const { value, failed, reload, replace } = useServerSetting<SetupStore[]>(async () => listSetupStores(getClient(), groupId!), {
    enabled: !!groupId,
    key: groupId ?? '',
  });
  const again = useReadAgain(groupId ? `setup-stores:${groupId}` : undefined);
  useEffect(() => {
    if (groupId && again) void reload();
  }, [groupId, again, reload]);

  /** Add a store just made in a picker, without a refetch. */
  const addStore = useCallback((store: SetupStore) => replace((prev) => [...prev, store]), [replace]);

  return {
    stores: value ?? NO_STORES,
    addStore,
    loading: value === null,
    /** Nothing to show: the read failed and this device has no earlier answer. */
    failed: value === null && failed,
    reload,
  };
}

export interface SetupRowPortals {
  /** Comment count and newest comment per item. */
  commentSummaries: Record<string, SetupCommentSummary>;
  /** The newest linked document per item (empty while Documents is off). */
  docLinks: Record<string, SetupDocLink>;
  /** Fetch comment summaries again, e.g. after a comment was added. */
  refreshComments: () => void;
}

/**
 * The row portal chips: comment summaries and linked documents. Each is
 * fetched once the items store has loaded; comments wait for the first
 * items and read again when one changes (useEntityCommentCounts), docs wait
 * for Documents to be on (the owner may switch it on later).
 * `getClient` must be stable.
 */
export function useSetupRowPortals(opts: {
  groupId: string | null | undefined;
  getClient: () => SupabaseClient;
  loaded: boolean;
  items: readonly SetupItem[];
  docsOn: boolean;
}): SetupRowPortals {
  const { groupId, getClient, loaded, items, docsOn } = opts;
  const [docLinks, setDocLinks] = useState<Record<string, SetupDocLink>>({});

  // In id order, so sorting or dragging the list doesn't read them again.
  const itemIds = useMemo(() => (loaded ? items.map((i) => i.id).sort() : []), [loaded, items]);
  const hasItems = itemIds.length > 0;
  // The phone has no client before the store has loaded.
  const client = useMemo(() => (hasItems ? getClient() : null), [hasItems, getClient]);
  const { table, fkColumn } = COMMENT_KINDS.setup;
  const { summaries: commentSummaries, refresh: refreshComments } = useEntityCommentCounts(client, table, fkColumn, itemIds);

  const fetchDocs = useCallback(async () => {
    if (!groupId) {
      setDocLinks({});
      return;
    }
    try {
      const rows = await keptRead(`setup-files:${groupId}`, async () =>
        answered<SetupDocLinkRow>(
          await getClient()
            .from('document_links')
            .select('entity_id, created_at, documents(storage_path, source)')
            .eq('group_id', groupId)
            .eq('entity_type', 'setup_item')
            .order('created_at', { ascending: false })
        )
      );
      setDocLinks(setupDocLinks(rows));
    } catch {
      // Never read here: no file chips.
    }
  }, [groupId, getClient]);

  const filesAgain = useReadAgain(groupId ? `setup-files:${groupId}` : undefined);
  const docsFetchedRef = useRef(-1);
  useEffect(() => {
    if (!loaded || !docsOn || docsFetchedRef.current === filesAgain) return;
    docsFetchedRef.current = filesAgain;
    void fetchDocs();
  }, [loaded, docsOn, fetchDocs, filesAgain]);

  return { commentSummaries, docLinks, refreshComments };
}

const STATUS_FILTER_KEY = localPrefKey('setup.statusFilter');

function readSavedStatusFilters(): string[] {
  try {
    const raw = deviceKeyValue()?.getItem(STATUS_FILTER_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore malformed or unavailable storage
  }
  return [];
}

/**
 * The list filters. The status filter is remembered on the device. Web
 * passes `restoreAfterMount` so the server render and hydration agree.
 */
export function useSetupFilters(opts: { restoreAfterMount?: boolean } = {}) {
  const { restoreAfterMount = false } = opts;
  const [search, setSearch] = useState('');
  const [roomFilter, setRoomFilter] = useState<string | null>(null);
  const [storeFilter, setStoreFilter] = useState<string | null>(null);
  const [statusFilters, setStatusFilters] = useState<string[]>(() => (restoreAfterMount ? [] : readSavedStatusFilters()));
  const [mineOnly, setMineOnly] = useState(false);

  useEffect(() => {
    if (!restoreAfterMount) return;
    const saved = readSavedStatusFilters();
    if (saved.length > 0) setStatusFilters(saved);
    // Restore once, on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const statusSegment = setupStatusSegment(statusFilters);
  const setStatusSegment = useCallback((segment: SetupStatusSegment) => {
    const next = setupStatusFiltersFor(segment);
    setStatusFilters(next);
    try {
      deviceKeyValue()?.setItem(STATUS_FILTER_KEY, JSON.stringify(next));
    } catch {
      // in memory only if storage is unavailable
    }
  }, []);

  const toggleMineOnly = useCallback(() => setMineOnly((v) => !v), []);

  return {
    search,
    setSearch,
    roomFilter,
    setRoomFilter,
    storeFilter,
    setStoreFilter,
    statusFilters,
    statusSegment,
    setStatusSegment,
    mineOnly,
    toggleMineOnly,
  };
}

function toggled<T>(set: Set<T>, value: T): Set<T> {
  const next = new Set(set);
  if (next.has(value)) next.delete(value);
  else next.add(value);
  return next;
}

/** Collapsed rooms, and the Select and Reorder modes (never both at once). */
export function useSetupListModes() {
  const [collapsedRooms, setCollapsedRooms] = useState<Set<string>>(() => new Set());
  const [selectMode, setSelectMode] = useState(false);
  const [reorderMode, setReorderMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());

  const toggleRoomCollapsed = useCallback((room: string) => setCollapsedRooms((prev) => toggled(prev, room)), []);
  const toggleSelect = useCallback((id: string) => setSelectedIds((prev) => toggled(prev, id)), []);
  const clearSelection = useCallback(() => setSelectedIds(new Set()), []);
  const exitSelectMode = useCallback(() => {
    setSelectMode(false);
    setSelectedIds(new Set());
  }, []);
  const toggleSelectMode = useCallback(() => {
    if (selectMode) exitSelectMode();
    else setSelectMode(true);
  }, [selectMode, exitSelectMode]);
  /** Reorder is entered from the select bar, so it leaves Select mode. */
  const startReorder = useCallback(() => {
    exitSelectMode();
    setReorderMode(true);
  }, [exitSelectMode]);
  const exitReorder = useCallback(() => setReorderMode(false), []);
  /** The bar's X: clear the selection, or leave Select mode when nothing is picked. */
  const clearOrExitSelect = useCallback(() => {
    if (selectedIds.size > 0) clearSelection();
    else exitSelectMode();
  }, [selectedIds, clearSelection, exitSelectMode]);

  return {
    collapsedRooms,
    toggleRoomCollapsed,
    selectMode,
    toggleSelectMode,
    exitSelectMode,
    selectedIds,
    toggleSelect,
    clearOrExitSelect,
    reorderMode,
    startReorder,
    exitReorder,
  };
}

/** A short notice that clears itself after five seconds. */
export function useSetupNotice() {
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(t);
  }, [notice]);
  return [notice, setNotice] as const;
}

/** "Add starter items": seeds the template list, pulls it into the store and reports the result. */
export function useSeedSetupTemplates(opts: {
  groupId: string | null | undefined;
  getClient: () => SupabaseClient;
  refresh: () => Promise<unknown> | unknown;
  onNotice: (notice: string) => void;
}) {
  const { groupId, getClient, refresh, onNotice } = opts;
  const [isSeeding, setIsSeeding] = useState(false);

  const seed = useCallback(async () => {
    if (!groupId) return;
    setIsSeeding(true);
    try {
      const count = await seedTemplateItems(groupId, getClient());
      if (count > 0) await refresh();
      onNotice(setupSeedNotice(count));
    } catch (error) {
      reportError('Failed to seed templates:', error);
      onNotice(SETUP_SEED_FAILED_NOTICE);
    } finally {
      setIsSeeding(false);
    }
  }, [groupId, getClient, refresh, onNotice]);

  return useMemo(() => ({ isSeeding, seed }), [isSeeding, seed]);
}
