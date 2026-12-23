'use client';

// An item drawn as its section's own row away from its page (the + sheet's
// search results, the changes under an Assistant reply), for both apps: each
// row's record and what its buttons do. The apps draw the rows.

import { useMemo, useRef } from 'react';
import { applyTaskCompletion } from './modules/household/household-tasks';
import { createTaskSnoozeUndo } from './modules/household/task-list-view';
import { deleteCostReminders } from './modules/costs/cost-reminders';
import { finishesSetupRoom } from './modules/setup/setup-list-view';
import { groceryMatchIndex, recipeHaveStatus } from './modules/recipes/have-status';
import { summarizeWants } from './modules/shopper/shopper';
import type { LiveStores } from './modules/assistant/use-live-changes';
import { checklistItems$, recipeIngredients$ } from './data/stores';
import { useReconnectSync } from './data/create-group-store';
import { envRandomUUID, getStoreEnvironment } from './data/store-environment';
import { useRows } from './data/use-rows';
import { todayISO } from './date-utils';
import { dialog } from './dialog-store';
import { feel } from './feel';
import { useModules } from './modules-store';
import { syncedGroupId } from './store-modules';
import type { Checklist, ChecklistTaskItem, CostItem, HouseholdTask, Recipe, RecipeIngredient, SetupItem } from './types';
import { createUndoPatchPresenter, createUndoToastPresenter, undoToast } from './undo-toast';

/** Rows by id, the first row winning for an id (as `find` does). */
function byId<T extends { id: string }>(rows: readonly T[]): Map<string, T> {
  const map = new Map<string, T>();
  for (const row of rows) if (!map.has(row.id)) map.set(row.id, row);
  return map;
}

/** Rows gathered under the id each one points at. */
function gather<T>(rows: readonly T[], idOf: (row: T) => string): Record<string, T[]> {
  const map: Record<string, T[]> = {};
  for (const row of rows) (map[idOf(row)] ??= []).push(row);
  return map;
}

const NO_ITEMS: ChecklistTaskItem[] = [];
const NO_INGREDIENTS: RecipeIngredient[] = [];

/** `onTasksChanged` runs after a to-do was ticked, deleted or brought back (the web's tab badge listens). */
export function useLiveRows(stores: LiveStores, onTasksChanged?: () => void) {
  const { groupId, tasks, groceries, costItems, setupItems, recipes, checklists, shopperWants } = stores;
  const { writeTask, patchTask, softDeleteTask, patchCost, softDeleteCost, patchSetup, softDeleteSetup } = stores;
  const modules = useModules();

  // Checklist items back both a to-do's "Checklist N/M" chip and a checklist
  // row's meter; recipe ingredients back a recipe row's have and need line.
  const checklistItemsStore$ = checklistItems$(syncedGroupId(checklistItems$, groupId, modules.enabled));
  const ingredientsStore$ = recipeIngredients$(syncedGroupId(recipeIngredients$, groupId, modules.enabled));
  useReconnectSync(checklistItemsStore$);
  useReconnectSync(ingredientsStore$);
  const checklistItems = useRows(checklistItemsStore$);
  const ingredients = useRows(ingredientsStore$);

  // Maps built once per data change, not a scan of the table for each row on each render.
  const tasksById = useMemo(() => byId(tasks), [tasks]);
  const groceriesById = useMemo(() => byId(groceries), [groceries]);
  const costsById = useMemo(() => byId(costItems), [costItems]);
  const setupById = useMemo(() => byId(setupItems), [setupItems]);
  const recipesById = useMemo(() => byId(recipes), [recipes]);
  const wantsById = useMemo(() => byId(shopperWants), [shopperWants]);
  const checklistsById = useMemo<Record<string, Checklist>>(() => Object.fromEntries(byId(checklists)), [checklists]);
  const checklistItemsByChecklistId = useMemo(() => {
    const map = gather(checklistItems, (i) => i.checklist_id);
    for (const list of Object.values(map)) list.sort((a, b) => a.order - b.order);
    return map;
  }, [checklistItems]);
  const ingredientsByRecipe = useMemo(() => gather(ingredients, (i) => i.recipe_id), [ingredients]);

  const latest = useRef({ patchTask, onTasksChanged });
  latest.current = { patchTask, onTasksChanged };
  const snooze = useMemo(() => createTaskSnoozeUndo(createUndoPatchPresenter<HouseholdTask>, patchTask), [patchTask]);
  // Quick deletes share one message with a count, and one Undo.
  const deletedTasks = useMemo(
    () =>
      createUndoToastPresenter<HouseholdTask>({
        message: (count) => (count === 1 ? 'Task deleted' : `${count} tasks deleted`),
        restore: (task) => {
          latest.current.patchTask(task.id, { deleted: false });
          latest.current.onTasksChanged?.();
        },
      }),
    [],
  );

  return {
    task: (id: string) => tasksById.get(id),
    grocery: (id: string) => groceriesById.get(id),
    cost: (id: string) => costsById.get(id),
    setupItem: (id: string) => setupById.get(id),
    recipe: (id: string) => recipesById.get(id),
    /** A wanted thing as its row reads it. */
    want: (id: string) => {
      const want = wantsById.get(id);
      return want && summarizeWants([want], [], todayISO())[0];
    },
    checklistsById,
    checklistItemsByChecklistId,
    checklistItemsOf: (id: string) => checklistItemsByChecklistId[id] ?? NO_ITEMS,
    ingredientsOf: (recipeId: string) => ingredientsByRecipe[recipeId] ?? NO_INGREDIENTS,
    /** What the house has and still needs for a recipe. */
    recipeStatus: (recipe: Recipe) => recipeHaveStatus(ingredientsByRecipe[recipe.id] ?? NO_INGREDIENTS, groceryMatchIndex(groceries)),
    /** Recipes read the grocery list. */
    groceriesLinked: modules.feature('recipes.groceries'),

    /** Ticks a to-do or takes the tick back; a repeating one gets its next occurrence (core's completion rule). */
    toggleTask: (task: HouseholdTask) => {
      const { update, createNextOccurrence } = applyTaskCompletion(task, !task.done, { nextId: envRandomUUID() });
      patchTask(task.id, update);
      if (createNextOccurrence) writeTask(createNextOccurrence);
      onTasksChanged?.();
    },
    snoozeTask: snooze,
    deleteTask: (task: HouseholdTask) => {
      softDeleteTask(task.id);
      onTasksChanged?.();
      deletedTasks.addAndShow(task);
    },
    /** Deletes a cost and its reminders, with Undo for the cost. */
    deleteCost: (item: CostItem) => {
      feel('remove');
      softDeleteCost(item.id);
      undoToast(`Removed "${item.name}"`, () => patchCost(item.id, { deleted: false }), { ms: 5000 });
      void deleteCostReminders(item, getStoreEnvironment().supabase);
    },
    setSetupStatus: (item: SetupItem, status: SetupItem['status']) => {
      if (status === item.status) return;
      patchSetup(item.id, { status });
      if (status === 'installed' && finishesSetupRoom(setupItems, item)) feel('success');
    },
    /** Asks, then deletes a setup item. */
    deleteSetup: async (item: SetupItem) => {
      if (await dialog.confirm({ title: `Delete "${item.name}"?`, destructive: true })) softDeleteSetup(item.id);
    },
  };
}
