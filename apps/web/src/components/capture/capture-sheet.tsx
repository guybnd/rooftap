"use client";

// FLUX-104: the global capture sheet, opened from the desktop "+ Capture" and
// the mobile raised "+". Its Doc tile (HOUP-1057) offers Upload a file and
// Scan or take a photo; whatever comes in is saved at once with no questions
// (core addNewFiles) and shown on the Filed card on Documents. Mounted once at
// shell level (inside DataCacheProvider so it has the active groupId).

import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { useRouter, usePathname } from "next/navigation";
import { toast } from "@/lib/toast";
import { use$ } from "@legendapp/state/react";
import {
  Camera,
  Upload,
  FileText,
  ShoppingCart,
  Loader2,
  ArrowLeft,
  Wallet,
  ChevronRight,
  ListChecks,
  ClipboardCheck,
  Building2,
  Search,
  Plus,
  Check,
  CalendarDays,
  ChefHat,
  ListTodo,
} from "@/components/ui/icons";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { createClient } from "@/lib/supabase/client";
import { useDataCache } from "@/lib/data-cache";
import { useCapture } from "@/components/capture/capture-context";
import { getCaptureLauncherCurrentKey } from "@/components/capture/launcher-current";
import { useSectionSettings } from "@/lib/use-section";
import { getEnabledSections, getSectionByPath, hiddenWithDisabledModules, looksLikeQuestion, listSetupStores, openAssistantPopup, useAssistantUnread, sectionHue, syncedGroupId, useLatched, useModules, useReconnectSync, useStoreHelpers, householdTasks$, groceryItems$, costItems$, setupItems$, recipes$ as recipesStore$, checklists$ as checklistsStore$, shopperWants$ } from "@homeup/core";
import { launcherColumns, noteJustAdded } from "@homeup/core";
import { useGlobalSearchIndex, resolveGlobalHitAction, type GlobalHit } from "@/hooks/use-global-search-index";
import { useKeyboardInset } from "@/hooks/use-keyboard-inset";
import { HOUSEHOLD_TASKS_CHANGED_EVENT } from "@/hooks/use-overdue-task-count";
import { suppressNextSheetTidy } from "@/hooks/use-sheet-gestures";
import { HouseholdTaskModal } from "@/app/tasks/household-task-modal";
import { GroceryItemModal } from "@/app/groceries/grocery-item-modal";
import { useGroceryAux } from "@/app/groceries/use-grocery-aux";
import { CostModal } from "@/app/costs/cost-modal";
import { SetupItemModal } from "@/app/setup/setup-item-modal";
import { NewRecipeSheet } from "@/app/recipes/new-recipe-sheet";
import { CaptureSearchResults } from "@/components/capture/capture-search-results";
import { LeadingTile } from "@/components/ui/leading-tile";
import { ListGroup, ListItem, ListItemContent, ListItemLeading, ListItemMeta, ListItemTitle, ListItemTrailing } from "@/components/ui/list-item";
import { RooftapTile } from "@/components/brand/rooftap-mark";
import { toastItemAdded } from "@/lib/added-toast";
import { validateDocumentFile, fileUploadInput, DOCUMENT_ACCEPT_ATTR } from "@/lib/documents";
import { addNewFiles, DOCUMENT_MAX_LABEL, MY_FILES_VIEW } from '@homeup/core';
import { api } from '@/lib/api-client';

import type { CostItem, GroceryItem, HouseholdTask, SetupItem, SetupStore, Recipe, Checklist, ShopperWant } from '@homeup/core';

type Step = "launcher" | "source";

/** One quick-add action on the launcher grid, gated by its owning section. */
interface LauncherAction {
  key: string;
  label: string;
  /** Section id (from sections.ts) whose enablement gates this tile. */
  section: string;
  icon: typeof FileText;
  /** Disable + dim when offline (needs a network round-trip). */
  onlineOnly?: boolean;
  run: () => void;
}
export function CaptureSheet() {
  const { open, setOpen, closeCapture } = useCapture();
  const { group, isOnline, currentUserId, groupMembers, memberProfiles } = useDataCache();
  const groupId = group?.id ?? null;
  const groceryAux = useGroceryAux(groupId);
  const router = useRouter();
  // FLUX-193: highlight the launcher action for the section you're currently on,
  // so the "+" surfaces the add-item that matches the page (e.g. To-do on /tasks).
  const pathname = usePathname();
  const currentSectionId = getSectionByPath(pathname)?.id;
  const currentLauncherActionKey = getCaptureLauncherCurrentKey(pathname, currentSectionId);
  const { settings } = useSectionSettings();

  const [step, setStep] = useState<Step>("launcher");

  // Keyboard + autofill-bar inset (iOS Safari): float the bottom sheet above the
  // occluded area and re-measure live so the autofill bar (which grows the
  // keyboard AFTER it opens) doesn't leave results hidden behind it.
  const keyboardInset = useKeyboardInset(open);

  // ── Quick-add launcher (FLUX-174) ──────────────────────────────────────────
  // Shell-level singleton: the "+" is now a general "add anything" launcher, not
  // a file-only wizard. The Legend stores + search index below are gated behind
  // `open` (see the use$ selectors + the groupId passed to useGlobalSearchIndex)
  // so mounting this sheet on every page adds NO always-on sync — a closed sheet
  // never calls .get() on a store nor fetches documents (protects cold-load).
  const [q, setQ] = useState("");

  // Quick-add modal state (shell-mounted; persists after the launcher closes).
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<HouseholdTask | undefined>();
  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [groceryModalOpen, setGroceryModalOpen] = useState(false);
  const [editingGrocery, setEditingGrocery] = useState<GroceryItem | undefined>();
  const [newGroceryName, setNewGroceryName] = useState("");
  const [costModalOpen, setCostModalOpen] = useState(false);
  const [editingCost, setEditingCost] = useState<CostItem | undefined>();
  const [newCostName, setNewCostName] = useState("");
  // A setup hit's "Edit details" (the setup card's own editor, shell-mounted
  // like the others) and the household's stores its card and form pick from.
  const [setupModalOpen, setSetupModalOpen] = useState(false);
  const [editingSetup, setEditingSetup] = useState<SetupItem | undefined>();
  const [setupStores, setSetupStores] = useState<SetupStore[]>([]);
  // The recipe form opens over the current page. It mounts on first use (it
  // reads the recipe stores), then stays mounted so its close animation plays.
  const [recipeModalOpen, setRecipeModalOpen] = useState(false);
  const [recipeMounted, setRecipeMounted] = useState(false);

  // The stores need to stay observed while EITHER the launcher or a quick-add
  // modal is open — the launcher for search, the modal so its save writes against
  // an active (hydrated + syncing) store rather than a dormant one.
  const active = open || taskModalOpen || groceryModalOpen || costModalOpen || setupModalOpen;

  // Section gating — enabled = module on for this household AND not
  // user-hidden. Mirrors the canonical check in app-sidebar.tsx.
  const modules = useModules();
  const hiddenOrOff = useMemo(
    () => hiddenWithDisabledModules(settings.hiddenSections, modules.enabled),
    [settings.hiddenSections, modules.enabled]
  );
  const enabledSectionIds = useMemo(() => {
    const hidden = new Set(hiddenOrOff);
    return new Set(getEnabledSections(modules.enabled).filter((s) => !hidden.has(s.id)).map((s) => s.id));
  }, [hiddenOrOff, modules.enabled]);

  // Legend stores backing the modal-based quick-adds and their editors.
  // Modules (store-modules.ts): a switched-off module's stores open with no
  // group id, so they don't sync; nothing here writes to one, because every
  // quick-add and search hit for it is gone too.
  const syncedGroup = (store$: { collection: string }) => syncedGroupId(store$, groupId, modules.enabled);
  const tasks$ = householdTasks$(syncedGroup(householdTasks$));
  const groceries$ = groceryItems$(syncedGroup(groceryItems$));
  const costs$ = costItems$(syncedGroup(costItems$));
  const setup$ = setupItems$(syncedGroup(setupItems$));
  useReconnectSync(tasks$);
  useReconnectSync(groceries$);
  useReconnectSync(costs$);
  useReconnectSync(setup$);
  // Recipes, checklists and wants back their result rows' bodies.
  // Only search reads these, so they open (and sync) from the sheet's first
  // open rather than on every page load, then stay open (core useLatched).
  const searchedYet = useLatched(active);
  const searchGroup = (store$: { collection: string }) => syncedGroupId(store$, groupId, modules.enabled, searchedYet);
  const recipes$ = recipesStore$(searchGroup(recipesStore$));
  const checklists$ = checklistsStore$(searchGroup(checklistsStore$));
  const shopper$ = shopperWants$(searchGroup(shopperWants$));
  useReconnectSync(recipes$);
  useReconnectSync(checklists$);
  useReconnectSync(shopper$);
  const { writeRow: writeTask, patchRow: patchTask, softDeleteRow: softDeleteTask } = useStoreHelpers(tasks$, currentUserId);
  const { writeRow: writeGrocery, softDeleteRow: softDeleteGrocery } = useStoreHelpers(groceries$, currentUserId);
  const { writeRow: writeCost, patchRow: patchCost, softDeleteRow: softDeleteCost } = useStoreHelpers(costs$, currentUserId);
  const { writeRow: writeSetup, patchRow: patchSetup, softDeleteRow: softDeleteSetup } = useStoreHelpers(setup$, currentUserId);

  // Reads gated by `open`: when closed the selector never calls .get(), so the
  // store stays unsubscribed and doesn't sync. Opening the sheet re-runs these.
  const tasks = use$(() =>
    active ? Object.values(tasks$.get() ?? {}).filter((t): t is HouseholdTask => !!t && !t.deleted) : []
  );
  const groceries = use$(() =>
    active ? Object.values(groceries$.get() ?? {}).filter((g): g is GroceryItem => !!g && !g.deleted) : []
  );
  const costItemsList = use$(() =>
    active ? Object.values(costs$.get() ?? {}).filter((c): c is CostItem => !!c && !c.deleted) : []
  );
  const setupItemsList = use$(() =>
    active ? Object.values(setup$.get() ?? {}).filter((s): s is SetupItem => !!s && !s.deleted) : []
  );
  const recipesList = use$(() =>
    active ? Object.values(recipes$.get() ?? {}).filter((r): r is Recipe => !!r && !r.deleted) : []
  );
  const checklistsList = use$(() =>
    active ? Object.values(checklists$.get() ?? {}).filter((c): c is Checklist => !!c && !c.deleted) : []
  );
  const shopperList = use$(() =>
    active ? Object.values(shopper$.get() ?? {}).filter((w): w is ShopperWant => !!w && !w.deleted) : []
  );

  // Each module's rows come from its search source (core slots/search.ts).
  const { index: searchIndex, docsLoading } = useGlobalSearchIndex({
    // Empty groupId while closed skips the documents fetch entirely.
    groupId: open ? (groupId ?? "") : "",
    hiddenSections: hiddenOrOff,
    active,
  });

  // Setup stores back a setup hit's card (its store chip) and its editor.
  const setupOn = modules.feature("capture.setup");
  const wantSetupStores = !!groupId && setupOn && (open || setupModalOpen);
  useEffect(() => {
    if (!wantSetupStores || !groupId) return;
    listSetupStores(createClient(), groupId).then(setSetupStores).catch(() => {});
  }, [wantSetupStores, groupId]);
  const setupRooms = useMemo(
    () => Array.from(new Set(setupItemsList.map((i) => i.room).filter(Boolean))).sort() as string[],
    [setupItemsList]
  );

  // A row inside the results can navigate on its own (a task's checklist
  // chip, a grocery's recipe chip). Close the sheet when the route changes
  // under it; the tidy is suppressed so it can't revert that navigation.
  const openPathname = useRef<string | null>(null);
  useEffect(() => {
    if (!open) {
      openPathname.current = null;
      return;
    }
    if (openPathname.current === null) {
      openPathname.current = pathname;
      return;
    }
    if (pathname !== openPathname.current) {
      suppressNextSheetTidy();
      closeCapture();
    }
  }, [open, pathname, closeCapture]);

  const bumpBadge = () => window.dispatchEvent(new Event(HOUSEHOLD_TASKS_CHANGED_EVENT));
  const [busy, setBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState("Working…");
  const [error, setError] = useState<string | null>(null);

  const cameraInputRef = useRef<HTMLInputElement>(null);
  // An upload run is dropped once the sheet closes or starts another, so a
  // slow upload never pulls the person off a page they moved on to.
  const addRun = useRef(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const reset = useCallback(() => {
    addRun.current += 1;
    setStep("launcher");
    setQ("");
    setBusy(false);
    setError(null);
  }, []);

  // Reset whenever the sheet closes so it always reopens at step 1.
  useEffect(() => {
    if (!open) reset();
  }, [open, reset]);

  // ── Launcher openers (FLUX-174) ────────────────────────────────────────────
  // Opening a quick-add modal closes the launcher sheet; the modal is mounted at
  // shell level (below) so it stays up after the sheet's close animation.
  const openAddTask = (name = "") => {
    setEditingTask(undefined);
    setNewTaskTitle(name);
    setTaskModalOpen(true);
    closeCapture();
  };
  const openAddGrocery = (name = "") => {
    setEditingGrocery(undefined);
    setNewGroceryName(name);
    setGroceryModalOpen(true);
    closeCapture();
  };
  const openAddRecipe = () => {
    setRecipeMounted(true);
    setRecipeModalOpen(true);
    closeCapture();
  };
  const openAddCost = (name = "") => {
    setEditingCost(undefined);
    setNewCostName(name);
    setCostModalOpen(true);
    closeCapture();
  };
  const navigateTo = (href: string) => {
    suppressNextSheetTidy();
    closeCapture();
    router.push(href);
  };

  // One box: what's typed can also go to Rooftap as a quick ask.
  const canAsk = modules.feature("capture.ask") && isOnline;
  const asking = canAsk && looksLikeQuestion(q);
  const assistantUnread = useAssistantUnread();
  // Both open the pop-up chat over this page (the chat page if it isn't mounted).
  const askRooftap = (text: string) => {
    const ask = text.trim();
    if (!ask) return;
    if (!openAssistantPopup({ ask })) return navigateTo(`/assistant/new?kind=quick&ask=${encodeURIComponent(ask)}`);
    suppressNextSheetTidy();
    closeCapture();
  };
  const openChat = () => {
    if (!openAssistantPopup()) return navigateTo("/assistant/new?kind=quick");
    suppressNextSheetTidy();
    closeCapture();
  };

  // "Add '{query}' as…" — mirrors home/page.tsx handleAddAs, but if an item with
  // that exact name already exists (case-insensitive), open THAT item's edit
  // modal instead of a blank add-modal, so we never silently duplicate (FLUX-176).
  const handleAddAs = (type: "task" | "grocery" | "cost", name: string) => {
    const norm = name.trim().toLowerCase();
    if (type === "task") {
      const existing = tasks.find((t) => (t.title ?? '').trim().toLowerCase() === norm);
      if (existing) { setEditingTask(existing); setNewTaskTitle(""); setTaskModalOpen(true); closeCapture(); return; }
      openAddTask(name);
    } else if (type === "grocery") {
      const existing = groceries.find((g) => (g.name ?? '').trim().toLowerCase() === norm);
      if (existing) { setEditingGrocery(existing); setNewGroceryName(""); setGroceryModalOpen(true); closeCapture(); return; }
      openAddGrocery(name);
    } else {
      const existing = costItemsList.find((c) => (c.name ?? '').trim().toLowerCase() === norm);
      if (existing) { setEditingCost(existing); setNewCostName(""); setCostModalOpen(true); closeCapture(); return; }
      openAddCost(name);
    }
  };

  // A search hit's full editor (the row's "Edit details", or a plain hit's
  // tap). Each closes the launcher; the editor is mounted at shell level.
  const openTaskEdit = (t: HouseholdTask) => { setEditingTask(t); setNewTaskTitle(""); setTaskModalOpen(true); closeCapture(); };
  const openGroceryEdit = (g: GroceryItem) => { setEditingGrocery(g); setNewGroceryName(""); setGroceryModalOpen(true); closeCapture(); };
  const openCostEdit = (c: CostItem) => { setEditingCost(c); setNewCostName(""); setCostModalOpen(true); closeCapture(); };
  const openSetupEdit = (item: SetupItem) => { setEditingSetup(item); setSetupModalOpen(true); closeCapture(); };

  // Clicking a search hit: open the matching edit modal (tasks/groceries/costs)
  // or navigate to the item's section — same routing as the /home hub.
  // resolveGlobalHitAction is the single source of the nav-vs-modal decision
  // (also consumed by the mobile results view).
  const handleHitClick = (hit: GlobalHit) => {
    const action = resolveGlobalHitAction(hit);
    if (action.kind === "nav") {
      if (action.href) navigateTo(action.href);
      return;
    }
    switch (action.section) {
      case "tasks": {
        const t = tasks.find((x) => x.id === action.id);
        if (t) openTaskEdit(t);
        return;
      }
      case "groceries": {
        const g = groceries.find((x) => x.id === action.id);
        if (g) openGroceryEdit(g);
        return;
      }
      case "costs": {
        const c = costItemsList.find((x) => x.id === action.id);
        if (c) openCostEdit(c);
        return;
      }
    }
  };

  // Launcher tiles, gated by their owning section. Doc/Scan re-enters the existing
  // file-capture flow (zero behavior change); page-heavy flows navigate.
  const launcherActions: LauncherAction[] = [
    { key: "cost", label: "Cost", section: "costs", icon: Wallet, run: () => openAddCost() },
    { key: "doc", label: "Doc", section: "documents", icon: FileText, onlineOnly: true, run: () => setStep("source") },
    { key: "grocery", label: "Grocery", section: "groceries", icon: ShoppingCart, run: () => openAddGrocery() },
    { key: "todo", label: "To-do", section: "household", icon: ListChecks, run: () => openAddTask() },
    { key: "calendar", label: "Event", section: "calendar", icon: CalendarDays, run: () => navigateTo("/calendar?compose=event") },
    { key: "checklist", label: "Viewing checklist", section: "search", icon: ClipboardCheck, run: () => navigateTo("/checklist") },
    { key: "apartment", label: "Listing", section: "search", icon: Building2, onlineOnly: true, run: () => navigateTo("/apartment/new") },
    { key: "recipe", label: "Recipe", section: "recipes", icon: ChefHat, run: () => openAddRecipe() },
    { key: "new-checklist", label: "Checklist", section: "checklists", icon: ListTodo, run: () => navigateTo("/checklists/new") },
  ];
  const enabledActions = launcherActions.filter((a) => enabledSectionIds.has(a.section));
  const launcherCols = launcherColumns(enabledActions.length);

  // Add-as chips, gated the same way (only offer types whose section is enabled).
  const addAsChips = [
    { type: "task" as const, label: "To-do", section: "household", icon: ListChecks },
    { type: "grocery" as const, label: "Grocery", section: "groceries", icon: ShoppingCart },
    { type: "cost" as const, label: "Cost", section: "costs", icon: Wallet },
  ].filter((c) => enabledSectionIds.has(c.section));

  // Every file picked here is saved at once, with no questions (core
  // addNewFiles, HOUP-1057): the rules guesser names and files it, the Filed
  // card on Documents shows what it did, and the server reads it next.
  const addFiles = async (list: FileList | null) => {
    const all = Array.from(list ?? []);
    if (!groupId || all.length === 0) return;
    const valid = all.filter((f) => !validateDocumentFile(f));
    if (valid.length === 0) {
      setError(`That file can't be added (images or PDF, max ${DOCUMENT_MAX_LABEL}).`);
      return;
    }
    setError(null);
    setBusy(true);
    setBusyLabel(valid.length === 1 ? "Adding the file…" : `Adding ${valid.length} files…`);
    const run = ++addRun.current;
    // Opened over a folder on Documents, the files go into that folder (not My files, which is a view).
    const folderParam = pathname?.startsWith("/documents") ? new URLSearchParams(window.location.search).get("folder") : null;
    const folderId = folderParam && folderParam !== MY_FILES_VIEW ? folderParam : null;
    const { added, failed } = await addNewFiles({ api, supabase: createClient(), groupId, files: valid.map(fileUploadInput), folderId });
    for (const f of failed) toast.error(`${f.filename}: ${f.error}`);
    if (all.length > valid.length) toast.error(`${all.length - valid.length} file(s) skipped (images or PDF, max ${DOCUMENT_MAX_LABEL}).`);
    if (run !== addRun.current) {
      // The sheet closed meanwhile: say where the files went instead of moving the person.
      if (added.length) toast.success(added.length === 1 ? "Added to Documents" : `Added ${added.length} files to Documents`, { action: { label: "View", onClick: () => router.push("/documents") } });
      return;
    }
    setBusy(false);
    if (added.length === 0) return;
    if (pathname?.startsWith("/documents")) {
      suppressNextSheetTidy();
      closeCapture();
    } else navigateTo("/documents");
  };


  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <>
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent
        side="bottom"
        open={open}
        onOpenChange={setOpen}
        // Desktop (Hearth §13 "Desktop shell"): a card docked above the roof +
        // at the bottom right, like a messenger window, not a full-width sheet.
        className="pop-float-sheet rounded-t-2xl max-h-[88dvh] overflow-y-auto pb-[max(1rem,env(safe-area-inset-bottom))] md:inset-x-auto md:bottom-24 md:right-6 md:max-h-[min(78dvh,760px)] md:w-[440px] md:rounded-[28px] md:border md:pb-4 [view-transition-name:capture-dock]"
        style={
          keyboardInset > 0
            ? {
                // The floating Pop card (globals.css .pop-float-sheet) keeps its 10px gap above the keyboard too.
                bottom: `calc(${keyboardInset}px + var(--pop-float-gap, 0px))`,
                maxHeight: `calc(100dvh - ${keyboardInset}px - 1rem - var(--pop-float-gap, 0px))`,
              }
            : undefined
        }
      >
        {/* The Ask sheet's look (Hearth §13 "Ask sheet"): on the launcher the
            title and the field sit on a tinted band, and everything below is
            one group with hairlines (H4). */}
        <div className={cn(step === "launcher" && "border-b border-border bg-muted/40 pb-3")}>
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2">
            {step !== "launcher" && !busy && (
              <button
                onClick={() => setStep("launcher")}
                aria-label="Back"
                className="-ml-1 rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}
            {step === "launcher" ? "Add" : "Add a doc"}
          </SheetTitle>
          <SheetDescription>
            {step === "launcher"
              ? canAsk ? "Add anything, ask Rooftap, or search to jump to it." : "Add anything, or search to jump to it."
              : "Rooftap names it and files it. Fix anything after, on Documents."}
          </SheetDescription>
        </SheetHeader>

        {step === "launcher" && (
          <div className="relative mx-4">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                // A question goes to Rooftap on Enter; anything else waits for a pick.
                if (e.key === "Enter" && asking) {
                  e.preventDefault();
                  askRooftap(q);
                }
              }}
              placeholder={canAsk ? "Add or ask anything" : "Search or add…"}
              aria-label={canAsk ? "Add or ask anything" : "Search or add"}
              enterKeyHint={asking ? "send" : undefined}
              className="w-full rounded-full border border-border bg-card py-2.5 pl-9 pr-3 text-sm outline-none focus:border-ring"
            />
          </div>
        )}
        </div>

        <div className="px-4 pb-2">
          {step === "launcher" ? (
            // ── Quick-add launcher (FLUX-174) — opens even offline ──────────────
            <div className="space-y-3 pt-3">
              {q.trim() ? (
                <div className="space-y-3">
                  {/* Add-as chips pinned ABOVE results so the keyboard can't hide
                      the primary add actions (FLUX-176 point 2). */}
                  {/* HOUP-443: hand the text to the assistant as a quick ask.
                      When it reads as a question it leads, in the assistant's
                      tile hue, and Enter sends it (one box: add or ask). */}
                  {canAsk && (
                    <ListGroup>
                      <ListItem asChild>
                        <button type="button" onClick={() => askRooftap(q)} className="w-full items-center text-left hover:bg-muted/60">
                          <ListItemLeading className="mt-0">
                            <RooftapTile size="sm" />
                          </ListItemLeading>
                          <ListItemContent>
                            <ListItemTitle>Ask Rooftap</ListItemTitle>
                            <ListItemMeta className="truncate">“{q.trim()}”</ListItemMeta>
                          </ListItemContent>
                          {asking && (
                            <ListItemTrailing>
                              <kbd className="hidden shrink-0 rounded-md border border-border px-1.5 py-0.5 font-sans text-[11px] text-muted-foreground md:inline">
                                Enter
                              </kbd>
                            </ListItemTrailing>
                          )}
                        </button>
                      </ListItem>
                    </ListGroup>
                  )}

                  {addAsChips.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="px-1 text-micro-label uppercase text-muted-foreground">Add as</p>
                      <ListGroup>
                        {addAsChips.map((c) => (
                          <ListItem key={c.type} asChild>
                            <button
                              type="button"
                              onClick={() => handleAddAs(c.type, q.trim())}
                              aria-label={`Add ${q.trim()} as ${c.label}`}
                              className="w-full items-center text-left hover:bg-muted/60"
                            >
                              <ListItemLeading className="mt-0">
                                <LeadingTile sectionId={c.section} Icon={c.icon} size="sm" />
                              </ListItemLeading>
                              <ListItemContent>
                                <ListItemTitle>{c.label}</ListItemTitle>
                              </ListItemContent>
                              <ListItemTrailing>
                                <Plus className="size-4 text-muted-foreground" />
                              </ListItemTrailing>
                            </button>
                          </ListItem>
                        ))}
                      </ListGroup>
                    </div>
                  )}

                  {/* At most 3 results (FLUX-176 point 1) in a bounded scroll region
                      (point 3), each as its section's real line item: a to-do
                      swipes, ticks and holds exactly as on /tasks. */}
                  {groupId && (
                    <CaptureSearchResults
                      index={searchIndex}
                      query={q}
                      docsLoading={docsLoading}
                      groupId={groupId}
                      currentUserId={currentUserId}
                      groupMembers={groupMembers}
                      memberProfiles={memberProfiles}
                      tasks={tasks}
                      groceries={groceries}
                      costItems={costItemsList}
                      setupItems={setupItemsList}
                      recipes={recipesList}
                      shopperWants={shopperList}
                      checklists={checklistsList}
                      setupStores={setupStores}
                      onSetupStoreCreated={(store) => setSetupStores((prev) => [...prev, store])}
                      customAisles={groceryAux.customAisles}
                      libraryPriceFor={groceryAux.priceFor}
                      writeTask={writeTask}
                      patchTask={patchTask}
                      softDeleteTask={softDeleteTask}
                      writeGrocery={writeGrocery}
                      softDeleteGrocery={softDeleteGrocery}
                      patchCost={patchCost}
                      softDeleteCost={softDeleteCost}
                      patchSetup={patchSetup}
                      softDeleteSetup={softDeleteSetup}
                      onEditTask={openTaskEdit}
                      onEditGrocery={openGroceryEdit}
                      onEditCost={openCostEdit}
                      onEditSetup={openSetupEdit}
                      onBeforeNavigate={() => {
                        suppressNextSheetTidy();
                        closeCapture();
                      }}
                      onHitClick={handleHitClick}
                    />
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                {/* The chat, one tap from the + (holding or swiping up the mobile + opens it directly). */}
                {canAsk && (
                  <ListGroup>
                    <ListItem asChild>
                      <button
                        type="button"
                        onClick={openChat}
                        aria-label={assistantUnread > 0 ? "Chat with Rooftap, new answer waiting" : "Chat with Rooftap"}
                        data-hue={sectionHue("assistant")}
                        className="w-full items-center text-left hover:bg-muted/60"
                      >
                        <ListItemLeading className="mt-0">
                          <RooftapTile size="sm" />
                        </ListItemLeading>
                        <ListItemContent>
                          <ListItemTitle>Chat with Rooftap</ListItemTitle>
                          <ListItemMeta>{assistantUnread > 0 ? "A new answer is waiting" : <><span className="md:hidden">Hold + to jump in</span><span className="hidden md:inline">Plans, lists and changes across the house</span></>}</ListItemMeta>
                        </ListItemContent>
                        <ListItemTrailing className="flex items-center gap-2">
                          {assistantUnread > 0 && <span aria-hidden className="size-2 rounded-full bg-[var(--hue-glow)]" />}
                          <ChevronRight className="size-4 text-muted-foreground" />
                        </ListItemTrailing>
                      </button>
                    </ListItem>
                  </ListGroup>
                )}
                <p className="px-1 text-micro-label uppercase text-muted-foreground">Add</p>
                {/* One group, hairlines between the cells (H4): four across, or
                    three when that fills the rows. */}
                <div className={cn("grid gap-px overflow-hidden rounded-3xl border border-border/60 bg-border shadow-[var(--card-shadow)]", launcherCols === 3 ? "grid-cols-3" : "grid-cols-4")}>
                                  {enabledActions.map((a) => {
                    const current = a.key === currentLauncherActionKey;
                    return (
                      <button
                        key={a.key}
                        data-hue={sectionHue(a.section)}
                        onClick={a.run}
                        disabled={a.onlineOnly && !isOnline}
                        aria-current={current ? "page" : undefined}
                        title={
                          current
                            ? "On this page"
                            : a.onlineOnly && !isOnline
                              ? "Needs a connection"
                              : undefined
                        }
                        // Hearth v2: each cell leads with its section's hue tile,
                        // matching the tab bar; the page you're on is marked in
                        // that same hue (not --primary, which stays interactive).
                        className="relative flex flex-col items-center justify-start gap-1.5 bg-card px-1 py-3 text-center transition hover:bg-muted/60 disabled:pointer-events-none disabled:opacity-40"
                      >
                        {current && (
                          <span
                            aria-hidden
                            className="absolute right-1.5 top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-[var(--hue-glyph)] text-background shadow-sm"
                          >
                            <Check className="h-2.5 w-2.5" strokeWidth={3} />
                          </span>
                        )}
                        <LeadingTile sectionId={a.section} Icon={a.icon} size="md" />
                        <span className={cn("text-xs font-medium leading-tight", current && "font-semibold text-[var(--hue-glyph)]")}>{a.label}</span>
                      </button>
                    );
                  })}
                  {Array.from({ length: (launcherCols - (enabledActions.length % launcherCols)) % launcherCols }, (_, i) => (
                    <span key={`pad${i}`} aria-hidden className="bg-card" />
                  ))}
                </div>
                </div>
              )}
            </div>
          ) : !isOnline ? (
            <p className="rounded-lg border border-border bg-muted/50 px-3 py-4 text-center text-sm text-muted-foreground">
              You&apos;re offline. Capture needs a connection to upload. Try again once you&apos;re back online.
            </p>
          ) : busy ? (
            <div className="flex flex-col items-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin" />
              {busyLabel}
            </div>
          ) : step === "source" ? (
            <div className="grid grid-cols-2 gap-2.5">
              <button
                onClick={() => fileInputRef.current?.click()}
                className="flex flex-col items-center justify-center gap-2 rounded-xl border border-border bg-card px-3 py-6 text-sm font-medium hover:bg-muted/60 active:scale-[0.99] transition"
              >
                <Upload className="h-6 w-6 text-primary" />
                Upload a file
              </button>
              <button
                onClick={() => cameraInputRef.current?.click()}
                className="flex flex-col items-center justify-center gap-2 rounded-xl border border-border bg-card px-3 py-6 text-sm font-medium hover:bg-muted/60 active:scale-[0.99] transition"
              >
                <Camera className="h-6 w-6 text-primary" />
                Scan or take a photo
              </button>
            </div>
          ) : null}

          {error && <p className="mt-3 text-xs text-destructive">{error}</p>}
        </div>

        {/* Hidden file inputs — camera uses the rear camera on mobile. */}
        <input
          ref={cameraInputRef}
          type="file"
          accept={DOCUMENT_ACCEPT_ATTR}
          capture="environment"
          className="hidden"
          onChange={(e) => { void addFiles(e.target.files); e.target.value = ""; }}
        />
        <input
          ref={fileInputRef}
          type="file"
          accept={DOCUMENT_ACCEPT_ATTR}
          multiple
          className="hidden"
          onChange={(e) => { void addFiles(e.target.files); e.target.value = ""; }}
        />
      </SheetContent>
    </Sheet>

    {/* Shell-mounted quick-add modals (FLUX-174) — opened from the launcher on
        any page. `key` resets internal form state per new prefill / edited item,
        mirroring home/page.tsx. Writes go through the offline-first Legend store. */}
    {groupId && (
      <>
        <HouseholdTaskModal
          key={editingTask?.id ?? `new-task-${newTaskTitle}`}
          isOpen={taskModalOpen}
          task={editingTask}
          groupId={groupId}
          defaultTitle={newTaskTitle || undefined}
          onClose={() => { setTaskModalOpen(false); setEditingTask(undefined); setNewTaskTitle(""); }}
          onSave={(task) => { const isNew = !editingTask; if (isNew) noteJustAdded(task.id); writeTask(task); setTaskModalOpen(false); setEditingTask(undefined); setNewTaskTitle(""); bumpBadge(); if (isNew) toastItemAdded(task.title, () => { setEditingTask(task); setTaskModalOpen(true); }); }}
          onDelete={(taskId) => { softDeleteTask(taskId); setTaskModalOpen(false); setEditingTask(undefined); setNewTaskTitle(""); bumpBadge(); }}
        />
        <GroceryItemModal
          key={editingGrocery?.id ?? `new-grocery-${newGroceryName}`}
          isOpen={groceryModalOpen}
          item={editingGrocery}
          groupId={groupId}
          defaultName={newGroceryName || undefined}
          onClose={() => { setGroceryModalOpen(false); setEditingGrocery(undefined); setNewGroceryName(""); }}
          onSave={(item) => { const isNew = !editingGrocery; writeGrocery(item); setGroceryModalOpen(false); setEditingGrocery(undefined); setNewGroceryName(""); if (isNew) toastItemAdded(item.name, () => { setEditingGrocery(item); setGroceryModalOpen(true); }); }}
        />
        {recipeMounted && (
          <NewRecipeSheet
            isOpen={recipeModalOpen}
            onClose={() => setRecipeModalOpen(false)}
            groupId={groupId}
            currentUserId={currentUserId}
            onSaved={(recipe) =>
              toast.success(`Added ${recipe.title.trim() || "recipe"}`, {
                duration: 5000,
                action: { label: "Open", onClick: () => router.push(`/recipes/${recipe.id}`) },
              })
            }
          />
        )}
        <SetupItemModal
          key={editingSetup?.id ?? "new-setup"}
          isOpen={setupModalOpen}
          item={editingSetup}
          groupId={groupId}
          existingRooms={setupRooms}
          stores={setupStores}
          onStoreCreated={(store) => setSetupStores((prev) => [...prev, store])}
          onClose={() => { setSetupModalOpen(false); setEditingSetup(undefined); }}
          onSave={(item) => { writeSetup(item); setSetupModalOpen(false); setEditingSetup(undefined); }}
          onDelete={(itemId) => { softDeleteSetup(itemId); setSetupModalOpen(false); setEditingSetup(undefined); }}
        />
        <CostModal
          key={editingCost?.id ?? `new-cost-${newCostName}`}
          isOpen={costModalOpen}
          item={editingCost}
          groupId={groupId}
          defaultName={newCostName || undefined}
          onClose={() => { setCostModalOpen(false); setEditingCost(undefined); setNewCostName(""); }}
          onSave={(item) => { const isNew = !editingCost; writeCost(item); setCostModalOpen(false); setEditingCost(undefined); setNewCostName(""); if (isNew) toastItemAdded(item.name, () => { setEditingCost(item); setCostModalOpen(true); }); }}
        />
      </>
    )}
    </>
  );
}
