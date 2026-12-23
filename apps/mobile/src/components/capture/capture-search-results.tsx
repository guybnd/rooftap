// The capture sheet's search results, rendered as each section's REAL line
// item (Guy, Hearth v2 polish): a found to-do is the Tasks screen's TaskRow
// (swipe right to finish, left to snooze, tick, hold for the quick menu,
// inline title edit), a grocery is the grocery card, a cost the cost row, a
// setup item the setup card, a checklist and a recipe their list rows. Each
// row is wired to the same store writes its own screen makes, through core
// useLiveRows. Hits with no row of their own (a viewing,
// an apartment, a document, a viewing-checklist item) stay plain rows with a
// chevron (GlobalSearchResults' fallback). Web twin:
// apps/web/src/components/capture/capture-search-results.tsx.
import * as React from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  taskFieldPatch,
  useEntityCommentCounts,
  useHouseholdCurrency,
  useLiveRows,
  useLiveStores,
  ALL_LIVE_NEEDS,
  type LiveStores,
  type CostItem,
  type GroceryItem,
  type GroupMember,
  type HouseholdTask,
  type SetupItem,
  type TaskSnooze,
  reassignTaskPatch,
  type MemberProfiles,
  type LiveRowRef,
} from '@homeup/core';
import { useGlobalHits, type GlobalHit } from '@homeup/core/src/hooks/use-global-search-index';
import { GlobalSearchResults } from '@/components/search/global-search-results';
import { TaskRow } from '@/features/tasks/task-row';
import { GroceryItemCard } from '@/features/groceries/grocery-item-card';
import { CostRow } from '@/features/costs/cost-card';
import { SetupItemCard } from '@/features/setup/setup-item-card';
import { ChecklistRow } from '@/features/checklists/checklist-row';
import { RecipeRow } from '@/features/recipes/recipe-row';
import { WantRow } from '@/features/shopper/want-row';
import { getBoundSupabaseClient, getCurrentSupabaseClient } from '@/lib/supabase-client';

/** What a live row needs: the stores (core useLiveStores) and the editors. */
export interface LiveRowSources extends LiveStores {
  currentUserId: string | null;
  groupMembers: GroupMember[];
  memberProfiles: MemberProfiles;
  // Each opens the item's full editor (the + sheet closes first).
  onEditTask: (task: HouseholdTask) => void;
  onEditGrocery: (item: GroceryItem) => void;
  onEditCost: (item: CostItem) => void;
  onEditSetup: (item: SetupItem) => void;
  /** Close the sheet and route (checklist and recipe rows, which open their detail). */
  onNavigate: (href: string) => void;
}

export interface CaptureSearchResultsProps extends Omit<LiveRowSources, keyof LiveStores> {
  groupId: string | null;
  /** The unfiltered cross-section index (core's useGlobalSearchIndex). */
  index: GlobalHit[];
  query: string;
  docsLoading?: boolean;
  /** A plain row's tap: the hit's page, or its editor. */
  onHitPress: (hit: GlobalHit) => void;
}

export function CaptureSearchResults({ index, query, docsLoading, onHitPress, groupId, ...editors }: CaptureSearchResultsProps) {
  const { hits, groups } = useGlobalHits(index, query);
  // Read here, not in the sheet: only the open results follow the stores.
  const stores = useLiveStores({ groupId, currentUserId: editors.currentUserId, getClient: getCurrentSupabaseClient }, ALL_LIVE_NEEDS);
  const renderRow = useLiveRowRenderer({ ...stores, ...editors }, hits);
  return <GlobalSearchResults groups={groups} query={query} docsLoading={docsLoading} renderRow={renderRow} onHitPress={onHitPress} />;
}

/**
 * Draws an item as its section's REAL row, wired to the same store writes as
 * its own screen: the capture sheet's search results and the changes under an
 * Assistant reply both use it. Null for a section with no row of its own.
 * `hits` scopes the batched comment counts.
 */
export function useLiveRowRenderer(sources: LiveRowSources, hits: readonly LiveRowRef[]): (hit: LiveRowRef) => React.ReactNode | null {
  const { groupId, currentUserId, groupMembers, memberProfiles, onEditTask, onEditGrocery, onEditCost, onEditSetup, onNavigate } = sources;
  const { groceries, setupStores, customAisles, libraryPriceFor, patchTask, patchGrocery, patchCost, patchSetup } = sources;
  const currency = useHouseholdCurrency();
  const rows = useLiveRows(sources);

  // The bound (non-throwing) client: this only mounts while searching, long
  // after cold boot binds one, and every query below is skipped on no ids.
  const supabase = getBoundSupabaseClient() as SupabaseClient;

  // One batched comment-count query per row type, scoped to the hits shown
  // (mirrors the Tasks and Setup screens' batched counts).
  const shownTaskIds = hits.filter((h) => h.section === 'tasks').map((h) => h.id);
  const shownSetupIds = hits.filter((h) => h.section === 'setup').map((h) => h.id);
  const taskCommentCounts = useEntityCommentCounts(supabase, 'household_task_comments', 'household_task_id', shownTaskIds);
  const setupCommentCounts = useEntityCommentCounts(supabase, 'setup_item_comments', 'setup_item_id', shownSetupIds);

  const renderRow = (hit: LiveRowRef): React.ReactNode | null => {
    switch (hit.section) {
      case 'tasks': {
        const task = rows.task(hit.id);
        if (!task) return null;
        return (
          <TaskRow
            task={task}
            groupMembers={groupMembers}
            memberProfiles={memberProfiles}
            currentUserId={currentUserId}
            onToggleComplete={rows.toggleTask}
            onEdit={onEditTask}
            onDelete={rows.deleteTask}
            onSnooze={(t, dur: TaskSnooze) => rows.snoozeTask(t, dur)}
            onReassign={(t, userId) => patchTask(t.id, reassignTaskPatch(t, userId, currentUserId))}
            onPriorityChange={(t, priority) => patchTask(t.id, { priority })}
            onRecurrenceChange={(t, repeat) => patchTask(t.id, repeat)}
            onFieldChange={(t, field, value) => {
              const patch = taskFieldPatch(t, field, value);
              if (patch) patchTask(t.id, patch);
            }}
            checklistsById={rows.checklistsById}
            checklistItemsByChecklistId={rows.checklistItemsByChecklistId}
            commentCount={taskCommentCounts.counts[task.id] ?? 0}
            latestComment={taskCommentCounts.latest[task.id]}
            onCommentsChanged={taskCommentCounts.refresh}
          />
        );
      }
      case 'groceries': {
        const grocery = rows.grocery(hit.id);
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
        const cost = rows.cost(hit.id);
        if (!cost || !groupId) return null;
        return (
          <CostRow
            item={cost}
            groupId={groupId}
            currentUserId={currentUserId}
            groupMembers={groupMembers}
            memberProfiles={memberProfiles}
            onEdit={onEditCost}
            onDelete={rows.deleteCost}
            onUpdate={(updated) => patchCost(updated.id, updated)}
            onAssign={(id, userId) => patchCost(id, { assigned_to: userId || null })}
          />
        );
      }
      case 'setup': {
        const item = rows.setupItem(hit.id);
        if (!item) return null;
        return (
          <SetupItemCard
            item={item}
            stores={setupStores}
            onStatusChange={rows.setSetupStatus}
            onPatch={patchSetup}
            onDelete={() => void rows.deleteSetup(item)}
            onEdit={onEditSetup}
            commentCount={setupCommentCounts.counts[item.id] ?? 0}
            latestComment={setupCommentCounts.latest[item.id]}
            onCommentsChanged={setupCommentCounts.refresh}
            supabase={supabase}
          />
        );
      }
      case 'checklists': {
        const list = rows.checklistsById[hit.id];
        if (!list) return null;
        return (
          <ChecklistRow
            list={list}
            items={rows.checklistItemsOf(list.id)}
            onPress={() => onNavigate(`/checklists/${list.id}`)}
          />
        );
      }
      case 'recipes': {
        const recipe = rows.recipe(hit.id);
        if (!recipe) return null;
        return (
          <RecipeRow
            recipe={recipe}
            ingredients={rows.ingredientsOf(recipe.id)}
            groceryItems={groceries}
            groceriesLinked={rows.groceriesLinked}
            memberProfiles={memberProfiles}
            onPress={() => onNavigate(`/recipes/${recipe.id}`)}
          />
        );
      }
      case 'shopper': {
        const want = rows.want(hit.id);
        if (!want) return null;
        return (
          <WantRow
            row={want}
            currency={currency}
            onPress={() => onNavigate(`/shopper/${want.want.id}`)}
          />
        );
      }
      default:
        return null;
    }
  };
  return renderRow;
}
