// The capture sheet's search results, rendered as each section's REAL line
// item (Guy, Hearth v2 polish): a found to-do is the Tasks screen's TaskRow
// (swipe right to finish, left to snooze, tick, hold for the quick menu,
// inline title edit), a grocery is the grocery card, a cost the cost row, a
// setup item the setup card, a checklist and a recipe their list rows. Each
// row is wired to the same store writes its own screen makes, through the
// capture sheet's store helpers. Hits with no row of their own (a viewing,
// an apartment, a document, a viewing-checklist item) stay plain rows with a
// chevron (GlobalSearchResults' fallback). Web twin:
// apps/web/src/components/capture/capture-search-results.tsx.
import * as React from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { haptics, toast } from '@homeup/ui';
import {
  applyTaskCompletion,
  checklistItems$,
  deleteCostReminders,
  recipeIngredients$,
  syncedGroupId,
  taskFieldPatch,
  useEntityCommentCounts,
  useModules,
  useHouseholdCurrency,
  summarizeWants,
  todayISO,
  useReconnectSync,
  type Checklist,
  type ChecklistTaskItem,
  type CostItem,
  type GroceryCustomAisle,
  type GroceryItem,
  type GroupMember,
  type HouseholdTask,
  type Recipe,
  type ShopperWant,
  type RecipeIngredient,
  type SetupItem,
  type SetupStore,
  type TaskSnooze,
  dialog,
  reassignTaskPatch,
} from '@homeup/core';
import { useFuzzySearch } from '@homeup/core/src/hooks/use-fuzzy-search';
import type { GlobalHit } from '@homeup/core/src/hooks/use-global-search-index';
import { GlobalSearchResults, GLOBAL_SEARCH_RESULT_LIMIT } from '@/components/search/global-search-results';
import { TaskRow } from '@/features/tasks/task-row';
import { useTaskSnoozeUndo } from '@/features/tasks/use-task-snooze-undo';
import { GroceryItemCard } from '@/features/groceries/grocery-item-card';
import { CostRow } from '@/features/costs/cost-card';
import { SetupItemCard } from '@/features/setup/setup-item-card';
import { ChecklistRow } from '@/features/checklists/checklist-row';
import { RecipeRow } from '@/features/recipes/recipe-row';
import { WantRow } from '@/features/shopper/want-row';
import { getBoundSupabaseClient } from '@/lib/supabase-client';
import { createUndoToastPresenter } from '@/lib/undo-toast';
import { randomUUID } from '@/lib/uuid';
import { useRows } from '@homeup/core';

const NO_WANTS: ShopperWant[] = [];
const NO_INGREDIENTS: RecipeIngredient[] = [];

/** Rows by id, the first row winning for an id (as `find` does). */
function byId<T extends { id: string }>(rows: readonly T[]): Map<string, T> {
  const map = new Map<string, T>();
  for (const row of rows) if (!map.has(row.id)) map.set(row.id, row);
  return map;
}

type MemberProfiles = Record<string, { email: string; name: string | null; avatar: string | null }>;
type Patch<T> = (id: string, patch: Partial<T>) => void;

/** What a live row needs: the records, the store writes and the editors. */
export interface LiveRowSources {
  groupId: string | null;
  currentUserId: string | null;
  groupMembers: GroupMember[];
  memberProfiles: MemberProfiles;
  // Records the hits point at (looked up by id: a GlobalHit carries no row).
  tasks: HouseholdTask[];
  groceries: GroceryItem[];
  costItems: CostItem[];
  setupItems: SetupItem[];
  recipes: Recipe[];
  /** Shopper items (HOUP-434); empty while the module is off. */
  shopperWants?: ShopperWant[];
  checklists: Checklist[];
  setupStores: SetupStore[];
  customAisles?: GroceryCustomAisle[];
  libraryPriceFor?: (name: string) => number | null;
  // The capture sheet's store writes (the same helpers each screen binds).
  writeTask: (task: HouseholdTask) => void;
  patchTask: Patch<HouseholdTask>;
  softDeleteTask: (id: string) => void;
  patchGrocery: Patch<GroceryItem>;
  patchCost: Patch<CostItem>;
  softDeleteCost: (id: string) => void;
  patchSetup: Patch<SetupItem>;
  softDeleteSetup: (id: string) => void;
  // Editors the capture sheet owns (each closes the sheet and opens a form).
  onEditTask: (task: HouseholdTask) => void;
  onEditGrocery: (item: GroceryItem) => void;
  onEditCost: (item: CostItem) => void;
  onEditSetup: (item: SetupItem) => void;
  /** Close the sheet and route (checklist and recipe rows, which open their detail). */
  onNavigate: (href: string) => void;
}

export interface CaptureSearchResultsProps extends LiveRowSources {
  /** The unfiltered cross-section index (core's useGlobalSearchIndex). */
  index: GlobalHit[];
  query: string;
  docsLoading?: boolean;
  /** A plain row's tap (core's resolveGlobalHitAction decides nav vs sheet). */
  onHitPress: (hit: GlobalHit) => void;
}

/** An item to draw as its section's own row. */
export interface LiveRowRef {
  section: string;
  id: string;
  /** A Have it grocery row offered back (the helper's brief): swiping it right hides it for now. */
  onNotNow?: (item: GroceryItem) => void;
  /** A have or bought grocery row gets a one-tap "Need again". */
  needAgain?: boolean;
}

export function CaptureSearchResults({ index, query, docsLoading, onHitPress, ...sources }: CaptureSearchResultsProps) {
  const hits = useFuzzySearch(index, query, ['title', 'subtitle', 'keywords']).slice(0, GLOBAL_SEARCH_RESULT_LIMIT);
  const renderRow = useLiveRowRenderer(sources, hits);
  return (
    <GlobalSearchResults hits={hits} query={query} docsLoading={docsLoading} renderRow={renderRow} onHitPress={onHitPress} />
  );
}

/**
 * Draws an item as its section's REAL row, wired to the same store writes as
 * its own screen: the capture sheet's search results and the changes under an
 * Assistant reply both use it. Null for a section with no row of its own.
 * `hits` scopes the batched comment counts.
 */
export function useLiveRowRenderer(
  {
    groupId,
    currentUserId,
    groupMembers,
    memberProfiles,
    tasks,
    groceries,
    costItems,
    setupItems,
    recipes,
    shopperWants = NO_WANTS,
    checklists,
    setupStores,
    customAisles,
    libraryPriceFor,
    writeTask,
    patchTask,
    softDeleteTask,
    patchGrocery,
    patchCost,
    softDeleteCost,
    patchSetup,
    softDeleteSetup,
    onEditTask,
    onEditGrocery,
    onEditCost,
    onEditSetup,
    onNavigate,
  }: LiveRowSources,
  hits: readonly LiveRowRef[]
): (hit: LiveRowRef) => React.ReactNode | null {
  const modules = useModules();
  const currency = useHouseholdCurrency();

  // The bound (non-throwing) client: this only mounts while searching, long
  // after cold boot binds one, and every query below is skipped on no ids.
  const supabase = getBoundSupabaseClient() as SupabaseClient;

  // Checklist items back both a task's "Checklist N/M" chip and a checklist
  // hit's meter; recipe ingredients back a recipe hit's have/need line.
  // Store singletons, so this is the Tasks/Checklists/Recipes screens' cache.
  const checklistItemsStore$ = checklistItems$(syncedGroupId(checklistItems$, groupId, modules.enabled));
  const ingredientsStore$ = recipeIngredients$(syncedGroupId(recipeIngredients$, groupId, modules.enabled));
  useReconnectSync(checklistItemsStore$);
  useReconnectSync(ingredientsStore$);
  const checklistTaskItems = useRows(checklistItemsStore$);
  const ingredients = useRows(ingredientsStore$);

  // Each hit looks its record up by id: maps built once per data change, not a
  // scan of the whole table for every hit on every render.
  const tasksById = React.useMemo(() => byId(tasks), [tasks]);
  const groceriesById = React.useMemo(() => byId(groceries), [groceries]);
  const costsById = React.useMemo(() => byId(costItems), [costItems]);
  const setupById = React.useMemo(() => byId(setupItems), [setupItems]);
  const recipesById = React.useMemo(() => byId(recipes), [recipes]);
  const wantsById = React.useMemo(() => byId(shopperWants), [shopperWants]);
  const ingredientsByRecipe = React.useMemo(() => {
    const map = new Map<string, RecipeIngredient[]>();
    for (const ing of ingredients) {
      const list = map.get(ing.recipe_id);
      if (list) list.push(ing);
      else map.set(ing.recipe_id, [ing]);
    }
    return map;
  }, [ingredients]);

  const checklistsById = React.useMemo(() => {
    const map: Record<string, Checklist> = {};
    for (const cl of checklists) map[cl.id] = cl;
    return map;
  }, [checklists]);
  const checklistItemsByChecklistId = React.useMemo(() => {
    const map: Record<string, ChecklistTaskItem[]> = {};
    for (const item of checklistTaskItems) (map[item.checklist_id] ??= []).push(item);
    for (const list of Object.values(map)) list.sort((a, b) => a.order - b.order);
    return map;
  }, [checklistTaskItems]);

  // One batched comment-count query per row type, scoped to the hits shown
  // (mirrors the Tasks and Setup screens' batched counts).
  const shownTaskIds = hits.filter((h) => h.section === 'tasks').map((h) => h.id);
  const shownSetupIds = hits.filter((h) => h.section === 'setup').map((h) => h.id);
  const taskCommentCounts = useEntityCommentCounts(supabase, 'household_task_comments', 'household_task_id', shownTaskIds);
  const setupCommentCounts = useEntityCommentCounts(supabase, 'setup_item_comments', 'setup_item_id', shownSetupIds);

  // ── Tasks: the Tasks screen's handlers (apps/mobile/src/app/(tabs)/tasks) ──
  const snoozeWithUndo = useTaskSnoozeUndo(patchTask);
  const patchTaskRef = React.useRef(patchTask);
  patchTaskRef.current = patchTask;
  const taskDeleteUndo = React.useMemo(
    () =>
      createUndoToastPresenter<HouseholdTask>({
        message: (count) => (count === 1 ? 'Task deleted' : `${count} tasks deleted`),
        restore: (task) => patchTaskRef.current(task.id, { deleted: false }),
      }),
    []
  );
  const toggleTask = (task: HouseholdTask) => {
    const { update, createNextOccurrence } = applyTaskCompletion(task, !task.done, { nextId: randomUUID() });
    patchTask(task.id, update);
    if (createNextOccurrence) writeTask(createNextOccurrence);
  };

  // ── Costs: the Costs screen's delete-with-undo + reminder cleanup ────────
  const deleteCost = (item: CostItem) => {
    haptics.remove();
    softDeleteCost(item.id);
    toast.message(`Removed "${item.name}"`, {
      duration: 5000,
      action: { label: 'Undo', onPress: () => patchCost(item.id, { deleted: false }) },
    });
    if (supabase) void deleteCostReminders(item, supabase);
  };

  // ── Setup: the Setup screen's status change and confirm-gated delete ────
  const setSetupStatus = (item: SetupItem, status: SetupItem['status']) => {
    if (status === item.status) return;
    patchSetup(item.id, { status });
    if (status === 'installed') {
      const room = item.room || 'Other';
      const siblings = setupItems.filter((i) => i.id !== item.id && (i.room || 'Other') === room);
      if (siblings.length > 0 && siblings.every((i) => i.status === 'installed')) haptics.success();
    }
  };
  const deleteSetup = (item: SetupItem) => {
    dialog.alert(`Delete "${item.name}"?`, undefined, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          softDeleteSetup(item.id);
        },
      },
    ]);
  };

  const renderRow = (hit: LiveRowRef): React.ReactNode | null => {
    switch (hit.section) {
      case 'tasks': {
        const task = tasksById.get(hit.id);
        if (!task) return null;
        return (
          <TaskRow
            task={task}
            groupMembers={groupMembers}
            memberProfiles={memberProfiles}
            currentUserId={currentUserId}
            onToggleComplete={toggleTask}
            onEdit={onEditTask}
            onDelete={(t) => {
              softDeleteTask(t.id);
              taskDeleteUndo.addAndShow(t);
            }}
            onSnooze={(t, dur: TaskSnooze) => snoozeWithUndo(t, dur)}
            onReassign={(t, userId) => patchTask(t.id, reassignTaskPatch(t, userId, currentUserId))}
            onPriorityChange={(t, priority) => patchTask(t.id, { priority })}
            onRecurrenceChange={(t, repeat) => patchTask(t.id, repeat)}
            onFieldChange={(t, field, value) => {
              const patch = taskFieldPatch(t, field, value);
              if (patch) patchTask(t.id, patch);
            }}
            checklistsById={checklistsById}
            checklistItemsByChecklistId={checklistItemsByChecklistId}
            commentCount={taskCommentCounts.counts[task.id] ?? 0}
            latestComment={taskCommentCounts.latest[task.id]}
            onCommentsChanged={taskCommentCounts.refresh}
          />
        );
      }
      case 'groceries': {
        const grocery = groceriesById.get(hit.id);
        if (!grocery) return null;
        return (
          <GroceryItemCard
            item={grocery}
            customAisles={customAisles}
            libraryPriceCents={libraryPriceFor?.(grocery.name) ?? null}
            memberProfiles={memberProfiles}
            onPatch={patchGrocery}
            onEdit={onEditGrocery}
            onNotNow={hit.onNotNow}
            showNeedAgain={hit.needAgain}
          />
        );
      }
      case 'costs': {
        const cost = costsById.get(hit.id);
        if (!cost || !groupId) return null;
        return (
          <CostRow
            item={cost}
            groupId={groupId}
            currentUserId={currentUserId}
            groupMembers={groupMembers}
            memberProfiles={memberProfiles}
            onEdit={onEditCost}
            onDelete={deleteCost}
            onUpdate={(updated) => patchCost(updated.id, updated)}
            onAssign={(id, userId) => patchCost(id, { assigned_to: userId || null })}
          />
        );
      }
      case 'setup': {
        const item = setupById.get(hit.id);
        if (!item) return null;
        return (
          <SetupItemCard
            item={item}
            stores={setupStores}
            onStatusChange={setSetupStatus}
            onPatch={patchSetup}
            onDelete={() => deleteSetup(item)}
            onEdit={onEditSetup}
            commentCount={setupCommentCounts.counts[item.id] ?? 0}
            latestComment={setupCommentCounts.latest[item.id]}
            onCommentsChanged={setupCommentCounts.refresh}
            supabase={supabase}
          />
        );
      }
      case 'checklists': {
        const list = checklistsById[hit.id];
        if (!list) return null;
        return (
          <ChecklistRow
            list={list}
            items={checklistItemsByChecklistId[list.id] ?? []}
            onPress={() => onNavigate(`/checklists/${list.id}`)}
          />
        );
      }
      case 'recipes': {
        const recipe = recipesById.get(hit.id);
        if (!recipe) return null;
        return (
          <RecipeRow
            recipe={recipe}
            ingredients={ingredientsByRecipe.get(recipe.id) ?? NO_INGREDIENTS}
            groceryItems={groceries}
            groceriesLinked={modules.feature('recipes.groceries')}
            memberProfiles={memberProfiles}
            onPress={() => onNavigate(`/recipes/${recipe.id}`)}
          />
        );
      }
      case 'shopper': {
        const want = wantsById.get(hit.id);
        if (!want) return null;
        return (
          <WantRow
            row={summarizeWants([want], [], todayISO())[0]}
            currency={currency}
            onPress={() => onNavigate(`/shopper/${want.id}`)}
          />
        );
      }
      default:
        return null;
    }
  };
  return renderRow;
}
