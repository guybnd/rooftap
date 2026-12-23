'use client';

// The + sheet, for both apps: what is typed can become a to-do, a grocery or a
// cost, go to Rooftap as a question, or find something; and the editor that
// opens over the page. The apps draw the sheet, the tiles and the editors.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAssistantUnread } from './modules/assistant/assistant-answers';
import { openAssistantPopup } from './modules/assistant/assistant-popup';
import { looksLikeQuestion } from './modules/assistant/assistant-view';
import { useGroceryAux } from './modules/groceries/use-grocery-aux';
import { useSetupStores } from './modules/setup/use-setup-list';
import { setupRoomNames } from './modules/setup/setup-list-view';
import { costItems$, groceryItems$, householdTasks$, setupItems$ } from './data/stores';
import { useReconnectSync, useStoreHelpers } from './data/create-group-store';
import { getStoreEnvironment } from './data/store-environment';
import { readableRows } from './data/use-rows';
import { groceryNamed, openCostNamed, openTaskNamed } from './capture-match';
import { todayISO } from './date-utils';
import { resolveGlobalHitAction, type GlobalHit } from './hooks/use-global-search-index';
import { useLatched } from './hooks/use-latched';
import { useModules } from './modules-store';
import { syncedGroupId } from './store-modules';
import type { CostItem, GroceryItem, HouseholdTask, SetupItem } from './types';

/** What the sheet opens over the page. An item is edited; without one, `name` starts a new one. */
export type CaptureEditor =
  | { kind: 'task'; item?: HouseholdTask; name: string }
  /** `need`: adding a grocery we already have, so it opens as needed again. */
  | { kind: 'grocery'; item?: GroceryItem; name: string; need?: boolean }
  | { kind: 'cost'; item?: CostItem; name: string }
  | { kind: 'setup'; item?: SetupItem; name: string }
  | { kind: 'recipe' | 'doc'; item?: undefined; name: string };

/** What typed words can be added as. The apps add the icon. */
export const CAPTURE_ADD_AS = [
  { type: 'task', label: 'To-do', section: 'household' },
  { type: 'grocery', label: 'Grocery', section: 'groceries' },
  { type: 'cost', label: 'Cost', section: 'costs' },
] as const;
export type CaptureAddType = (typeof CAPTURE_ADD_AS)[number]['type'];

const client = () => getStoreEnvironment().supabase;

export function useCaptureSheet({
  groupId,
  currentUserId,
  isOnline,
  open,
  query,
  close,
  go,
}: {
  groupId: string | null;
  currentUserId: string | null | undefined;
  isOnline: boolean;
  open: boolean;
  query: string;
  /** Closes the sheet, ahead of an editor, the chat or another page. */
  close: () => void;
  /** Closes the sheet and opens a route. */
  go: (path: string) => void;
}) {
  const modules = useModules();
  const [editor, setEditor] = useState<CaptureEditor | null>(null);

  // The sheet is mounted over every page, so it owns the editors' writes and
  // keeps their stores in step, but reads their rows only at the tap: a
  // subscription here would redraw it on every change anywhere in the app.
  // A switched-off module's store opens with no group id, so it does not sync.
  const synced = (store$: { collection: string }) => syncedGroupId(store$, groupId, modules.enabled);
  const tasks$ = householdTasks$(synced(householdTasks$));
  const groceries$ = groceryItems$(synced(groceryItems$));
  const costs$ = costItems$(synced(costItems$));
  const setup$ = setupItems$(synced(setupItems$));
  useReconnectSync(tasks$);
  useReconnectSync(groceries$);
  useReconnectSync(costs$);
  useReconnectSync(setup$);
  const { writeRow: writeTask, softDeleteRow: deleteTask } = useStoreHelpers(tasks$, currentUserId);
  const { writeRow: writeGrocery } = useStoreHelpers(groceries$, currentUserId);
  const { writeRow: writeCost } = useStoreHelpers(costs$, currentUserId);
  const { writeRow: writeSetup, softDeleteRow: deleteSetup } = useStoreHelpers(setup$, currentUserId);

  const settingUp = editor?.kind === 'setup';
  const { stores: setupStores, addStore: addSetupStore } = useSetupStores(settingUp ? groupId : null, client);
  const setupRooms = useMemo(() => (settingUp ? setupRoomNames(readableRows<SetupItem>(setup$.peek())) : []), [settingUp, setup$]);

  // The grocery editor fills in what the household last paid, not the built-in guess, and offers its own aisles.
  const groceryOpen = editor?.kind === 'grocery';
  const groceryUsed = useLatched(groceryOpen);
  const { customAisles, libMap, refresh: refreshGroceryAux } = useGroceryAux(groceryUsed && modules.enabled.has('groceries') ? groupId : null, client);
  // The first opening reads them by itself. The sheet stays mounted, so each later one asks again.
  const groceryReopened = useRef(false);
  useEffect(() => {
    if (!groceryOpen) return;
    if (groceryReopened.current) refreshGroceryAux();
    groceryReopened.current = true;
  }, [groceryOpen, refreshGroceryAux]);

  const show = (next: CaptureEditor) => {
    setEditor(next);
    close();
  };
  const closeEditor = useCallback(() => setEditor(null), []);

  const canAsk = modules.feature('capture.ask') && isOnline;
  const chat = (request: { ask?: string }) => {
    close();
    // The pop-up chat opens over this page, or the chat page where the pop-up is not mounted.
    if (openAssistantPopup(request)) return;
    go(request.ask ? `/assistant/new?kind=quick&ask=${encodeURIComponent(request.ask)}` : '/assistant/new?kind=quick');
  };

  return {
    editor,
    closeEditor,
    /** Opens an editor again, with the sheet already closed (a message's Edit). */
    reopen: setEditor,
    /** Opens a blank editor. */
    add: (kind: CaptureEditor['kind']) => show({ kind, name: '' }),
    edit: {
      task: (item: HouseholdTask) => show({ kind: 'task', item, name: '' }),
      grocery: (item: GroceryItem) => show({ kind: 'grocery', item, name: '' }),
      cost: (item: CostItem) => show({ kind: 'cost', item, name: '' }),
      setup: (item: SetupItem) => show({ kind: 'setup', item, name: '' }),
    },
    /** Adds what was typed; an item we already have open under that name opens instead, so nothing is there twice (capture-match.ts). */
    addAs: (type: CaptureAddType, name: string) => {
      const item =
        type === 'task'
          ? openTaskNamed(readableRows<HouseholdTask>(tasks$.peek()), name)
          : type === 'grocery'
            ? groceryNamed(readableRows<GroceryItem>(groceries$.peek()), name)
            : openCostNamed(readableRows<CostItem>(costs$.peek()), name, todayISO());
      show({ kind: type, item, name: item ? '' : name, ...(type === 'grocery' && item ? { need: true } : {}) } as CaptureEditor);
    },
    /** A found thing with no row of its own: its editor, or its page. */
    openHit: (hit: GlobalHit) => {
      const action = resolveGlobalHitAction(hit);
      if (action.kind === 'nav') return void (action.href && go(action.href));
      const find = <T extends { id: string }>(record: unknown) => readableRows<T & { deleted?: boolean }>(record as Record<string, T>).find((r) => r.id === action.id);
      if (action.section === 'tasks') {
        const item = find<HouseholdTask>(tasks$.peek());
        if (item) show({ kind: 'task', item, name: '' });
      } else if (action.section === 'groceries') {
        const item = find<GroceryItem>(groceries$.peek());
        if (item) show({ kind: 'grocery', item, name: '' });
      } else if (action.section === 'costs') {
        const item = find<CostItem>(costs$.peek());
        if (item) show({ kind: 'cost', item, name: '' });
      }
    },

    canAsk,
    /** What is typed reads as a question, so the ask leads and Enter sends it. */
    asking: canAsk && looksLikeQuestion(query),
    ask: (text: string) => {
      const ask = text.trim();
      if (ask) chat({ ask });
    },
    openChat: () => chat({}),
    unread: useAssistantUnread(),

    writeTask,
    deleteTask,
    writeGrocery,
    customAisles,
    groceryLibrary: libMap,
    writeCost,
    writeSetup,
    deleteSetup,
    setupStores,
    addSetupStore,
    setupRooms,
    /** The recipe editor reads the recipe stores, so it mounts at its first use and then stays, for its close to play. */
    recipeMounted: useLatched(editor?.kind === 'recipe'),
    /** Only search reads some stores, so they open at the sheet's first open and then stay. */
    searchedYet: useLatched(open),
  };
}
