'use client';

// The Checklists section on web and phone: every list with its items, and what
// a list's row does. One list's page is use-checklist-page.ts, and a new one
// use-new-checklist.ts.

import { useCallback, useMemo } from 'react';
import { useReconnectSync, useStoreHelpers } from '../../data/create-group-store';
import { pageReady } from '../../data/page-ready';
import { checklistItems$, checklists$, householdTasks$ } from '../../data/stores';
import { useRows } from '../../data/use-rows';
import { useStoreLoaded } from '../../data/use-store-loaded';
import { dialog } from '../../dialog-store';
import { useModules } from '../../modules-store';
import { compareStrings } from '../../sort';
import type { Checklist, ChecklistTaskItem } from '../../types';
import { deleteChecklist, startChecklistAgain } from './checklist-runs';

const NO_ITEMS: ChecklistTaskItem[] = [];

/** Asks, then deletes a list and the to-do it made. Costs it logged stay as real spend. False when someone keeps it. */
export async function confirmDeleteChecklist(list: Checklist): Promise<boolean> {
  if (!(await dialog.confirm({ title: `Delete "${list.title}"?`, message: 'This removes the whole list.', destructive: true }))) return false;
  deleteChecklist(list);
  return true;
}

export interface ChecklistsPageInput {
  groupId: string | null | undefined;
  currentUserId: string | null;
  /** Goes to a list's page. */
  openList: (id: string) => void;
}

export function useChecklistsPage({ groupId, currentUserId, openList }: ChecklistsPageInput) {
  const id = groupId ?? undefined;
  // "Start again" makes a dated copy's to-do only with Tasks and Checklists on. Off: no to-do is read or written.
  const linkTasks = useModules().feature('tasks.checklists');
  const lists$ = checklists$(id);
  const items$ = checklistItems$(id);
  useReconnectSync(lists$);
  useReconnectSync(items$);
  useReconnectSync(householdTasks$(linkTasks ? id : undefined));
  const { patchRow } = useStoreHelpers(lists$, currentUserId);
  const loaded = useStoreLoaded(lists$, items$);

  const rows = useRows(lists$);
  const items = useRows(items$);
  // The newest list first.
  const lists = useMemo(() => [...rows].sort((a, b) => compareStrings(b.created_at, a.created_at)), [rows]);
  const active = useMemo(() => lists.filter((l) => !l.completed_at), [lists]);
  const completed = useMemo(() => lists.filter((l) => l.completed_at), [lists]);
  const itemsByList = useMemo(() => {
    const map = new Map<string, ChecklistTaskItem[]>();
    for (const item of items) {
      const list = map.get(item.checklist_id);
      if (list) list.push(item);
      else map.set(item.checklist_id, [item]);
    }
    return map;
  }, [items]);

  return {
    ready: pageReady(loaded, lists),
    empty: lists.length === 0,
    active,
    completed,
    hero: { value: active.length, label: 'active', caption: completed.length > 0 ? `${completed.length} done` : undefined },
    itemsOf: useCallback((listId: string) => itemsByList.get(listId) ?? NO_ITEMS, [itemsByList]),
    setDone: (list: Checklist, done: boolean) => patchRow(list.id, { completed_at: done ? new Date().toISOString() : null }),
    remove: (list: Checklist) => void confirmDeleteChecklist(list),
    /** Puts a finished list away and opens a fresh copy of it with nothing ticked. */
    startAgain: useCallback(
      (list: Checklist) => openList(startChecklistAgain(list, { linkTasks, userId: currentUserId }).id),
      [openList, linkTasks, currentUserId],
    ),
  };
}
