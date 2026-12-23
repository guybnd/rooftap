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
  FileText,
  ShoppingCart,
  Wallet,
  type IconComponent,
} from '@homeup/ui/src/icons';
import {
  OfflineNote,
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
import {
  documents$,
  getEnabledSections,
  hiddenWithDisabledModules,
  sectionHueSwatch,
  useModules,
  syncedGroupId,
  useReconnectSync,
  type Checklist,
  type Recipe,
  launcherColumns,
  CAPTURE_ADD_AS,
  useCaptureSheet,
  noteJustAdded,
  notePendingAdd,
  useRows,
  MOTION_DURATIONS_MS,
  CAPTURE_LINKS,
} from '@homeup/core';
import { useGlobalSearchIndex } from '@homeup/core/src/hooks/use-global-search-index';
import type { SupabaseClient } from '@supabase/supabase-js';
import { useRouteChange } from '@/lib/route-now';
import { useDataCache } from '@/lib/data-cache';
import { getBoundSupabaseClient } from '@/lib/supabase-client';
import { useCapture } from '@/components/capture/capture-context';
import { CaptureSearchResults } from '@/components/capture/capture-search-results';
import { CaptureFlow } from '@/components/documents/capture-flow';
import { HouseholdTaskModal } from '@/features/tasks/household-task-modal';
import { GroceryItemFormSheet } from '@/features/groceries/grocery-item-form-sheet';
import { CostModal } from '@/features/costs/cost-modal';
import { SetupItemSheet } from '@/features/setup/setup-item-sheet';
import { NewRecipeSheet } from '@/features/recipes/new-recipe-sheet';
import { useOpenRoute } from '@/lib/tab-routes';
import { RooftapTile } from '@/components/brand/rooftap-mark';
import { PopRoofFace } from '@/components/nav/capture-fab';

/** The roof badge in the sheet's head, as the mock's (proto.css .ph-pop .cap-badge, 38 px). */
const ROOF_BADGE_PX = 38;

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

/** Rows of `size` for the launcher grid. */
function chunk<T>(items: readonly T[], size: number): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += size) rows.push(items.slice(i, i + size));
  return rows;
}

const ADD_AS_ICON = { task: ListChecks, grocery: ShoppingCart, cost: Wallet };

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

/** No documents are read while the sheet is closed. */
const NO_ROWS = () => false;

/** Longer than the sheet's close (a 250 ms slide, or the grow's spring back into the +). */
const CLEAR_AFTER_CLOSE_MS = 700;

export function CaptureSheet() {
  const { open, setOpen, closeCapture } = useCapture();
  const { group, isOnline, currentUserId, groupMembers, memberProfiles, userSettings } = useDataCache();
  const groupId = group?.id ?? null;
  const openRoute = useOpenRoute();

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

  const navigateTo = (href: string) => {
    closeCapture();
    openRoute(href);
  };
  // The editors, the ask and the search's writes are core useCaptureSheet, shared with the web.
  const capture = useCaptureSheet({ groupId, currentUserId, isOnline, open: held, query: q, close: closeCapture, go: navigateTo });
  const { editor, closeEditor, canAsk, asking, unread: assistantUnread } = capture;
  const task = editor?.kind === 'task' ? editor : null;
  const grocery = editor?.kind === 'grocery' ? editor : null;
  const cost = editor?.kind === 'cost' ? editor : null;
  const setup = editor?.kind === 'setup' ? editor : null;

  const slapHeld = React.useRef(false);
  // Counts the times the to-do sheet has opened (set while drawing, as the sheet opens).
  const [todoRun, setTodoRun] = React.useState(0);
  const [todoWasOpen, setTodoWasOpen] = React.useState(false);
  if (!!task !== todoWasOpen) {
    setTodoWasOpen(!!task);
    if (task) setTodoRun(todoRun + 1);
  }

  // Search finds documents in the phone's synced store, not with a fetch.
  const documents$store = documents$(syncedGroupId(documents$, groupId, modules.enabled, capture.searchedYet));
  useReconnectSync(documents$store);
  const documentRows = useRows(documents$store, held ? undefined : NO_ROWS);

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

  const launcherActions: LauncherAction[] = [
    { key: 'todo', label: 'To-do', section: 'household', icon: ListChecks, run: () => capture.add('task') },
    { key: 'grocery', label: 'Grocery', section: 'groceries', icon: ShoppingCart, run: () => capture.add('grocery') },
    { key: 'cost', label: 'Cost', section: 'costs', icon: Wallet, run: () => capture.add('cost') },
    { key: 'setup', label: 'Setup', section: 'setup', icon: Home, run: () => capture.add('setup') },
    { key: 'doc', label: 'Doc', section: 'documents', icon: FileText, onlineOnly: true, run: () => capture.add('doc') },
    { key: 'apartment', label: 'Listing', section: 'search', icon: Building2, onlineOnly: true, run: () => navigateTo(CAPTURE_LINKS.listing) },
    { key: 'checklist', label: 'Viewing checklist', section: 'search', icon: ClipboardCheck, run: () => navigateTo(CAPTURE_LINKS.viewingChecklist) },
    { key: 'recipe', label: 'Recipe', section: 'recipes', icon: ChefHat, run: () => capture.add('recipe') },
    { key: 'calendar', label: 'Event', section: 'calendar', icon: CalendarDays, run: () => navigateTo(CAPTURE_LINKS.event) },
    { key: 'new-checklist', label: 'Checklist', section: 'checklists', icon: ListTodo, run: () => navigateTo(CAPTURE_LINKS.checklist) },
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
        borderColor: capMaterial.look.rule,
        // The floating Pop sheet has no grabber, so the head keeps its own room under the top edge.
        paddingTop: 12,
      }
    : undefined;
  const cellRule = capMaterial.pop ? { borderLeftWidth: 2, borderColor: capMaterial.look.rule } : undefined;

  // Add-as chips, gated the same way (only offer types whose section is enabled).
  const addAsChips = CAPTURE_ADD_AS.filter((c) => enabledSectionIds.has(c.section)).map((c) => ({ ...c, icon: ADD_AS_ICON[c.type] }));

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
                <PopRoofFace size={ROOF_BADGE_PX} look={capMaterial.look} />
              </PopGrowBadge>
            )}
            <View>
              <View className="self-start px-1">
                {capMaterial.pop && <PopMarker color={capPage.look.dark ? capPage.accent : capPage.tints.markLabel} seed={21} solid inset={{ top: -1, bottom: -1, left: -3, right: -3 }} />}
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
              onSubmit={asking ? capture.ask : undefined}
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
                  <ListItem onPress={() => capture.ask(q)} accessibilityRole="button" className="items-center gap-3">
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
                        onPress={() => capture.addAs(c.type, q.trim())}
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
              <CaptureSearchResults
                index={searchIndex}
                query={q}
                docsLoading={docsLoading}
                groupId={groupId}
                currentUserId={currentUserId}
                groupMembers={groupMembers}
                memberProfiles={memberProfiles}
                onEditTask={capture.edit.task}
                onEditGrocery={capture.edit.grocery}
                onEditCost={capture.edit.cost}
                onEditSetup={capture.edit.setup}
                onNavigate={navigateTo}
                onHitPress={capture.openHit}
              />
            </View>
          ) : (
            <View className="gap-3">
              {/* The chat, one tap from the + (holding or swiping up the + opens it directly). */}
              {canAsk && (
                <ListGroup>
                  <ListItem
                    onPress={capture.openChat}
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
              {enabledActions.some((x) => x.onlineOnly) && <OfflineNote about="launcher" className="px-1" />}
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
            open={!!task}
            task={task?.item}
            groupId={groupId}
            currentUserId={currentUserId}
            groupMembers={groupMembers}
            memberProfiles={memberProfiles}
            defaultTitle={task?.name || undefined}
            onClose={closeEditor}
            onSave={(saved) => {
              if (task?.item) {
                capture.writeTask(saved);
                return closeEditor();
              }
              // A second Done while the sheet waits for its sticker to lift off saves nothing more.
              if (slapHeld.current) return;
              noteJustAdded(saved.id);
              // Pop: the new to-do flies out of the field, so the sheet stays until the row is ready to go.
              const waits = holdForPopSlap(saved.id, () => {
                slapHeld.current = false;
                closeEditor();
              });
              slapHeld.current = waits;
              if (waits) notePendingAdd(saved.id);
              capture.writeTask(saved);
              if (!waits) closeEditor();
            }}
          />
          <GroceryItemFormSheet
            key={`grocery-${grocery?.item?.id ?? `new-${grocery?.name ?? ''}`}-${!!grocery}`}
            open={!!grocery}
            onOpenChange={(next) => !next && closeEditor()}
            item={grocery?.item}
            need={grocery?.need}
            groupId={groupId}
            currentUserId={currentUserId}
            defaultName={grocery?.name || undefined}
            customAisles={capture.customAisles}
            libMap={capture.groceryLibrary}
            aisleUnits={userSettings?.grocery_aisle_units ?? undefined}
            memberProfiles={memberProfiles}
            onSave={(item) => {
              capture.writeGrocery(item);
              closeEditor();
            }}
          />
          {/* Mounted only while open: each open is a fresh sheet, a close drops it at once, and closed it costs nothing. */}
          {cost && (
            <CostModal
              key={`cost-${cost.item?.id ?? `new-${cost.name}`}`}
              open
              item={cost.item}
              groupId={groupId}
              currentUserId={currentUserId}
              defaultName={cost.name || undefined}
              onClose={closeEditor}
              onSave={(item) => {
                capture.writeCost(item);
                closeEditor();
              }}
            />
          )}
          {setup && (
            <SetupItemSheet
              key={`setup-${setup.item?.id ?? 'new'}`}
              open
              onOpenChange={(next) => !next && closeEditor()}
              item={setup.item}
              groupId={groupId}
              stores={capture.setupStores}
              onStoreCreated={capture.addSetupStore}
              onSave={capture.writeSetup}
              onDelete={capture.deleteSetup}
            />
          )}
          {/* Opens over the current screen, like the other quick adds, so
              the screen behind stays put. Open goes to the saved recipe. */}
          {capture.recipeMounted && (
            <NewRecipeSheet
              open={editor?.kind === 'recipe'}
              onOpenChange={(next) => !next && closeEditor()}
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
          <SheetPresence open={editor?.kind === 'doc'}>
            <CaptureFlow
              open={editor?.kind === 'doc'}
              onClose={closeEditor}
              groupId={groupId}
            />
          </SheetPresence>
        </>
      )}
    </>
  );
}
