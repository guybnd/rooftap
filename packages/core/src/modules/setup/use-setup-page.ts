'use client';

// The Home Setup page, for both apps: its items through the filters and into
// rooms, the figures above them, select, reorder and bulk changes, and the
// item sheet. The screens draw it (use-setup-list.ts holds the pieces).

import { useCallback, useMemo, useState } from 'react';
import type { SetupItem } from '../../types';
import { getStoreEnvironment } from '../../data/store-environment';
import { dialog } from '../../dialog-store';
import { feel } from '../../feel';
import { useFuzzySearch } from '../../hooks/use-fuzzy-search';
import { useSheetValue } from '../../hooks/use-sheet-value';
import { useModules } from '../../modules-store';
import { summarize } from './setup';
import { filterSetupItems, finishesSetupRoom, groupSetupByRoom, moveInRoom, reindexRoomOrder, setupRoomNames, setupStoreTrip, topSetupRooms } from './setup-list-view';
import {
  useSeedSetupTemplates,
  useSetupFilters,
  useSetupItems,
  useSetupListModes,
  useSetupNotice,
  useSetupRowPortals,
  useSetupStores,
} from './use-setup-list';

const client = () => getStoreEnvironment().supabase;
const SEARCHED = ['name', 'notes', 'where_to_buy', 'room'];

export type SetupPageView = 'setup' | 'care';
export const SETUP_PAGE_VIEWS: { value: SetupPageView; label: string }[] = [
  { value: 'setup', label: 'Setting up' },
  { value: 'care', label: 'Care' },
];

export function useSetupPage({
  groupId,
  currentUserId,
  restoreAfterMount,
}: {
  groupId: string | null | undefined;
  currentUserId: string | null | undefined;
  /** Web: read the kept filter after the first paint, so it hydrates cleanly. */
  restoreAfterMount?: boolean;
}) {
  const { items, loaded, writeRow, patchRow, softDeleteRow, refresh } = useSetupItems(groupId, currentUserId);
  const modules = useModules();
  const docsOn = modules.feature('documents.setup');
  const { stores, addStore } = useSetupStores(groupId, client);
  const { commentSummaries, docLinks, refreshComments } = useSetupRowPortals({ groupId, getClient: client, loaded, items, docsOn });
  const filters = useSetupFilters({ restoreAfterMount });
  const modes = useSetupListModes();
  const { selectedIds, exitSelectMode, reorderMode } = modes;
  const [notice, setNotice] = useSetupNotice();
  const starter = useSeedSetupTemplates({ groupId, getClient: client, refresh, onNotice: setNotice });
  const { value: opened, open: sheetOpen, show, hide } = useSheetValue<{ item?: SetupItem }>();

  const { roomFilter, storeFilter, statusFilters, mineOnly } = filters;
  const filtered = useMemo(
    () => filterSetupItems(items, { roomFilter, storeFilter, statusFilters, mineOnly }, currentUserId),
    [items, roomFilter, storeFilter, statusFilters, mineOnly, currentUserId],
  );
  const searched = useFuzzySearch(filtered, filters.search, SEARCHED);
  // Reorder always works on the whole list: a filtered part would scramble the
  // order of the items it hides.
  const rooms = useMemo(() => groupSetupByRoom(reorderMode ? items : searched), [reorderMode, items, searched]);
  const roomNames = useMemo(() => setupRoomNames(items), [items]);
  const topRooms = useMemo(() => topSetupRooms(items), [items]);
  const overall = useMemo(() => summarize(items), [items]);
  const storeTrip = useMemo(() => setupStoreTrip(filtered, storeFilter, stores), [filtered, storeFilter, stores]);

  const setOrder = useCallback(
    (order: { id: string; sort_order: number }[]) => order.forEach(({ id, sort_order }) => patchRow(id, { sort_order })),
    [patchRow],
  );
  /** Moves an item inside its room. */
  const move = useCallback((room: SetupItem[], from: number, to: number) => setOrder(moveInRoom(room, from, to)), [setOrder]);
  /** Takes a room's new order, every id of it. */
  const reorder = useCallback((ids: string[]) => setOrder(reindexRoomOrder(ids)), [setOrder]);

  /** Installing clicks, the one that finishes a room celebrates, other moves select. */
  const setStatus = useCallback(
    (item: SetupItem, status: SetupItem['status']) => {
      if (status === item.status) return;
      patchRow(item.id, { status });
      feel(status !== 'installed' ? 'select' : finishesSetupRoom(items, item) ? 'celebrate' : 'tick');
    },
    [patchRow, items],
  );
  /** Asks, then deletes one item. */
  const askDelete = useCallback(
    async (item: SetupItem) => {
      if (await dialog.confirm({ title: `Delete "${item.name}"?`, destructive: true })) softDeleteRow(item.id);
    },
    [softDeleteRow],
  );
  const edit = useCallback((item: SetupItem) => show({ item }), [show]);

  /** A row's newest linked document, while Documents is on. */
  const docOf = useCallback((id: string) => (docsOn ? docLinks[id] : undefined), [docsOn, docLinks]);

  const count = selectedIds.size;
  return {
    items,
    loaded,
    refresh,
    writeRow,
    patchRow,
    softDeleteRow,
    stores,
    addStore,
    refreshComments,
    commentSummaries,
    docOf,
    careOn: modules.isEnabled('home-care'),
    filters,
    modes,
    notice,
    starter,
    rooms,
    roomNames,
    topRooms,
    overall,
    doneCount: overall.total - overall.outstanding,
    storeTrip,
    move,
    reorder,
    setStatus,
    askDelete,
    bulk: {
      label: count > 0 ? `${count} selected` : 'Select items',
      update: (patch: Partial<SetupItem>) => {
        if (count === 0) return;
        selectedIds.forEach((id) => patchRow(id, patch));
        feel(patch.status === 'installed' ? 'success' : 'select');
        exitSelectMode();
      },
      remove: async () => {
        if (count === 0) return;
        const sure = await dialog.confirm({
          title: `Delete ${count} item${count === 1 ? '' : 's'}?`,
          message: 'This cannot be undone.',
          destructive: true,
        });
        if (!sure) return;
        selectedIds.forEach((id) => softDeleteRow(id));
        exitSelectMode();
      },
    },
    add: () => show({}),
    edit,
    /** The add and edit sheet. It keeps its item until it has left the screen. */
    sheet: { open: sheetOpen, key: opened?.item?.id ?? 'new', item: opened?.item, close: () => hide() },
  };
}
