'use client';

// One checklist's page on web and phone: its items and their order, what the
// menu does to all of them, its date and settings, and its next run. The rules
// live in checklists.ts and checklist-runs.ts. Each app keeps its layout.

import { useMemo } from 'react';
import { currencySymbol } from '../../currency';
import { useReconnectSync, useStoreHelpers } from '../../data/create-group-store';
import { pageReady } from '../../data/page-ready';
import { checklistItems$, checklists$, costItems$, householdTasks$ } from '../../data/stores';
import { useRows } from '../../data/use-rows';
import { useStoreAnswered } from '../../data/use-store-loaded';
import { feel } from '../../feel';
import { useToday } from '../../hooks/use-today';
import { useModules } from '../../modules-store';
import type { ChecklistTaskItem } from '../../types';
import { createUndoToastPresenter, deletedLabel } from '../../undo-toast';
import { scheduledDateMeta, SCHEDULED_TONE_CLASS } from './checklist-parts';
import { renameChecklist, renewChecklist, startChecklistAgain } from './checklist-runs';
import { partitionDone, sortItems } from './checklist-view';
import { centsToDollars, completion, isRepeatingDue, spendTotals, typeMeta } from './checklists';
import { useChecklistItemActions } from './use-checklist-item-actions';
import { useChecklistSettings } from './use-checklist-settings';
import { useChecklistViewPrefs } from './use-checklist-view-prefs';
import { confirmDeleteChecklist } from './use-checklists-page';

export interface ChecklistPageInput {
  /** The list's id, from the route. */
  checklistId: string;
  groupId: string | null | undefined;
  currentUserId: string | null;
  /** The account's defaults for every list. */
  userSettings:
    | { checklists_default_sort?: string | null; checklists_completed_to_bottom?: boolean | null; checklists_collapse_completed?: boolean | null }
    | null
    | undefined;
  /** Goes to another list's page. `replace`: this one is over, so Back skips it. */
  openList: (id: string, how: { replace: boolean }) => void;
  /** Leaves the page, once the list is deleted. */
  leave: () => void;
}

export function useChecklistPage({ checklistId, groupId, currentUserId, userSettings, openList, leave }: ChecklistPageInput) {
  const id = groupId ?? undefined;
  const today = useToday();
  const modules = useModules();
  // Making the date's to-do needs Tasks and Checklists. Off: the list keeps
  // its own date and no new to-do is written, but one that exists still
  // follows the list, so it is right when Tasks comes back.
  const linkTasks = modules.feature('tasks.checklists');
  // Logging what was bought needs Costs and Checklists.
  const canLogCosts = modules.feature('costs.from-checklists');
  const lists$ = checklists$(id);
  const items$ = checklistItems$(id);
  useReconnectSync(lists$);
  useReconnectSync(items$);
  useReconnectSync(householdTasks$(id));
  useReconnectSync(costItems$(canLogCosts ? id : undefined));
  const { patchRow: patchItem, softDeleteRow: softDeleteItem } = useStoreHelpers(items$, currentUserId);
  const answered = useStoreAnswered(lists$);

  const checklist = useRows(lists$, (l) => l.id === checklistId)[0] ?? null;
  const itemRows = useRows(items$, (i) => i.checklist_id === checklistId);
  // The list's own order. Sorting and sinking finished items are views of it
  // (below) and never change it: whatever moves an item reads this one.
  const orderedItems = useMemo(() => [...itemRows].sort((a, b) => a.order - b.order), [itemRows]);

  const viewPrefs = useChecklistViewPrefs(checklistId, checklist?.type ?? 'plain', {
    sortMode: userSettings?.checklists_default_sort ?? null,
    completedToBottom: userSettings?.checklists_completed_to_bottom ?? true,
    collapsed: userSettings?.checklists_collapse_completed ?? false,
  });
  const { open, done } = useMemo(() => partitionDone(sortItems(orderedItems, viewPrefs.sortMode)), [orderedItems, viewPrefs.sortMode]);
  const progress = useMemo(() => completion(orderedItems), [orderedItems]);
  const spend = useMemo(() => spendTotals(orderedItems), [orderedItems]);

  const actions = useChecklistItemActions(checklist, orderedItems, currentUserId);
  const { restoreItems } = actions;
  // One Undo brings a whole batch back with one completion sync. restoreItems reads the list as it is by then.
  const deletes = useMemo(
    () =>
      createUndoToastPresenter<ChecklistTaskItem>({
        message: deletedLabel,
        restore: (item) => restoreItems([item]),
        restoreAll: restoreItems,
      }),
    [restoreItems],
  );
  // A row's delete and Clear completed go the same way, so an emptied list treats its to-do the same.
  const removeItems = (gone: ChecklistTaskItem[]) => {
    if (gone.length === 0) return;
    const ids = new Set(gone.map((i) => i.id));
    gone.forEach((item) => softDeleteItem(item.id));
    actions.syncAfterClear(orderedItems.filter((i) => !ids.has(i.id)));
    feel('remove');
    deletes.addAllAndShow(gone);
  };
  /** Puts the items in this order. Writes only the rows whose place changed. */
  const reorder = (ids: readonly string[]) => {
    const byId = new Map(orderedItems.map((i) => [i.id, i]));
    ids.forEach((itemId, order) => {
      const item = byId.get(itemId);
      if (item && item.order !== order) patchItem(itemId, { order });
    });
  };

  const run = { linkTasks, userId: currentUserId };
  const settings = useChecklistSettings(checklist, currentUserId, run);
  const mode = checklist?.repeat_renewal_mode ?? 'clone';
  const date = checklist?.scheduled_date ? scheduledDateMeta(checklist.scheduled_date, { long: true, today }) : null;

  return {
    /** The list, or null when it is gone. `ready` says whether that is certain. */
    checklist,
    ready: pageReady(answered, checklist),
    orderedItems,
    viewPrefs,
    progress,
    /** The card's first word: the list's type, or that it is finished. */
    state: checklist?.completed_at ? { label: 'Completed', done: true } : { label: typeMeta(checklist?.type ?? 'plain').label, done: false },
    /** A shopping list's money so far and in all, or null with no prices. */
    spend:
      checklist?.type === 'shopping' && spend.totalCents > 0
        ? { spent: `${currencySymbol()}${centsToDollars(spend.spentCents)}`, total: `${currencySymbol()}${centsToDollars(spend.totalCents)}` }
        : null,

    items: {
      toggle: (item: ChecklistTaskItem) => {
        const finishes = !item.is_done && orderedItems.every((i) => i.id === item.id || i.is_done);
        actions.toggleItem(item);
        feel(finishes ? 'celebrate' : item.is_done ? 'select' : 'tick');
      },
      add: actions.addItems,
      rename: actions.renameItem,
      reprice: actions.repriceItem,
      remove: (item: ChecklistTaskItem) => removeItems([item]),
      reorder,
      /** Moves one item to a place in the list. */
      moveTo: (item: ChecklistTaskItem, place: number) => {
        if (place < 0 || place >= orderedItems.length) return;
        const ids = orderedItems.map((i) => i.id).filter((itemId) => itemId !== item.id);
        ids.splice(place, 0, item.id);
        reorder(ids);
      },
    },
    openCount: open.length,
    doneCount: done.length,
    checkAll: () => {
      if (open.length === 0) return;
      actions.setItemsDone(open, true);
      feel('celebrate');
    },
    uncheckAll: () => {
      if (done.length === 0) return;
      actions.setItemsDone(done, false);
      feel('select');
    },
    clearCompleted: () => removeItems(done),

    /** An empty title changes nothing. */
    rename: (title: string) => {
      if (checklist && renameChecklist(checklist, title)) feel('tick');
    },
    /** Asks, then deletes the list and leaves the page. */
    remove: async () => {
      if (checklist && (await confirmDeleteChecklist(checklist))) leave();
    },

    date: {
      label: linkTasks ? 'Date on dashboard' : 'Date',
      value: checklist?.scheduled_date ?? '',
      text: date?.label ?? 'Add date',
      className: !date ? 'text-muted-foreground' : date.tone === 'muted' ? SCHEDULED_TONE_CLASS.muted : `${SCHEDULED_TONE_CLASS[date.tone]} font-medium`,
      set: (next: string | null) => settings.setScheduledDate(next || null),
    },
    /** Whether the list can log what was bought in Costs. */
    logsCosts: checklist?.type === 'shopping' && canLogCosts,
    setLogCosts: settings.setLogCosts,
    repeat: {
      mode,
      setMode: settings.setRenewalMode,
      days: checklist?.repeat_cadence_days ?? 7,
      /** As typed: anything but a number clears it. */
      setDays: (typed: string) => settings.setCadence(parseInt(typed, 10) || null),
      hint: mode === 'clone' ? 'On the date, this run archives and a fresh copy starts.' : 'On the date, every item unchecks.',
    },
    /**
     * Set once a repeating list's date is here. The next cycle starts only
     * from its button, never on opening the page, so someone who only looks
     * cannot put the list away. Two people who renew the same cycle get one copy.
     */
    renewal:
      checklist && !checklist.completed_at && isRepeatingDue(checklist, today)
        ? {
            text: mode === 'clone' ? 'A fresh copy replaces this run' : 'Every item unchecks',
            button: mode === 'clone' ? 'Start next cycle' : 'Reset for next cycle',
            run: () => {
              const next = renewChecklist(checklist, run);
              if (next && next.id !== checklist.id) openList(next.id, { replace: true });
            },
          }
        : null,
    canStartAgain: progress.complete || !!checklist?.completed_at,
    startAgain: () => {
      if (checklist) openList(startChecklistAgain(checklist, run).id, { replace: false });
    },
  };
}
