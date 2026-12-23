'use client';

import { authGateway, useToday } from "@homeup/core";
// FLUX-60: Count of overdue household tasks for the current group, for the
// section nav badge. The sidebar renders outside DataCacheProvider, so this hook
// fetches independently. It stays fresh via three signals: Supabase realtime
// (when the table is enabled in the publication), window focus, and a
// `household-tasks-changed` event the tasks page dispatches after mutations
// (covers same-tab edits even if realtime isn't enabled for the table).

import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchFirstGroupId, fetchOpenTasksDueBefore, isStoreSynced, isTaskOverdue, isTaskOwnerEnabled, useGroupTableRealtime, useModules } from '@homeup/core';
import { createClient } from '@/lib/supabase/client';
import { todayISO } from '@/app/tasks/moving-tasks';

export const HOUSEHOLD_TASKS_CHANGED_EVENT = 'household-tasks-changed';

export function useOverdueTaskCount(): number {
  const [overdue, setOverdue] = useState<{ template_key: string | null }[]>([]);
  // Modules: a bill or document reminder counts only while its owning module
  // is on (task-modules.ts), so the rows' template keys come back, not a count.
  const { enabled } = useModules();
  // With Tasks, Costs and Documents all off nothing can be overdue: no query, no channel.
  const tasksSynced = isStoreSynced('household_tasks', enabled);

  // The household this browser's person is in (the sidebar sits outside
  // DataCacheProvider, so it looks this up itself).
  const [groupId, setGroupId] = useState<string | null>(null);
  useEffect(() => {
    if (!tasksSynced) return;
    let cancelled = false;
    void (async () => {
      const supabase = createClient();
      const {
        data: { user },
      } = await authGateway.getUser(supabase);
      if (!user || cancelled) return;
      const id = await fetchFirstGroupId(supabase, user.id);
      if (!cancelled) setGroupId(id);
    })();
    return () => {
      cancelled = true;
    };
  }, [tasksSynced]);

  // Bumped when the group or tasksSynced changes, so a count still in
  // flight for the old state never lands.
  const generation = useRef(0);
  useEffect(() => {
    generation.current += 1;
  }, [groupId, tasksSynced]);

  // The day turning recounts too: a to-do due yesterday is overdue from midnight.
  const today = useToday();
  const recount = useCallback(async () => {
    if (!groupId) return;
    const run = generation.current;
    // Tasks with a null due_date are excluded (no date = not overdue).
    const rows = await fetchOpenTasksDueBefore(createClient(), groupId, today);
    if (run === generation.current) setOverdue(rows.filter((t) => isTaskOverdue(t, today)));
  }, [groupId, today]);

  useEffect(() => {
    if (!tasksSynced) {
      setOverdue([]);
      return;
    }
    if (!groupId) return;
    void recount();
    const onSignal = () => void recount();
    window.addEventListener('focus', onSignal);
    window.addEventListener(HOUSEHOLD_TASKS_CHANGED_EVENT, onSignal);
    return () => {
      window.removeEventListener('focus', onSignal);
      window.removeEventListener(HOUSEHOLD_TASKS_CHANGED_EVENT, onSignal);
    };
  }, [tasksSynced, groupId, recount]);

  useGroupTableRealtime({ table: 'household_tasks', groupId, enabled: tasksSynced, onChange: () => void recount() });

  return overdue.filter((t) => isTaskOwnerEnabled(t, enabled)).length;
}
