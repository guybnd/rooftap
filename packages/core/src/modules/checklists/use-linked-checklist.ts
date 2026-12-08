'use client';

// The checklist linked to a to-do, live from the stores, with its items in
// order. The to-do sheet (HOUP-741) reads it itself, so every screen that
// opens the sheet shows the checklist without passing maps down.

import { useMemo } from 'react';
import type { Checklist, ChecklistTaskItem } from '../../types';
import { checklists$, checklistItems$ } from '../../data/stores';
import { useRows } from '../../data/use-rows';

export function useLinkedChecklist(
  groupId: string,
  checklistId: string | null | undefined,
): { checklist: Checklist | undefined; items: ChecklistTaskItem[] } {
  const lists = useRows<Checklist>(checklists$(groupId), (c) => c.id === checklistId);
  const rows = useRows<ChecklistTaskItem>(checklistItems$(groupId), (i) => i.checklist_id === checklistId);
  return useMemo(
    () => ({ checklist: checklistId ? lists[0] : undefined, items: checklistId ? [...rows].sort((a, b) => a.order - b.order) : [] }),
    [checklistId, lists, rows],
  );
}
