'use client';

// What a reply changed or offers, for both apps' chat (chat-changes.tsx): the
// stores its live rows read, Undo for what it just added, the fold past a few
// rows, and the groceries it suggests. The apps draw the cards and the rows.

import { createContext, createElement, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useStableState } from '../../hooks/use-stable-state';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { SetupStore } from '../../types';
import {
  checklists$,
  costItems$,
  groceryItems$,
  householdTasks$,
  recipes$,
  setupItems$,
  shopperWants$,
} from '../../data/stores';
import { useReconnectSync, useStoreHelpers } from '../../data/create-group-store';
import { useRows } from '../../data/use-rows';
import { listSetupStores } from '../../data/setup-stores';
import { useModules } from '../../modules-store';
import { syncedGroupId } from '../../store-modules';
import { appToast } from '../../app-toast';
import { addSuggestedGrocery, suggestionNeeded } from '../groceries/helper-brief';
import { useGroceryAux } from '../groceries/use-grocery-aux';
import type { LiveRowRef } from '../../capture-parts';
import { changeCaption, type AssistantChange, type AssistantMessage, type AssistantShown } from './assistant-api';
import { UNDOABLE_CHANGE_KINDS } from './assistant-parts';
import {
  CHANGES_SHOWN,
  SHOWN_ITEMS_FOLD,
  changeGroups,
  replyChanges,
  shownGroups,
  type ChangeGroup,
  type SuggestGroup,
} from './assistant-view';

/** The groups a reply draws: what it shows (show_items) first, as that is the answer, then what it changed. */
export function replyGroups(changes: AssistantChange[] | undefined, shown: AssistantShown[] | undefined): ChangeGroup[] {
  return [...shownGroups(shown), ...changeGroups(changes)];
}

/** What the replies on show need opened: any live row, grocery rows, setup rows. */
export interface LiveNeeds {
  rows: boolean;
  groceries: boolean;
  setup: boolean;
}

const NO_NEEDS: LiveNeeds = { rows: false, groceries: false, setup: false };

function groupNeeds(groups: readonly ChangeGroup[]): LiveNeeds {
  const has = (kind: ChangeGroup['rowKind']) => groups.some((g) => g.rowKind === kind);
  return groups.some((g) => g.rowKind) ? { rows: true, groceries: has('groceries'), setup: has('setup') } : NO_NEEDS;
}

/** What the messages on show need opened for their replies' live rows. */
export function liveNeeds(messages: readonly AssistantMessage[]): LiveNeeds {
  return groupNeeds(messages.filter((m) => m.role === 'assistant' && !m.outcome).flatMap((m) => replyGroups(replyChanges(m), m.shown)));
}

export interface LiveStoresInput {
  groupId: string | null | undefined;
  currentUserId: string | null;
  /** The signed-in client, for the grocery aisles and the setup stores. A module's own function, as it must stay the same; it may throw before sign-in is done. */
  getClient: () => SupabaseClient;
}

/** Every store a live row can need: the + sheet's search finds any of them. */
export const ALL_LIVE_NEEDS: LiveNeeds = { rows: true, groceries: true, setup: true };

/** Opens and reads the stores live rows need; nothing is opened while `needs.rows` is false. */
export function useLiveStores({ groupId: household, currentUserId, getClient }: LiveStoresInput, needs: LiveNeeds) {
  const groupId = household ?? null;
  const modules = useModules();
  const synced = (store$: { collection: string }) => (needs.rows ? syncedGroupId(store$, groupId, modules.enabled) : undefined);
  const tasks$ = householdTasks$(synced(householdTasks$));
  const groceries$ = groceryItems$(synced(groceryItems$));
  const costs$ = costItems$(synced(costItems$));
  const setup$ = setupItems$(synced(setupItems$));
  const recipesStore$ = recipes$(synced(recipes$));
  const checklistsStore$ = checklists$(synced(checklists$));
  const shopperStore$ = shopperWants$(synced(shopperWants$));
  useReconnectSync(tasks$);
  useReconnectSync(groceries$);
  useReconnectSync(costs$);
  useReconnectSync(setup$);
  useReconnectSync(recipesStore$);
  useReconnectSync(checklistsStore$);
  useReconnectSync(shopperStore$);
  const tasks = useRows(tasks$);
  const groceries = useRows(groceries$);
  const costItems = useRows(costs$);
  const setupItems = useRows(setup$);
  const recipes = useRows(recipesStore$);
  const checklists = useRows(checklistsStore$);
  const shopperWants = useRows(shopperStore$);
  const { writeRow: writeTask, patchRow: patchTask, softDeleteRow: softDeleteTask } = useStoreHelpers(tasks$, currentUserId);
  const { writeRow: writeGrocery, patchRow: patchGrocery, softDeleteRow: softDeleteGrocery } = useStoreHelpers(groceries$, currentUserId);
  const { patchRow: patchCost, softDeleteRow: softDeleteCost } = useStoreHelpers(costs$, currentUserId);
  const { patchRow: patchSetup, softDeleteRow: softDeleteSetup } = useStoreHelpers(setup$, currentUserId);
  const { customAisles, priceFor: libraryPriceFor } = useGroceryAux(needs.groceries && modules.enabled.has('groceries') ? groupId : null, getClient);
  const [setupStores, setSetupStores] = useStableState<SetupStore[]>([]);
  const needsSetup = needs.setup && modules.enabled.has('setup');
  useEffect(() => {
    if (!groupId || !needsSetup) return;
    let gone = false;
    (async () => listSetupStores(getClient(), groupId))()
      .then((rows) => {
        if (!gone) setSetupStores(rows);
      })
      .catch(() => {
        // The rows still show; only the shop's name is missing from a setup row.
      });
    return () => {
      gone = true;
    };
  }, [groupId, needsSetup, getClient]);
  return useMemo(
    () => ({
      groupId,
      tasks,
      groceries,
      costItems,
      setupItems,
      recipes,
      checklists,
      shopperWants,
      setupStores,
      addSetupStore: (store: SetupStore) => setSetupStores((prev) => [...prev, store]),
      customAisles,
      libraryPriceFor,
      writeTask,
      patchTask,
      softDeleteTask,
      writeGrocery,
      patchGrocery,
      softDeleteGrocery,
      patchCost,
      softDeleteCost,
      patchSetup,
      softDeleteSetup,
    }),
    [groupId, tasks, groceries, costItems, setupItems, recipes, checklists, shopperWants, setupStores, customAisles, libraryPriceFor, writeTask, patchTask, softDeleteTask, writeGrocery, patchGrocery, softDeleteGrocery, patchCost, softDeleteCost, patchSetup, softDeleteSetup],
  );
}

/** What a reply's live rows read and write: the seven stores, the grocery aisles and the setup stores. */
export type LiveStores = ReturnType<typeof useLiveStores>;

const LiveStoresContext = createContext<{ stores: LiveStores; needs: LiveNeeds } | null>(null);

/**
 * Reads the stores once for every reply under it (a thread's messages), so a
 * reply with changes does not open seven stores, the grocery aisles and a
 * setup stores fetch of its own. `needs` is what the replies on show need
 * (liveNeeds); a reply it does not cover reads its own.
 */
export function LiveStoresProvider({ needs, children, ...input }: LiveStoresInput & { needs: LiveNeeds; children?: ReactNode }) {
  const stores = useLiveStores(input, needs);
  // `needs` is a new object at each streamed word; the replies draw again only when what it says changes.
  const { rows, groceries, setup } = needs;
  const value = useMemo(() => (rows ? { stores, needs: { rows, groceries, setup } } : null), [stores, rows, groceries, setup]);
  return createElement(LiveStoresContext.Provider, { value }, children);
}

/** Replies under this read their own stores, not a LiveStoresProvider's (the helper's brief, which the provider does not count). */
export function OwnLiveStores({ children }: { children?: ReactNode }) {
  return createElement(LiveStoresContext.Provider, { value: null }, children);
}

/** Draws with the stores that `groups` need: the thread's, when it reads them already, else its own. */
export function WithLiveStores({ groups, children, ...input }: LiveStoresInput & { groups: readonly ChangeGroup[]; children: (stores: LiveStores) => ReactNode }) {
  const shared = useContext(LiveStoresContext);
  const { rows, groceries, setup } = groupNeeds(groups);
  const needs = useMemo(() => ({ rows, groceries, setup }), [rows, groceries, setup]);
  if (shared && (!groceries || shared.needs.groceries) && (!setup || shared.needs.setup)) return children(shared.stores);
  return createElement(OwnStores, { ...input, needs, children });
}

function OwnStores({ needs, children, ...input }: LiveStoresInput & { needs: LiveNeeds; children: (stores: LiveStores) => ReactNode }) {
  return children(useLiveStores(input, needs));
}

/** Takes back what a reply added, through the soft delete that the item's own screen uses. Undefined when it can't be undone. */
export function undoAddedOf(group: ChangeGroup, stores: LiveStores): (() => void) | undefined {
  if (group.title || !UNDOABLE_CHANGE_KINDS.has(group.rowKind ?? '') || !group.changes.every((c) => c.verb === 'added' && c.id)) return undefined;
  const drop: Partial<Record<string, (id: string) => void>> = {
    tasks: stores.softDeleteTask,
    costs: stores.softDeleteCost,
    setup: stores.softDeleteSetup,
    groceries: stores.softDeleteGrocery,
  };
  const dropOne = drop[group.rowKind ?? ''];
  return () => group.changes.forEach((c) => c.id && dropOne?.(c.id));
}

/** The first `limit` of a list, until someone asks for all. */
export function useFold<T>(list: readonly T[], limit: number) {
  const [all, setAll] = useState(false);
  const shown = all ? list : list.slice(0, limit);
  return { shown, hidden: list.length - shown.length, showAll: () => setAll(true) };
}

/** One module's changes: the rows it lists, its caption, and Undo. `renderRow` is null when none has a row of its own. */
export function useChangeCard({ group, renderRow, onUndo }: { group: ChangeGroup; renderRow: ((ref: LiveRowRef) => ReactNode | null) | null; onUndo?: () => void }) {
  const [undone, setUndone] = useState(false);
  // A shown group (show_items) lists only the items this person's stores hold, and folds later.
  const listed = group.title && renderRow ? group.changes.filter((c) => c.id && renderRow({ section: group.rowKind!, id: c.id })) : group.changes;
  const fold = useFold(listed, group.title ? SHOWN_ITEMS_FOLD : CHANGES_SHOWN);
  const caption = changeCaption(group.changes, group.label);
  return {
    ...fold,
    total: listed.length,
    /** Nothing of a shown group is here any more. */
    empty: !!group.title && listed.length === 0,
    undone,
    caption: undone ? 'Undone' : caption,
    undoLabel: `Undo: ${caption}`,
    undo:
      onUndo && !undone
        ? () => {
            onUndo();
            setUndone(true);
          }
        : undefined,
  };
}

/** Where a change without a row of its own opens. A removed item has nothing to open. */
export function changeHref(change: AssistantChange, group: ChangeGroup): string | null {
  return change.verb === 'removed' ? null : (change.href ?? group.href);
}

/** A reply's offered groceries (suggest_items). A row goes once its item is on the list, or when it is swiped away. */
export function useSuggestedGroceries({ group, groupId, currentUserId }: { group: SuggestGroup; groupId: string | null | undefined; currentUserId: string | null }) {
  const modules = useModules();
  const items$ = groceryItems$(syncedGroupId(groceryItems$, groupId ?? null, modules.enabled));
  useReconnectSync(items$);
  const items = useRows(items$);
  const { writeRow, patchRow } = useStoreHelpers(items$, currentUserId);
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(new Set());
  const rows = !groupId || !modules.isEnabled('groceries') ? [] : group.items.filter((it) => !dismissed.has(it.name) && !suggestionNeeded(it.name, items));
  const add = (list: typeof rows) => {
    if (!groupId) return;
    let n = 0;
    for (const suggestion of list) {
      const change = addSuggestedGrocery({ groupId, suggestion, items, createdBy: currentUserId });
      if (!change) continue;
      if ('write' in change) writeRow(change.write);
      else patchRow(change.patch.id, change.patch.changes);
      n++;
    }
    if (n > 0) appToast.success(n === 1 ? `Added ${list[0].name} to the list` : `Added ${n} to the list`);
  };
  return {
    rows: rows.map((it) => ({
      name: it.name,
      meta: [it.quantity ? `${it.quantity}${it.unit ? ` ${it.unit}` : ''}` : null, it.note].filter(Boolean).join(', ') || null,
      add: () => add([it]),
      dismiss: () => setDismissed((d) => new Set(d).add(it.name)),
    })),
    addAll: rows.length > 1 ? () => add(rows) : undefined,
  };
}
