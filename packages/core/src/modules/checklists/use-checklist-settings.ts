'use client';

// A list's date and its repeat and cost settings, as the web and phone list
// screens change them.

import { useStoreHelpers } from '../../data/create-group-store';
import { checklists$ } from '../../data/stores';
import type { Checklist, ChecklistRenewalMode } from '../../types';
import { setChecklistDate, type ChecklistRunOptions } from './checklist-runs';

export function useChecklistSettings(checklist: Checklist | null, userId: string | null, options: ChecklistRunOptions) {
  const { patchRow } = useStoreHelpers(checklists$(checklist?.group_id), userId);
  const patch = (change: Partial<Checklist>) => {
    if (checklist) patchRow(checklist.id, change);
  };
  return {
    setScheduledDate: (date: string | null) => {
      if (checklist) setChecklistDate(checklist, date, options);
    },
    setCadence: (days: number | null) => patch({ repeat_cadence_days: days }),
    setRenewalMode: (mode: ChecklistRenewalMode) => patch({ repeat_renewal_mode: mode }),
    setLogCosts: (on: boolean) => patch({ log_costs: on }),
  };
}
