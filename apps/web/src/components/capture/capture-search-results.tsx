"use client";

// The capture sheet's search results, rendered as each section's REAL line
// item (Guy, Hearth v2 polish): a found to-do is the Tasks page's TaskRow
// (swipe right to finish, left to snooze, tick, hold or right-click for the
// quick menu, inline title/date edit), a grocery the grocery card, a cost the
// cost card, a setup item the setup card, a checklist and a recipe their list
// rows. Each row is wired to the same store writes its own page makes,
// through core useLiveRows. Hits with no row of their own
// (a viewing, an apartment, a document, a viewing-checklist item) stay plain
// rows: the section's leading tile, the title, one meta line and a chevron.
// Hits group under a micro label per section, one bordered list each (H4).
// Native twin: apps/mobile/src/components/capture/capture-search-results.tsx.

import { type ReactNode } from "react";
import { ChevronRight } from "@/components/ui/icons";
import {
  todayISO,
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
  type MemberProfiles,
  type LiveRowRef,
  dialog,
} from "@homeup/core";
import { resolveGlobalHitAction, useGlobalHits, type GlobalHit } from "@homeup/core/src/hooks/use-global-search-index";
import { HOUSEHOLD_TASKS_CHANGED_EVENT } from "@/hooks/use-overdue-task-count";
import { createClient } from "@/lib/supabase/client";
import { sectionIconFor } from "@/lib/section-icons";
import { LeadingTile } from "@/components/ui/leading-tile";
import { ListGroup, ListItem, ListItemContent, ListItemMeta, ListItemTitle, ListItemTitleText, ListItemTrailing } from "@/components/ui/list-item";
import { TaskRow } from "@/app/tasks/task-row";
import { GroceryItemCardStandalone } from "@/app/groceries/grocery-item-card";
import { CostCard } from "@/app/costs/cost-card";
import { SetupItemCard } from "@/app/setup/setup-item-card";
import { ChecklistRow } from "@/app/checklists/checklist-row";
import { RecipeRow } from "@/app/recipes/recipe-row";
import { WantRow } from "@/app/shopper/want-row";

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
  /** Close the sheet ahead of a row's own navigation (checklist and recipe rows). */
  onBeforeNavigate: () => void;
}

export interface CaptureSearchResultsProps extends Omit<LiveRowSources, keyof LiveStores> {
  groupId: string;
  /** The unfiltered cross-section index (core's useGlobalSearchIndex). */
  index: GlobalHit[];
  query: string;
  docsLoading?: boolean;
  /** A plain row's click: the hit's page, or its editor. */
  onHitClick: (hit: GlobalHit) => void;
}

/** A hit with no row of its own: section tile, title, one meta line, chevron. */
function PlainHitRow({ hit, onClick }: { hit: GlobalHit; onClick: () => void }) {
  const sectionId = hit.sectionId;
  const action = resolveGlobalHitAction(hit);
  return (
    <ListItem asChild>
      <button type="button" onClick={onClick} className="cursor-pointer">
        <LeadingTile sectionId={sectionId} Icon={sectionIconFor(sectionId)} size="md" />
        <ListItemContent>
          <ListItemTitle>
            <ListItemTitleText>{hit.title}</ListItemTitleText>
          </ListItemTitle>
          {hit.subtitle ? (
            <ListItemMeta>
              <span className="truncate">{hit.subtitle}</span>
            </ListItemMeta>
          ) : null}
        </ListItemContent>
        {action.kind === "nav" && (
          <ListItemTrailing>
            <ChevronRight className="h-4 w-4 text-muted-foreground" />
          </ListItemTrailing>
        )}
      </button>
    </ListItem>
  );
}

const bumpBadge = () => window.dispatchEvent(new Event(HOUSEHOLD_TASKS_CHANGED_EVENT));

/**
 * Draws an item as its section's REAL row, wired to the same store writes as
 * its own page: the capture sheet's search results and the changes under an
 * Assistant reply both use it. Null for a section with no row of its own.
 */
export function useLiveRowRenderer(sources: LiveRowSources): (hit: LiveRowRef) => ReactNode | null {
  const { currentUserId, groupMembers, memberProfiles, onEditTask, onEditGrocery, onEditCost, onEditSetup, onBeforeNavigate } = sources;
  const { setupStores, addSetupStore, customAisles, libraryPriceFor, writeTask, writeGrocery, softDeleteGrocery, patchCost, patchSetup, softDeleteSetup } = sources;
  const groupId = sources.groupId ?? "";
  const currency = useHouseholdCurrency();
  const rows = useLiveRows(sources, bumpBadge);

  const renderRow = (hit: LiveRowRef): ReactNode | null => {
    switch (hit.section) {
      case "tasks": {
        const task = rows.task(hit.id);
        if (!task) return null;
        return (
          <TaskRow
            task={task}
            groupMembers={groupMembers}
            memberProfiles={memberProfiles}
            currentUserId={currentUserId}
            onToggleComplete={rows.toggleTask}
            onUpdate={(updated) => {
              writeTask(updated);
              bumpBadge();
            }}
            onSnooze={(t, dur: TaskSnooze) => rows.snoozeTask(t, dur, todayISO())}
            onEdit={onEditTask}
            onRequestDelete={rows.deleteTask}
            checklistsById={rows.checklistsById}
            checklistItemsByChecklistId={rows.checklistItemsByChecklistId}
          />
        );
      }
      case "groceries": {
        const grocery = rows.grocery(hit.id);
        if (!grocery) return null;
        return (
          <GroceryItemCardStandalone
            item={grocery}
            groupId={groupId}
            groupMembers={groupMembers}
            memberProfiles={memberProfiles}
            customAisles={customAisles}
            libraryPriceCents={libraryPriceFor?.(grocery.name) ?? null}
            onUpdate={writeGrocery}
            onRequestDelete={async (it) => {
              if (await dialog.confirm({ title: `Remove “${it.name}” from the list?`, confirmLabel: "Remove", destructive: true })) {
                softDeleteGrocery(it.id);
              }
            }}
            onEdit={onEditGrocery}
            onNotNow={hit.onNotNow}
            showNeedAgain={hit.needAgain}
          />
        );
      }
      case "costs": {
        const cost = rows.cost(hit.id);
        if (!cost) return null;
        return (
          <CostCard
            item={cost}
            groupId={groupId}
            groupMembers={groupMembers}
            memberProfiles={memberProfiles}
            onUpdate={(updated) => patchCost(updated.id, updated)}
            onRequestDelete={rows.deleteCost}
            onEdit={onEditCost}
          />
        );
      }
      case "setup": {
        const item = rows.setupItem(hit.id);
        if (!item) return null;
        return (
          <SetupItemCard
            item={item}
            groupId={groupId}
            stores={setupStores}
            onUpdate={(updated) => patchSetup(updated.id, updated)}
            onDelete={softDeleteSetup}
            onEdit={onEditSetup}
            onStoreCreated={addSetupStore}
          />
        );
      }
      case "checklists": {
        const list = rows.checklistsById[hit.id];
        if (!list) return null;
        return <ChecklistRow list={list} items={rows.checklistItemsOf(list.id)} onNavigate={onBeforeNavigate} />;
      }
      case "recipes": {
        const recipe = rows.recipe(hit.id);
        if (!recipe) return null;
        return (
          <RecipeRow
            recipe={recipe}
            status={rows.recipeStatus(recipe)}
            groceriesLinked={rows.groceriesLinked}
            onNavigate={onBeforeNavigate}
          />
        );
      }
      case "shopper": {
        const want = rows.want(hit.id);
        if (!want) return null;
        return <WantRow row={want} currency={currency} onNavigate={onBeforeNavigate} />;
      }
      default:
        return null;
    }
  };

  return renderRow;
}

export function CaptureSearchResults({ index, query, docsLoading, onHitClick, groupId, ...editors }: CaptureSearchResultsProps) {
  const { hits, groups } = useGlobalHits(index, query);
  // Read here, not in the sheet: only the open results follow the stores.
  const stores = useLiveStores({ groupId, currentUserId: editors.currentUserId, getClient: createClient }, ALL_LIVE_NEEDS);
  const renderRow = useLiveRowRenderer({ ...stores, ...editors });

  if (hits.length === 0) {
    return (
      <p className="px-1 text-sm text-muted-foreground">
        {docsLoading ? "Searching…" : `No matches for “${query.trim()}”`}
      </p>
    );
  }

  return (
    // Bounded scroll region (FLUX-176 point 3): the sheet, the field and the
    // keyboard always fit without redundant scrolling.
    <div className="max-h-[34dvh] space-y-3 overflow-y-auto">
      {groups.map((group) => (
        <section key={group.label} aria-label={group.label}>
          <h3 className="mb-1 px-1 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
            {group.label}
          </h3>
          <ListGroup>
            {group.hits.map((hit) => (
              <div key={`${hit.section}-${hit.id}`}>
                {renderRow(hit) ?? <PlainHitRow hit={hit} onClick={() => onHitClick(hit)} />}
              </div>
            ))}
          </ListGroup>
        </section>
      ))}
    </div>
  );
}
