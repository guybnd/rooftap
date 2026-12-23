'use client';

import { useMemo } from 'react';
import { householdTasks$ } from '../data/stores';
import { bucketTasksByDueDate } from '../modules/household/household-tasks';
import { useModules } from '../modules-store';
import { isTaskOwnerEnabled } from '../task-modules';
import { syncedGroupId } from '../store-modules';
import type { HouseholdTask } from '../types';
import { useRows } from '../data/use-rows';
import { todayISO } from '../date-utils';
import { useToday } from './use-today';

// HOUP-142: native counterpart of apps/web/src/hooks/use-overdue-task-count.ts.
// Web recounts via a dedicated Supabase query (it has no local-first store);
// native already syncs household_tasks into the Legend store the Tasks screen
// itself reads (HOUP-73), so this derives the same count straight from that
// store instead of a second, redundant query path — stays correct offline and
// updates the instant householdTasks$ changes, no separate realtime channel.
export function useOverdueTaskCount(groupId: string | undefined | null): number {
  // Modules: a bill or document reminder counts only while its owning module
  // is on (task-modules.ts), and with none of them on the table doesn't sync.
  const { enabled } = useModules();
  const tasks$ = householdTasks$(syncedGroupId(householdTasks$, groupId, enabled));
  const tasks = useRows(tasks$);
  // Counted once per change of the tasks, the modules or the day, not on every render of the tab bar.
  const today = useToday();
  return useMemo(
    () => bucketTasksByDueDate(tasks.filter((t) => isTaskOwnerEnabled(t, enabled)), undefined, today).overdue.length,
    [tasks, enabled, today],
  );
}
