// HOUP-136: the global capture sheet — a section-tile launcher grid, ported
// from apps/web/src/components/capture/capture-sheet.tsx's `launcherActions`
// (minus the in-sheet search/"Add as…" flow, since landed by HOUP-147).
// Tapping a compose tile (To-do/Grocery/Cost/Setup/Doc) mounts that section's
// existing native form sheet at the bottom of this component and CaptureSheet
// itself owns the write — the form sheets only bubble the built row (see each
// sheet's own onSave), exactly like the index screens' useStoreHelpers().
// Navigate tiles (Apartment/Recipe/Calendar/Viewing checklist/Checklist) just
// route + close. Mounted once at shell level inside DataCacheProvider
// (apps/mobile/src/app/_layout.tsx) so it always has the active groupId.
//
// HOUP-147: typing in the search box swaps the tile grid for cross-section
// results (packages/core's useGlobalSearchIndex, the same index web's
// capture-sheet builds) + "Add '<query>' as…" quick-create chips for
// To-do/Grocery/Cost — mirrors web's capture-sheet.tsx search step.
//
// Hearth v2 polish: each launcher tile leads with its section's identity
// tile (LeadingTile, the same hue the tab bar wears for that section), and a
// search hit renders as its section's real line item (CaptureSearchResults):
// a found to-do swipes, ticks and holds exactly as on the Tasks screen.
import * as React from 'react';
import { Pressable, View } from 'react-native';
import { use$ } from '@legendapp/state/react';
import {
  Building2,
  CalendarDays,
  ChefHat,
  ChevronRight,
  ClipboardCheck,
  Home,
  ListChecks,
  ListTodo,
  Plus,
  ScanLine,
  ShoppingCart,
  Wallet,
  type IconComponent,
} from '@homeup/ui/src/icons';
import {
  Text,
  BottomSheet,
  PopGrowBadge,
  PopGrowTile,
  LeadingTile,
  ListGroup,
  ListItem,
  ListItemContent,
  ListItemMeta,
  ListItemTitle,
  ListItemTrailing,
  SectionSearchBar,
  ToastHost,
  cn,
  toast,
  useThemeMaterial,
  usePopPage,
  PopMarker,
 holdForPopSlap,
  SheetPresence,
} from '@homeup/ui';
import { VAPOR } from '@homeup/core';
import {
  checklists$,
  costItems$,
  documents$,
  getEnabledSections,
  groceryItems$,
  hiddenWithDisabledModules,
  householdTasks$,
  listDocumentTags,
  listSetupStores,
  looksLikeQuestion,
  openAssistantPopup,
  useAssistantUnread,
  recipes$,
  shopperWants$,
  sectionHueSwatch,
  setupItems$,
  useModules,
  syncedGroupId,
  useLatched,
  useReconnectSync,
  useStoreHelpers,
  type Checklist,
  type CostItem,
  type Document,
  type GroceryItem,
  type HouseholdTask,
  type Recipe,
  type ShopperWant,
  type SetupItem,
  type SetupStore,
} from '@homeup/core';
import { useGlobalSearchIndex, resolveGlobalHitAction, type GlobalHit } from '@homeup/core/src/hooks/use-global-search-index';
import type { SupabaseClient } from '@supabase/supabase-js';
import { useRouteChange } from '@/lib/route-now';
import { useDataCache } from '@/lib/data-cache';
import { getBoundSupabaseClient, getCurrentSupabaseClient } from '@/lib/supabase-client';
import { useCapture } from '@/components/capture/capture-context';
import { CaptureSearchResults } from '@/components/capture/capture-search-results';
import { CaptureFlow } from '@/components/documents/capture-flow';
import { HouseholdTaskModal } from '@/features/tasks/household-task-modal';
import { GroceryItemFormSheet } from '@/features/groceries/grocery-item-form-sheet';
import { useGroceryAux } from '@/features/groceries/use-grocery-aux';
import { CostModal } from '@/features/costs/cost-modal';
import { SetupItemSheet } from '@/features/setup/setup-item-sheet';
import { NewRecipeSheet } from '@/features/recipes/new-recipe-sheet';
import { useOpenRoute } from '@/lib/tab-routes';
import { RooftapTile } from '@/components/brand/rooftap-mark';
import { PopRoofFace } from '@/components/nav/capture-fab';
import { launcherColumns } from '@homeup/core';
import { noteJustAdded, notePendingAdd, useRows, readableRows, MOTION_DURATIONS_MS } from '@homeup/core';

/** The roof badge in the sheet's head, as the mock's (proto.css .ph-pop .cap-badge, 38 px). */
const ROOF_BADGE_PX = 38;

/** Rows of `size` for the launcher grid. */
/**
 * The results with the rows they show, read here so only the open results
 * follow the stores (the sheet around them does not).
 */
function LiveCaptureSearchResults({
  stores,
  ...props
}: Omit<React.ComponentProps<typeof CaptureSearchResults>, 'tasks' | 'groceries' | 'costItems' | 'setupItems'> & {
  stores: {
    tasks$: ReturnType<typeof householdTasks$>;
    groceries$: ReturnType<typeof groceryItems$>;
    costs$: ReturnType<typeof costItems$>;
    setup$: ReturnType<typeof setupItems$>;
  };
}) {
  const tasks = useRows(stores.tasks$);
  const groceries = useRows(stores.groceries$);
  const costItems = useRows(stores.costs$);
  const setupItems = useRows(stores.setup$);
  return <CaptureSearchResults {...props} tasks={tasks} groceries={groceries} costItems={costItems} setupItems={setupItems} />;
}

/** True once `open` has held for `ms` (a sheet's open slide); false again as soon as it closes. */
function useAfterOpen(open: boolean, ms: number): boolean {
  const [after, setAfter] = React.useState(false);
  React.useEffect(() => {
    if (!open) {
      setAfter(false);
      return;
    }
    const t = setTimeout(() => setAfter(true), ms);
    return () => clearTimeout(t);
  }, [open, ms]);
  return open && after;
}

function chunk<T>(items: readonly T[], size: number): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += size) rows.push(items.slice(i, i + size));
  return rows;
}

type ComposeKind = 'todo' | 'grocery' | 'cost' | 'setup' | 'doc' | 'recipe';

interface LauncherAction {
  key: string;
  label: string;
  /** Section id (from sections.ts) whose enablement gates this tile. */
  section: string;
  icon: IconComponent;
  /** Disable + dim when offline (needs a network round-trip). */
  onlineOnly?: boolean;
  run: () => void;
}

/** Longer than the sheet's close (a 250 ms slide, or the grow's spring back into the +). */
const CLEAR_AFTER_CLOSE_MS = 700;

export function CaptureSheet() {
  const { open, setOpen, closeCapture } = useCapture();
  const { group, isOnline, currentUserId, groupMembers, memberProfiles, userSettings } = useDataCache();
  const groupId = group?.id ?? null;
  const openRoute = useOpenRoute();

  const [activeModal, setActiveModal] = React.useState<ComposeKind | null>(null);
  const [groupTags, setGroupTags] = React.useState<string[]>([]);

  // Quick-create targets from a search hit or an "Add as…" chip (HOUP-147).
  // Mirrors web's editingTask/newTaskTitle triad per type — `key`-remounting
  // the form sheet on these re-seeds it without a resync effect.
  const [editingTask, setEditingTask] = React.useState<HouseholdTask | undefined>();
  const [newTaskTitle, setNewTaskTitle] = React.useState('');
  const slapHeld = React.useRef(false);
  // Counts the times the to-do sheet has opened (set while drawing, as the sheet opens).
  const [todoRun, setTodoRun] = React.useState(0);
  const [todoWasOpen, setTodoWasOpen] = React.useState(false);
  if ((activeModal === 'todo') !== todoWasOpen) {
    setTodoWasOpen(activeModal === 'todo');
    if (activeModal === 'todo') setTodoRun(todoRun + 1);
  }
  const [editingGrocery, setEditingGrocery] = React.useState<GroceryItem | undefined>();
  const [newGroceryName, setNewGroceryName] = React.useState('');
  const [editingCost, setEditingCost] = React.useState<CostItem | undefined>();
  const [newCostName, setNewCostName] = React.useState('');
  // A setup hit's tap/hold opens its editor (a blank one from the Setup tile).
  const [editingSetup, setEditingSetup] = React.useState<SetupItem | undefined>();
  const [setupStores, setSetupStores] = React.useState<SetupStore[]>([]);

  // The recipe form mounts on first use (it reads the recipe stores), then
  // stays mounted so its close animation plays.
  const [recipeMounted, setRecipeMounted] = React.useState(false);

  const [q, setQ] = React.useState('');
  // Cleared once the sheet has gone: cleared at once, the closing sheet swapped to the empty Add grid while it
  // shrank back into the + (phone frames, HOUP-756).
  // The results stay too, so the sheet keeps what it showed while it closes.
  const [heldOpen, setHeld] = React.useState(open);
  const held = open || heldOpen;
  // Reopened before the clear ran: it opens empty, as it always did.
  const pendingClear = React.useRef(false);
  // In render, so the reopened sheet never paints the old query for a frame.
  if (open && pendingClear.current) {
    pendingClear.current = false;
    setQ('');
  }
  React.useEffect(() => {
    if (open) {
      setHeld(true);
      return;
    }
    pendingClear.current = true;
    const t = setTimeout(() => {
      pendingClear.current = false;
      setQ('');
      setHeld(false);
    }, CLEAR_AFTER_CLOSE_MS);
    return () => clearTimeout(t);
  }, [open]);

  // Anything inside the sheet that navigates (a task's "from Costs" link, a
  // checklist panel's "Open", a grocery's recipe chip) leaves the sheet
  // behind; close it so the destination isn't hidden under it.
  // Heard without a render (lib/route-now.ts): this sheet stays mounted over every page.
  useRouteChange(() => {
    if (open) closeCapture();
  });

  // Identity hues for the launcher tiles' and chips' glyphs (Hearth v2).
  const { scheme } = useThemeMaterial();

  // Modules (.docs/modules.md): a switched-off module offers no quick-add and
  // no search results, the same as a section the person hid.
  const modules = useModules();
  const enabledSectionIds = React.useMemo(
    () => new Set(getEnabledSections(modules.enabled).map((s) => s.id)),
    [modules.enabled]
  );
  const hiddenSections = React.useMemo(
    () => hiddenWithDisabledModules(userSettings?.hidden_sections, modules.enabled),
    [userSettings?.hidden_sections, modules.enabled]
  );

  // Legend stores backing the compose sheets. Activated unconditionally (mirrors
  // web CaptureSheet) — CaptureSheet is a shell-level singleton, so this is the
  // sheet's only chance to own the write; a dormant/unhydrated store would
  // silently drop the row. Modules (store-modules.ts): a switched-off module's
  // stores open with no group id, so they don't sync; nothing here writes to
  // one, because every compose sheet and search hit for it is gone too.
  const syncedGroup = (store$: { collection: string }) => syncedGroupId(store$, groupId, modules.enabled);
  const tasks$ = householdTasks$(syncedGroup(householdTasks$));
  const groceries$ = groceryItems$(syncedGroup(groceryItems$));
  const costs$ = costItems$(syncedGroup(costItems$));
  const setup$ = setupItems$(syncedGroup(setupItems$));
  useReconnectSync(tasks$);
  useReconnectSync(groceries$);
  useReconnectSync(costs$);
  useReconnectSync(setup$);
  const { writeRow: writeTask, patchRow: patchTask, softDeleteRow: softDeleteTask } = useStoreHelpers(tasks$, currentUserId);
  const { writeRow: writeGrocery, patchRow: patchGrocery } = useStoreHelpers(groceries$, currentUserId);
  const { writeRow: writeCost, patchRow: patchCost, softDeleteRow: softDeleteCost } = useStoreHelpers(costs$, currentUserId);
  const { writeRow: writeSetup, patchRow: patchSetup, softDeleteRow: softDeleteSetup } = useStoreHelpers(setup$, currentUserId);
  const groceryAux = useGroceryAux(modules.feature('capture.groceries') ? groupId : null);

  // The rows are read only where they are drawn (the search results, below)
  // and at the tap (rowsNow): the sheet is mounted on every screen, so a
  // subscription here redrew it on every to-do change anywhere in the app.
  const rowsNow = {
    tasks: () => readableRows<HouseholdTask>(tasks$.peek()),
    groceries: () => readableRows<GroceryItem>(groceries$.peek()),
    costs: () => readableRows<CostItem>(costs$.peek()),
  };

  // Every module's search rows come from its search source (core
  // slots/search.ts), read only while the sheet is open. Read here, gated on
  // `open` too: recipes, checklists and wants for their result rows' bodies,
  // and documents from the phone's synced store, handed to the index.
  // Only search reads these (no compose sheet writes them), so they open, and
  // sync, from the sheet's first open rather than on every launch, then stay open.
  const searchedYet = useLatched(held);
  const searchGroup = (store$: { collection: string }) => syncedGroupId(store$, groupId, modules.enabled, searchedYet);
  const recipes$store = recipes$(searchGroup(recipes$));
  const checklists$store = checklists$(searchGroup(checklists$));
  const shopper$store = shopperWants$(searchGroup(shopperWants$));
  const documents$store = documents$(searchGroup(documents$));
  useReconnectSync(recipes$store);
  useReconnectSync(checklists$store);
  useReconnectSync(shopper$store);
  useReconnectSync(documents$store);
  const recipesList = use$(() =>
    held ? Object.values(recipes$store.get() ?? {}).filter((r): r is Recipe => !!r && !r.deleted) : []
  );
  const checklistsList = use$(() =>
    held ? Object.values(checklists$store.get() ?? {}).filter((c): c is Checklist => !!c && !c.deleted) : []
  );
  const shopperList = use$(() =>
    held ? Object.values(shopper$store.get() ?? {}).filter((w): w is ShopperWant => !!w && !w.deleted) : []
  );
  const documentRows = use$(() =>
    held ? Object.values(documents$store.get() ?? {}).filter((d): d is Document => !!d && !d.deleted) : []
  );

  // getCurrentSupabaseClient() throws before the app's cold-boot binds a
  // client; the bound (non-throwing) getter is safe here because the core
  // hook's own doc fetch is gated on a non-empty groupId, which never
  // happens before boot binds a client.
  const boundSupabase = getBoundSupabaseClient();
  // The index is built once the sheet has slid up (or at the first letter
  // typed), not in the tap that opens it: building it there held the open
  // slide for about a quarter of a second.
  const indexOn = useAfterOpen(open, MOTION_DURATIONS_MS.slow) || (held && q.trim() !== '');
  const { index: searchIndex, docsLoading } = useGlobalSearchIndex({
    supabase: boundSupabase as SupabaseClient,
    groupId: indexOn ? (groupId ?? '') : '',
    hiddenSections,
    active: indexOn,
    documentStoreRows: documentRows,
  });

  // Setup stores name a setup row's store and back its editor's store picker
  // (fetched like the Setup screen does, once the sheet or editor opens).
  const setupOn = modules.feature('capture.setup');
  React.useEffect(() => {
    if (!groupId || !setupOn || !(open || activeModal === 'setup')) return;
    let cancelled = false;
    try {
      listSetupStores(getCurrentSupabaseClient(), groupId)
        .then((rows) => {
          if (!cancelled) setSetupStores(rows);
        })
        .catch(() => {});
    } catch {
      // Client not bound yet: rows render without a store name.
    }
    return () => {
      cancelled = true;
    };
  }, [groupId, setupOn, open, activeModal]);

  // The Doc tile's groupTags aren't exposed by useDataCache() — fetch them the
  // same way apps/mobile/src/app/(tabs)/documents/index.tsx does.
  React.useEffect(() => {
    if (activeModal !== 'doc' || !groupId) return;
    const supabase = getCurrentSupabaseClient();
    listDocumentTags(supabase, groupId).then(setGroupTags).catch(() => {});
  }, [activeModal, groupId]);

  const openCompose = (kind: ComposeKind) => {
    if (kind === 'recipe') setRecipeMounted(true);
    setActiveModal(kind);
    closeCapture();
  };

  const navigateTo = (href: string) => {
    closeCapture();
    openRoute(href);
  };

  // One box: what's typed can also go to Rooftap as a quick ask.
  const canAsk = modules.feature('capture.ask') && isOnline;
  const asking = canAsk && looksLikeQuestion(q);
  const assistantUnread = useAssistantUnread();
  // Both open the pop-up chat over this screen (the chat screen if it isn't mounted).
  const askRooftap = (text: string) => {
    const ask = text.trim();
    if (!ask) return;
    closeCapture();
    if (!openAssistantPopup({ ask })) openRoute(`/assistant/new?kind=quick&ask=${encodeURIComponent(ask)}`);
  };
  const openChat = () => {
    closeCapture();
    if (!openAssistantPopup()) openRoute('/assistant/new?kind=quick');
  };

  const openGroceryEdit = (g: GroceryItem) => {
    setEditingGrocery(g);
    setNewGroceryName('');
    setActiveModal('grocery');
    closeCapture();
  };

  // Clicking a search hit: open the matching edit sheet (tasks/groceries/costs)
  // or navigate to the item's section — resolveGlobalHitAction is the single
  // source of the nav-vs-modal decision (also consumed by web's capture-sheet).
  const handleHitClick = (hit: GlobalHit) => {
    const action = resolveGlobalHitAction(hit);
    if (action.kind === 'nav') {
      if (action.href) navigateTo(action.href);
      return;
    }
    switch (action.section) {
      case 'tasks': {
        const t = rowsNow.tasks().find((x) => x.id === action.id);
        if (t) openTaskEdit(t);
        return;
      }
      case 'groceries': {
        const g = rowsNow.groceries().find((x) => x.id === action.id);
        if (g) openGroceryEdit(g);
        return;
      }
      case 'costs': {
        const c = rowsNow.costs().find((x) => x.id === action.id);
        if (c) openCostEdit(c);
        return;
      }
    }
  };

  const openTaskEdit = (t: HouseholdTask) => {
    setEditingTask(t);
    setNewTaskTitle('');
    setActiveModal('todo');
    closeCapture();
  };
  const openCostEdit = (c: CostItem) => {
    setEditingCost(c);
    setNewCostName('');
    setActiveModal('cost');
    closeCapture();
  };
  const openSetupEdit = (item: SetupItem) => {
    setEditingSetup(item);
    setActiveModal('setup');
    closeCapture();
  };

  // "Add '{query}' as…" — mirrors web's handleAddAs: if an item with that
  // exact name already exists (case-insensitive), open THAT item's edit sheet
  // instead of a blank add-sheet, so we never silently duplicate.
  const handleAddAs = (type: 'task' | 'grocery' | 'cost', name: string) => {
    const norm = name.trim().toLowerCase();
    if (type === 'task') {
      const existing = rowsNow.tasks().find((t) => (t.title ?? '').trim().toLowerCase() === norm);
      setEditingTask(existing);
      setNewTaskTitle(existing ? '' : name);
      setActiveModal('todo');
      closeCapture();
    } else if (type === 'grocery') {
      const existing = rowsNow.groceries().find((g) => (g.name ?? '').trim().toLowerCase() === norm);
      setEditingGrocery(existing);
      setNewGroceryName(existing ? '' : name);
      setActiveModal('grocery');
      closeCapture();
    } else {
      const existing = rowsNow.costs().find((c) => (c.name ?? '').trim().toLowerCase() === norm);
      setEditingCost(existing);
      setNewCostName(existing ? '' : name);
      setActiveModal('cost');
      closeCapture();
    }
  };

  const launcherActions: LauncherAction[] = [
    { key: 'todo', label: 'To-do', section: 'household', icon: ListChecks, run: () => openCompose('todo') },
    { key: 'grocery', label: 'Grocery', section: 'groceries', icon: ShoppingCart, run: () => openCompose('grocery') },
    { key: 'cost', label: 'Cost', section: 'costs', icon: Wallet, run: () => openCompose('cost') },
    { key: 'setup', label: 'Setup', section: 'setup', icon: Home, run: () => { setEditingSetup(undefined); openCompose('setup'); } },
    { key: 'doc', label: 'Scan doc', section: 'documents', icon: ScanLine, onlineOnly: true, run: () => openCompose('doc') },
    { key: 'apartment', label: 'Listing', section: 'search', icon: Building2, onlineOnly: true, run: () => navigateTo('/apartment/new') },
    { key: 'checklist', label: 'Viewing checklist', section: 'search', icon: ClipboardCheck, run: () => navigateTo('/checklist') },
    { key: 'recipe', label: 'Recipe', section: 'recipes', icon: ChefHat, run: () => openCompose('recipe') },
    { key: 'calendar', label: 'Event', section: 'calendar', icon: CalendarDays, run: () => navigateTo('/calendar') },
    { key: 'new-checklist', label: 'Checklist', section: 'checklists', icon: ListTodo, run: () => navigateTo('/checklists/new') },
  ];
  const enabledActions = launcherActions.filter((a) => enabledSectionIds.has(a.section));
  const launcherCols = launcherColumns(enabledActions.length);
  // Pop: the grid's rules match the lists' 2px ink rules.
  const capMaterial = useThemeMaterial();
  const capPage = usePopPage();
  const popBand = capMaterial.pop
    ? {
        backgroundColor: capPage.tints.ground,
        borderBottomWidth: 2,
        borderColor: capMaterial.scheme === 'dark' ? '#43236B' : '#161616',
        // The floating Pop sheet has no grabber, so the head keeps its own room under the top edge.
        paddingTop: 12,
      }
    : undefined;
  const cellRule = capMaterial.pop ? { borderLeftWidth: 2, borderColor: capMaterial.scheme === 'dark' ? '#43236B' : '#161616' } : undefined;

  // Add-as chips, gated the same way (only offer types whose section is enabled).
  const addAsChips = [
    { type: 'task' as const, label: 'To-do', section: 'household', icon: ListChecks },
    { type: 'grocery' as const, label: 'Grocery', section: 'groceries', icon: ShoppingCart },
    { type: 'cost' as const, label: 'Cost', section: 'costs', icon: Wallet },
  ].filter((c) => enabledSectionIds.has(c.section));

  return (
    <>
      <BottomSheet open={open} onOpenChange={setOpen} handleClassName="bg-muted/40" popFloat>
        {/* The Ask sheet's look (Hearth §13 "Ask sheet"): the field sits on a
            tinted band under the handle, and everything below is one group
            with hairlines, so the sheet keeps a single border level (H4). */}
        <View className="gap-2.5 border-b border-border bg-muted/40 px-4 pb-3" style={popBand}>
          <View className="flex-row items-center gap-2.5">
            {/* Pop, round 2 "roof" (picked A): the roof badge the + flies into as the sheet grows out of it. */}
            {capMaterial.pop && (
              <PopGrowBadge>
                <PopRoofFace size={ROOF_BADGE_PX} night={capMaterial.scheme === 'dark'} />
              </PopGrowBadge>
            )}
            <View>
              <View className="self-start px-1">
                {capMaterial.pop && <PopMarker color={capPage.night ? VAPOR.pink : capPage.tints.markLabel} seed={21} solid inset={{ top: -1, bottom: -1, left: -3, right: -3 }} />}
                <Text className="font-heading text-title font-medium text-foreground">Capture</Text>
              </View>
              <Text className="text-caption text-muted-foreground">{canAsk ? 'Add, find or ask' : 'Add or find'}</Text>
            </View>
          </View>
          {/* The sheet's blocks pop in one after the other as it grows out of the + (the mock's tiles). */}
          <PopGrowTile index={0}>
            <SectionSearchBar
              value={q}
              onChange={setQ}
              placeholder={canAsk ? 'Add or ask anything' : 'Search or add…'}
              onSubmit={asking ? askRooftap : undefined}
            />
          </PopGrowTile>
        </View>
        <PopGrowTile index={1} className="gap-3 px-4 pb-2 pt-3">
          {q.trim() ? (
            <View className="gap-3">
              {/* HOUP-443: hand the text to the assistant as a quick ask.
                  When it reads as a question it leads with Rooftap's own
                  tile, and the keyboard's return key sends it. */}
              {canAsk && (
                <ListGroup>
                  <ListItem onPress={() => askRooftap(q)} accessibilityRole="button" className="items-center gap-3">
                    <RooftapTile size="sm" />
                    <ListItemContent>
                      <ListItemTitle>Ask Rooftap</ListItemTitle>
                      <ListItemMeta>
                        <Text numberOfLines={1} className="text-caption text-muted-foreground">&ldquo;{q.trim()}&rdquo;</Text>
                      </ListItemMeta>
                    </ListItemContent>
                    {asking && (
                      <ListItemTrailing className="mt-0">
                        <Text className="text-xs text-muted-foreground">Return</Text>
                      </ListItemTrailing>
                    )}
                  </ListItem>
                </ListGroup>
              )}
              {addAsChips.length > 0 && (
                <View className="gap-1.5">
                  <Text className="px-1 text-micro-label uppercase text-muted-foreground">Add as</Text>
                  <ListGroup>
                    {addAsChips.map((c) => (
                      <ListItem
                        key={c.type}
                        onPress={() => handleAddAs(c.type, q.trim())}
                        accessibilityRole="button"
                        accessibilityLabel={`Add ${q.trim()} as ${c.label}`}
                        className="items-center gap-3"
                      >
                        <LeadingTile sectionId={c.section} Icon={c.icon} size="sm" />
                        <ListItemContent>
                          <ListItemTitle>{c.label}</ListItemTitle>
                        </ListItemContent>
                        <ListItemTrailing className="mt-0">
                          <Plus size={16} className="text-muted-foreground" />
                        </ListItemTrailing>
                      </ListItem>
                    ))}
                  </ListGroup>
                </View>
              )}
              <LiveCaptureSearchResults
                stores={{ tasks$, groceries$, costs$, setup$ }}
                index={searchIndex}
                query={q}
                docsLoading={docsLoading}
                groupId={groupId}
                currentUserId={currentUserId}
                groupMembers={groupMembers}
                memberProfiles={memberProfiles}
                recipes={recipesList}
                shopperWants={shopperList}
                checklists={checklistsList}
                setupStores={setupStores}
                customAisles={groceryAux.customAisles}
                libraryPriceFor={groceryAux.priceFor}
                writeTask={writeTask}
                patchTask={patchTask}
                softDeleteTask={softDeleteTask}
                patchGrocery={patchGrocery}
                patchCost={patchCost}
                softDeleteCost={softDeleteCost}
                patchSetup={patchSetup}
                softDeleteSetup={softDeleteSetup}
                onEditTask={openTaskEdit}
                onEditGrocery={openGroceryEdit}
                onEditCost={openCostEdit}
                onEditSetup={openSetupEdit}
                onNavigate={navigateTo}
                onHitPress={handleHitClick}
              />
            </View>
          ) : (
            <View className="gap-3">
              {/* The chat, one tap from the + (holding or swiping up the + opens it directly). */}
              {canAsk && (
                <ListGroup>
                  <ListItem
                    onPress={openChat}
                    accessibilityRole="button"
                    accessibilityLabel={assistantUnread > 0 ? 'Chat with Rooftap, new answer waiting' : 'Chat with Rooftap'}
                    className="items-center gap-3"
                  >
                    <RooftapTile size="sm" />
                    <ListItemContent>
                      <ListItemTitle>Chat with Rooftap</ListItemTitle>
                      <ListItemMeta>
                        <Text className="text-caption text-muted-foreground">
                          {assistantUnread > 0 ? 'A new answer is waiting' : 'Hold + to jump in'}
                        </Text>
                      </ListItemMeta>
                    </ListItemContent>
                    <ListItemTrailing className="mt-0 flex-row items-center gap-2">
                      {assistantUnread > 0 && (
                        <View className="size-2 rounded-full" style={{ backgroundColor: sectionHueSwatch('assistant', scheme).glow }} />
                      )}
                      <ChevronRight size={16} className="text-muted-foreground" />
                    </ListItemTrailing>
                  </ListItem>
                </ListGroup>
              )}
              <Text className="px-1 text-micro-label uppercase text-muted-foreground">Add</Text>
              {/* One group, hairlines between the cells: four across, or three when that fills the rows. */}
              <ListGroup>
                {chunk(enabledActions, launcherCols).map((row, ri) => (
                  <View key={ri} className="flex-row">
                    {row.map((a, ci) => {
                      const disabled = !!a.onlineOnly && !isOnline;
                      return (
                        <Pressable
                          key={a.key}
                          onPress={a.run}
                          disabled={disabled}
                          accessibilityRole="button"
                          accessibilityLabel={a.label}
                          className={cn(
                            'items-center gap-1.5 px-1 py-3 active:bg-muted/60',
                            ci > 0 && 'border-l border-border',
                            disabled && 'opacity-40'
                          )}
                          // A fixed share, not flex-1: a two-line label ("Viewing
                          // checklist") widened its cell and the columns drifted.
                          style={[{ width: `${100 / launcherCols}%` }, ci > 0 && cellRule]}
                        >
                          <LeadingTile sectionId={a.section} Icon={a.icon} size="md" />
                          <Text numberOfLines={2} className="text-center text-xs font-medium leading-tight text-foreground">{a.label}</Text>
                        </Pressable>
                      );
                    })}
                    {/* The last row's gap stays open: one rule closes the last cell, no empty boxes. */}
                    {row.length < launcherCols && <View className="border-l border-border" style={cellRule} />}
                  </View>
                ))}
              </ListGroup>
            </View>
          )}
        </PopGrowTile>
        {/* The sheet is its own window (an RN Modal), above the app root's
            ToastHost: the undo pills its rows raise (snooze, delete) land
            here while it's open. */}
        <ToastHost />
      </BottomSheet>

      {groupId && (
        <>
          <HouseholdTaskModal
            // A new sheet each time it opens, and the same one while it closes: it slides away, and a
            // sticker that lifted off its field (the Pop slap) is drawn in its window until it lands.
            key={`todo-${todoRun}`}
            open={activeModal === 'todo'}
            task={editingTask}
            groupId={groupId}
            currentUserId={currentUserId}
            groupMembers={groupMembers}
            memberProfiles={memberProfiles}
            defaultTitle={newTaskTitle || undefined}
            onClose={() => { setActiveModal(null); setEditingTask(undefined); setNewTaskTitle(''); }}
            onSave={(task) => {
              const close = () => { setActiveModal(null); setEditingTask(undefined); setNewTaskTitle(''); };
              if (editingTask) { writeTask(task); return close(); }
              // A second Done while the sheet waits for its sticker to lift off saves nothing more.
              if (slapHeld.current) return;
              noteJustAdded(task.id);
              // Pop: the new to-do flies out of the field, so the sheet stays until the row is ready to go.
              const held = holdForPopSlap(task.id, () => { slapHeld.current = false; close(); });
              slapHeld.current = held;
              if (held) notePendingAdd(task.id);
              writeTask(task);
              if (!held) close();
            }}
          />
          <GroceryItemFormSheet
            key={`grocery-${editingGrocery?.id ?? `new-${newGroceryName}`}-${activeModal === 'grocery'}`}
            open={activeModal === 'grocery'}
            onOpenChange={(next) => { if (!next) { setActiveModal(null); setEditingGrocery(undefined); setNewGroceryName(''); } }}
            item={editingGrocery}
            groupId={groupId}
            currentUserId={currentUserId}
            defaultName={newGroceryName || undefined}
            aisleUnits={userSettings?.grocery_aisle_units ?? undefined}
            memberProfiles={memberProfiles}
            onSave={(item) => { writeGrocery(item); setActiveModal(null); setEditingGrocery(undefined); setNewGroceryName(''); }}
          />
          {/* Keyed by open, so each open is a fresh sheet and a close drops it at once: mounted only while open, it costs nothing closed. */}
          {activeModal === 'cost' && (
            <CostModal
              key={`cost-${editingCost?.id ?? `new-${newCostName}`}-${activeModal === 'cost'}`}
              open={activeModal === 'cost'}
              item={editingCost}
              groupId={groupId}
              currentUserId={currentUserId}
              defaultName={newCostName || undefined}
              onClose={() => { setActiveModal(null); setEditingCost(undefined); setNewCostName(''); }}
              onSave={(item) => { writeCost(item); setActiveModal(null); setEditingCost(undefined); setNewCostName(''); }}
            />
          )}
          {activeModal === 'setup' && (
            <SetupItemSheet
              key={`setup-${editingSetup?.id ?? 'new'}-${activeModal === 'setup'}`}
              open={activeModal === 'setup'}
              onOpenChange={(next) => { if (!next) { setActiveModal(null); setEditingSetup(undefined); } }}
              item={editingSetup}
              groupId={groupId}
              stores={setupStores}
              onStoreCreated={(store) => setSetupStores((prev) => [...prev, store])}
              onSave={(item) => writeSetup(item)}
              onDelete={(itemId) => softDeleteSetup(itemId)}
            />
          )}
          {/* Opens over the current screen, like the other quick adds, so
              the screen behind stays put. Open goes to the saved recipe. */}
          {recipeMounted && (
            <NewRecipeSheet
              open={activeModal === 'recipe'}
              onOpenChange={(next) => { if (!next) setActiveModal(null); }}
              groupId={groupId}
              currentUserId={currentUserId}
              onSaved={(recipe) =>
                toast.success(`Added ${recipe.title.trim() || 'recipe'}`, {
                  action: { label: 'Open', onPress: () => openRoute(`/recipes/${recipe.id}`) },
                })
              }
            />
          )}
          {/* Mounted while open and through its close (SheetPresence): every close resets it, so a fresh one is the same. */}
          <SheetPresence open={activeModal === 'doc'}>
            <CaptureFlow
              open={activeModal === 'doc'}
              onClose={() => setActiveModal(null)}
              groupId={groupId}
              groupTags={groupTags}
              onUploaded={() => setActiveModal(null)}
            />
          </SheetPresence>
        </>
      )}
    </>
  );
}
