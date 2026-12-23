'use client';

// The Tasks page on web and phone: the list, its filters and groups, what was
// just added, the add and edit sheet, and the moving jobs. Each app keeps its
// layout and draws `groups` in order.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { syncState } from '@legendapp/state';
import { appToast } from '../../app-toast';
import { useReconnectSync, useStoreHelpers } from '../../data/create-group-store';
import { getStoreEnvironment } from '../../data/store-environment';
import { checklistItems$, checklists$, householdTasks$ } from '../../data/stores';
import { useLocalPref } from '../../data/use-local-pref';
import { useRows } from '../../data/use-rows';
import { useStoreLoaded } from '../../data/use-store-loaded';
import { useWaitingStickers } from '../../data/use-waiting-on';
import { useFuzzySearch } from '../../hooks/use-fuzzy-search';
import { useSheetValue } from '../../hooks/use-sheet-value';
import { useToday } from '../../hooks/use-today';
import { memberLabel, type MemberProfiles } from '../../household-people';
import { useModules } from '../../modules-store';
import { createPendingActionTracker } from '../../pending-actions';
import { isTaskOwnerEnabled } from '../../task-modules';
import type { HouseholdTask } from '../../types';
import { reportError } from '../../report';
import { usePendingIds } from '../../use-pending-actions';
import { bucketTasksByDueDate, splitUpcomingByWindow, upcomingWindowDays } from './household-tasks';
import { fetchTaskTemplateKeys, findOutOfSyncTasks, generateMovingTasks, isMovingActive, syncMovingTaskDates } from './moving-tasks';
import { filterTasksByWho, type TaskWhoFilter } from './private-todo';
import { setTaskDone } from './set-task-done';
import { checklistItemsByChecklistId, checklistsById, compareTasksByDueDateTimeOrder, groupTasksByPerson, moveInCountdown } from './task-list-view';
import type { TaskGroupBy } from './task-parts';
import { useTaskRowActions } from './use-task-row-actions';

/** How long a to-do someone just added stays at the top before it goes to its own group. */
export const TASK_PIN_MS = 15_000;

const SEARCHED: (keyof HouseholdTask)[] = ['title', 'notes'];
const asKept = (raw: string | null) => raw ?? '';

/** One heading of the list with its to-dos. A group with none is not in the list. */
export interface TaskListGroup {
  /** 'new', 'waiting', 'overdue', 'week', 'upcoming', 'later', 'done', or `person:<user id>`. */
  id: string;
  label: string;
  tasks: HouseholdTask[];
  /** Later only: folded until someone opens it. The heading shows either way. */
  fold?: { open: boolean; toggle: () => void };
}

export interface TasksPageInput {
  group: { id: string; region?: string | null; home_move_in_date?: string | null } | null | undefined;
  currentUserId: string | null;
  groupMembers: readonly { user_id: string }[];
  memberProfiles: MemberProfiles;
  userSettings: { tasks_upcoming_days?: number | null } | null | undefined;
  /** The to-do a link opened the page on. */
  focusId: string | null | undefined;
  /** How long the edit sheet takes to slide away. 0 where sheets close at once. */
  exitMs?: number;
}

export function useTasksPage({ group, currentUserId, groupMembers, memberProfiles, userSettings, focusId, exitMs }: TasksPageInput) {
  const groupId = group?.id;
  const moveInDate = group?.home_move_in_date ?? null;
  const modules = useModules();
  const today = useToday();

  const tasks$ = householdTasks$(groupId);
  useReconnectSync(tasks$);
  const { writeRow, patchRow, softDeleteRow } = useStoreHelpers(tasks$, currentUserId);
  const actions = useTaskRowActions({ patchRow, softDeleteRow, currentUserId });
  const loaded = useStoreLoaded(tasks$);

  // The linked checklist's chip and panel on a row. Not read with Checklists off.
  const checklistsGroupId = modules.feature('tasks.checklists') ? groupId : undefined;
  const lists$ = checklists$(checklistsGroupId);
  const listItems$ = checklistItems$(checklistsGroupId);
  useReconnectSync(lists$);
  useReconnectSync(listItems$);
  const lists = useRows(lists$);
  const listItems = useRows(listItems$);
  const listsById = useMemo(() => checklistsById(lists), [lists]);
  const itemsByListId = useMemo(() => checklistItemsByChecklistId(listItems), [listItems]);

  // Bill and document reminders go with Costs and Documents: one whose module
  // is off leaves the list and its counts (task-modules.ts).
  const rows = useRows(tasks$);
  const tasks = useMemo(
    () => [...rows].sort(compareTasksByDueDateTimeOrder).filter((t) => isTaskOwnerEnabled(t, modules.enabled)),
    [rows, modules.enabled],
  );

  // A ticked to-do stays in its place for a moment, so a slip is easy to take back.
  const ticked = useMemo(() => createPendingActionTracker(), []);
  const lingering = usePendingIds(ticked);
  const toggleDone = useCallback(
    (task: HouseholdTask) => {
      setTaskDone(task, !task.done);
      if (task.done) ticked.cancel(task.id);
      else ticked.schedule(task.id, () => {});
    },
    [ticked],
  );

  // ── Just added ───────────────────────────────────────────────────────────
  // A new to-do waits at the top instead of sinking into a group further down.
  const [pinnedIds, setPinnedIds] = useState<readonly string[]>([]);
  const pinTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  useEffect(() => {
    const timers = pinTimers.current;
    return () => timers.forEach((t) => clearTimeout(t));
  }, []);
  const add = useCallback(
    (task: HouseholdTask) => {
      writeRow(task);
      setPinnedIds((ids) => (ids.includes(task.id) ? ids : [task.id, ...ids]));
      clearTimeout(pinTimers.current.get(task.id));
      pinTimers.current.set(
        task.id,
        setTimeout(() => {
          pinTimers.current.delete(task.id);
          setPinnedIds((ids) => ids.filter((id) => id !== task.id));
        }, TASK_PIN_MS),
      );
    },
    [writeRow],
  );

  // ── Search, filters and groups ───────────────────────────────────────────
  const [search, setSearch] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [who, setWho] = useState<TaskWhoFilter>('all');
  const [groupBy, setGroupBy] = useState<TaskGroupBy>('date');
  // null until someone chooses: a link to a finished or far-off to-do then opens the group it is in.
  const [doneChosen, setDoneChosen] = useState<boolean | null>(null);
  const [laterChosen, setLaterChosen] = useState<boolean | null>(null);

  const mine = useMemo(() => filterTasksByWho(tasks, who, currentUserId), [tasks, who, currentUserId]);
  const visible = useFuzzySearch(mine, search, SEARCHED);

  const justAdded = useMemo(
    () =>
      pinnedIds
        .map((id) => visible.find((t) => t.id === id))
        .filter((t): t is HouseholdTask => !!t && (!t.done || lingering.has(t.id))),
    [pinnedIds, visible, lingering],
  );
  const { buckets, upcoming, later } = useMemo(() => {
    const byDay = bucketTasksByDueDate(visible.filter((t) => !justAdded.includes(t)), lingering, today);
    // Upcoming reaches the person's window; to-dos further out wait under Later. A search looks across everything.
    const split = search.trim() ? { upcoming: byDay.upcoming, later: [] } : splitUpcomingByWindow(byDay.upcoming, upcomingWindowDays(userSettings), today);
    return { buckets: byDay, ...split };
  }, [visible, justAdded, lingering, today, search, userSettings]);

  const focused = focusId ? tasks.find((t) => t.id === focusId) : undefined;
  // A new link starts from its own to-do: a phone tab stays mounted, so an old choice would hide the row. Finished or
  // not is read once, so ticking the linked to-do does not open Completed.
  const [link, setLink] = useState<{ id: string; done: boolean } | null>(null);
  if ((focused?.id ?? null) !== (link?.id ?? null)) {
    setLink(focused ? { id: focused.id, done: !!focused.done } : null);
    if (focused) {
      setDoneChosen(null);
      setLaterChosen(null);
    }
  }
  const showDone = doneChosen ?? !!link?.done;
  const laterOpen = laterChosen ?? (!!focused && later.some((t) => t.id === focused.id));

  const groups = useMemo<TaskListGroup[]>(() => {
    const newest: TaskListGroup = { id: 'new', label: 'Just added', tasks: justAdded };
    const all: TaskListGroup[] =
      groupBy === 'person'
        ? [
            newest,
            // You first, then the other members in board order, then anyone else, Unassigned last; open to-dos lead each group.
            ...groupTasksByPerson(
              visible.filter((t) => !justAdded.includes(t) && (showDone || !t.done || lingering.has(t.id))),
              currentUserId,
              groupMembers.map((m) => m.user_id),
            ).map(({ key, tasks: theirs }) => ({
              id: `person:${key}`,
              label: key === 'unassigned' ? 'Unassigned' : memberLabel(key, memberProfiles),
              tasks: theirs,
            })),
          ]
        : [
            newest,
            { id: 'waiting', label: 'Waiting on others', tasks: buckets.waiting },
            { id: 'overdue', label: 'Overdue', tasks: buckets.overdue },
            { id: 'week', label: 'This week', tasks: buckets.thisWeek },
            { id: 'upcoming', label: 'Upcoming', tasks: upcoming },
            { id: 'later', label: 'Later', tasks: later, fold: { open: laterOpen, toggle: () => setLaterChosen(!laterOpen) } },
            { id: 'done', label: 'Completed', tasks: showDone ? buckets.done : [] },
          ];
    return all.filter((g) => g.tasks.length > 0);
  }, [groupBy, justAdded, visible, showDone, lingering, currentUserId, groupMembers, memberProfiles, buckets, upcoming, later, laterOpen]);

  // ── The add and edit sheet ───────────────────────────────────────────────
  const sheet = useSheetValue<{ task?: HouseholdTask }>({ exitMs });
  const editing = sheet.value?.task;
  const { show, hide, save } = sheet;
  const openNew = useCallback(() => show({}), [show]);

  // What each row takes besides its to-do. The same object until something in it changes, so the rows hold.
  const waitingLabelOf = useWaitingStickers(groupId, currentUserId, 'household_task');
  const row = useMemo(
    () => ({
      ...actions,
      toggleDone,
      edit: (task: HouseholdTask) => show({ task }),
      waitingLabelOf,
      checklistsById: listsById,
      checklistItemsByChecklistId: itemsByListId,
    }),
    [actions, toggleDone, show, waitingLabelOf, listsById, itemsByListId],
  );

  // ── Moving ───────────────────────────────────────────────────────────────
  // The move-in date is the switch for all of it: with none, or once the move is long past, nothing shows.
  const movingActive = isMovingActive(moveInDate);
  const outOfSyncCount = useMemo(() => findOutOfSyncTasks(tasks, moveInDate).length, [tasks, moveInDate]);
  // Closed for good per move-in date: a new date shows it again.
  const [dismissedFor, dismissFor] = useLocalPref('tasks.countdownDismissed', asKept);
  const countdown = useMemo(() => (dismissedFor === moveInDate ? null : moveInCountdown(moveInDate, today)), [dismissedFor, moveInDate, today]);
  const [busy, setBusy] = useState<'jobs' | 'dates' | null>(null);

  const refresh = useCallback(() => void syncState(tasks$).sync(), [tasks$]);
  const run = async (kind: 'jobs' | 'dates', failed: string, work: () => Promise<void>) => {
    if (busy) return;
    setBusy(kind);
    try {
      await work();
      refresh();
    } catch (error) {
      reportError(failed, error);
      appToast.error(failed);
    } finally {
      setBusy(null);
    }
  };
  /** Adds the moving jobs the household does not have yet. */
  const addMovingJobs = () => {
    if (!groupId) return;
    void run('jobs', 'Could not generate moving tasks.', async () => {
      const { supabase } = getStoreEnvironment();
      // The keys come from the server, so a list that is behind never makes a job twice.
      const existingTemplateKeys = await fetchTaskTemplateKeys(supabase, groupId);
      const added = await generateMovingTasks({ groupId, region: group?.region, moveInDate, existingTemplateKeys, supabase });
      if (added === 0) appToast.message('Moving tasks are already up to date.');
      else
        appToast.success(`Added ${added} moving task${added === 1 ? '' : 's'}.`, {
          description: moveInDate ? undefined : 'Set a move-in date in Settings to schedule them.',
        });
    });
  };
  /** Moves the open moving jobs to fit the move-in date as it is now. */
  const updateMovingDates = () => {
    if (!groupId || !moveInDate) return;
    void run('dates', 'Could not update moving task dates.', async () => {
      const count = await syncMovingTaskDates({ tasks, moveInDate, supabase: getStoreEnvironment().supabase });
      appToast.success(`Updated ${count} moving task date${count === 1 ? '' : 's'}.`);
    });
  };

  return {
    loaded,
    tasks,
    /** What the search and the filter leave. */
    visible,
    groups,
    /** Drops in as a new row. */
    isNew: (id: string) => pinnedIds.includes(id),
    openCount: tasks.filter((t) => !t.done).length,
    overdueCount: buckets.overdue.length,
    doneCount: visible.filter((t) => t.done).length,
    filters: {
      search,
      setSearch,
      searchOpen,
      setSearchOpen,
      who,
      setWho,
      groupBy,
      setGroupBy,
      showDone,
      toggleDone: () => setDoneChosen(!showDone),
    },
    row,
    add,
    openNew,
    sheet: {
      key: sheet.key,
      open: sheet.open,
      task: editing,
      onClose: () => hide(),
      onSave: (saved: HouseholdTask) => save(() => (editing ? writeRow(saved) : add(saved))),
      onDelete: (id: string) =>
        save(() => {
          const deleted = tasks.find((t) => t.id === id) ?? editing;
          if (deleted) actions.remove(deleted);
        }),
    },
    moving: {
      active: movingActive,
      countdown,
      dismissCountdown: () => {
        if (moveInDate) dismissFor(moveInDate);
      },
      /** For a device whose choice still sits in an older place. */
      restoreDismissed: dismissFor,
      outOfSyncCount,
      busy,
      addJobs: addMovingJobs,
      updateDates: updateMovingDates,
    },
    refresh,
  };
}
