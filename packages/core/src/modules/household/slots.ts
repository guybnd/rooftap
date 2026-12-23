'use client';

// Tasks' slots (.docs/modules.md, section 17). Search: every to-do, which
// opens its editor.

import { useMemo } from 'react';
import { householdTasks$ } from '../../data/stores';
import type { GlobalHit } from '../../hooks/use-global-search-index';
import { useSlotRows } from '../../slots/rows';
import type { SearchSource } from '../../slots/types';
import { compareIso } from '../../sort';
import type { HouseholdTask } from '../../types';

/**
 * Open to-dos first, then finished ones, newest first and one per title:
 * search shows only a few rows, and a repeating to-do leaves a finished copy
 * behind every time. Rows that match equally well keep this order.
 */
function searchable(tasks: readonly HouseholdTask[]): HouseholdTask[] {
  const live = tasks.filter((t) => !t.deleted);
  const latest = new Map<string, HouseholdTask>();
  for (const t of live.filter((t) => t.done)) {
    const title = t.title.trim().toLowerCase();
    const seen = latest.get(title);
    if (!seen || compareIso(t.completed_at, seen.completed_at) > 0) latest.set(title, t);
  }
  const finished = [...latest.values()].sort((a, b) => compareIso(b.completed_at, a.completed_at));
  return [...live.filter((t) => !t.done), ...finished];
}

export function tasksSearchHits(tasks: readonly HouseholdTask[]): GlobalHit[] {
  return searchable(tasks)
    .map((t) => ({
      section: 'tasks',
      sectionId: 'household',
      sectionLabel: 'Tasks',
      id: t.id,
      title: t.title,
      subtitle: t.due_date ?? undefined,
      keywords: [t.notes].filter(Boolean).join(' '),
    }));
}

export const tasksSearchSource: SearchSource = {
  moduleId: 'household',
  useHits({ groupId, active }) {
    const tasks = useSlotRows(householdTasks$, groupId, active);
    return useMemo(() => ({ hits: tasksSearchHits(tasks) }), [tasks]);
  },
};
