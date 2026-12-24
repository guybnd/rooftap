'use client';

import {
  reportError,
  type FiledChipKind,
  type SegmentOption,
  useDocumentFiling,
  useDropStrip,
  useTidy,
  askAssistant,
  useDocumentLinks,
  documentName,
  useGroupTableRefetch,
  groupDocumentsByCost,
  documentExpiryCounts,
  folderBreadcrumb,
  TYPE_FILTERS,
  PRESETS,
  sameSet,
  useDocumentListView,
  MY_FILES_VIEW,
  addNewFiles,
  documents$,
  useFiledCard,
  useDocumentsPage,
  useRows,
  useReconnectSync,
  useStoreDrawable,
  useModules,
  documentLinkHref,
} from '@homeup/core';
// FLUX-105 + FLUX-106: the documents store browse view, now showing a UNIFIED
// list — store documents (full controls: open, rename, delete, link management)
// plus legacy files (cost_documents / warranty_files / grocery receipts) surfaced
// read-only via read-merge, deduped by storage path. So every file in the group
// is visible here regardless of which surface uploaded it.

import { Suspense, useState, useEffect, useMemo, useRef } from 'react';
import { useDataCache } from '@/lib/data-cache';
import { createClient } from '@/lib/supabase/client';
import { api } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { useMediaQuery, useWideLayout } from '@/lib/desktop-layout';
import { docTypeLabel, fileUploadInput, DOCUMENT_ACCEPT_ATTR, type UnifiedDocument } from '@/lib/documents';
import { DocumentsSectionLabel, FolderPath, NewFolderButton } from '@/components/documents/folder-browser';
import { EmptyState } from '@/components/ui/empty-state';
import { useCapture } from '@/components/capture/capture-context';
import { commit as hapticCommit, warn as hapticWarn } from '@/lib/haptics';
import { FolderMoveSheet } from '@/components/documents/folder-move-sheet';
import { FiledCard } from '@/components/documents/filed-card';
import { DocumentCalendarFlow } from '@/components/documents/document-calendar-flow';
import { FolderDeleteSheet } from '@/components/documents/folder-delete-sheet';
import { Button } from '@/components/ui/button';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { assistantApi } from '@/lib/assistant-client';
import { useRouter, useSearchParams } from 'next/navigation';
import { useOpenLink } from '@/lib/use-open-link';
import { toast } from '@/lib/toast';
import { useFileDropTarget } from '@/components/documents/file-drop-host';
import { CarryArea, carryRest, flyInto, flyBackOut, LASSO_AREA, useRowsClose } from '@/components/ui/carry';
import { ListGroup } from '@/components/ui/list-item';
import { HeroLede } from '@/components/ui/hero-lede';
import { PageHead } from '@/components/ui/page-head';
import { FloatingBar } from '@/components/ui/floating-bar';
import { SectionSearchBar } from '@/components/section-search-bar';
import { SegmentedControl } from '@/components/ui/segmented-control';
import {
  ArrowDown,
  ChevronDown,
  ChevronRight,
  FileText,
  FolderInput,
  FolderOpen,
  Loader2,
  Lock,
  MousePointerClick,
  SearchX,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "@/components/ui/icons";
import { DocumentCard, DOC_TABLE_COLUMNS } from './document-card';
import { shareDroppedDocument } from '@/components/documents/use-document-actions';
import { useFileDrag } from '@/components/documents/use-file-drag';
import { FolderActionsButton, FolderCards } from '@/components/documents/folder-cards';
import { FolderLookSheet } from '@/components/documents/folder-look-sheet';
import { PinnedFiles } from '@/components/documents/pinned-files';
import { TidyFileSheet, TidyListSheet } from '@/components/documents/tidy-sheets';
import { AskRow } from '@/components/ui/ask-row';
import { PickChip } from '@/components/ui/pick-chip';
import { FolderTree, type ExplorerView } from '@/components/documents/folder-tree';
import { DocumentInspector } from '@/components/documents/document-inspector';
import { FirstSteps } from '@/components/first-steps';
import { useFirstUseHint } from '@/hooks/use-first-use-hint';
const EXPIRY_OPTIONS: SegmentOption<'all' | 'soon' | 'expired'>[] = [
  { value: 'all', label: 'All' },
  { value: 'soon', label: 'Expiring' },
  { value: 'expired', label: 'Expired' },
];

// Filter controls reach a 44px touch target on phones (F), compact on desktop.
const CONTROL_H = 'h-11 sm:h-9';

// A filter chip: ~32px to the eye, padded to a 44px hit area on phones.
function FilterChip({
  active,
  onClick,
  children,
  ...rest
}: { active: boolean; onClick: () => void; children: React.ReactNode } & Omit<
  React.ButtonHTMLAttributes<HTMLButtonElement>,
  'onClick' | 'children'
>) {
  return (
    <button type="button" onClick={onClick} aria-pressed={active} className="group shrink-0 py-1.5 sm:py-0.5" {...rest}>
      <span
        className={cn(
          'inline-flex h-8 items-center gap-1 rounded-full px-3 text-xs font-medium transition-colors',
          active
            ? 'bg-primary text-primary-foreground'
            : 'bg-muted/70 text-muted-foreground group-hover:text-foreground'
        )}
      >
        {children}
      </span>
    </button>
  );
}

// useSearchParams needs a Suspense boundary for the static build.
export default function DocumentsPage() {
  return (
    <Suspense fallback={null}>
      <DocumentsView />
    </Suspense>
  );
}

function DocumentsView() {
  const { group, memberProfiles, currentUserId, loading: cacheLoading } = useDataCache();
  const groupId = group?.id ?? null;
  // The drag-and-drop how-to shows on a first visit; the empty states keep their own.
  const showDropHint = useFirstUseHint('documents-drop');

  // FLUX-150 slice 7: native `documents`-table rows come from the Legend
  // store (offline-first); the legacy cost_documents/grocery-receipt merge
  // below is untouched and still reads Supabase directly.
  useReconnectSync(documents$(groupId));
  // Drawable once the copy saved on this device loads, not only after the
  // server pull (HOUP-968).
  const storeLoaded = useStoreDrawable(documents$(groupId));
  // useRows hands back the same array, and the same row objects, until a row
  // changes, so an unchanged file keeps its row (HOUP-968, HOUP-1042).
  const nativeDocs = useRows(documents$(groupId));

  const router = useRouter();

  // Modules: bill links, cost grouping and legacy bill files need documents and
  // costs; legacy grocery receipts need documents and groceries; "Open reminder"
  // needs household and documents (module-features.ts).
  const modules = useModules();
  // "Add to calendar" on a document links it to an event or makes one from it.
  const calendarOn = modules.feature('calendar.event-documents');
  const [calendarDoc, setCalendarDoc] = useState<UnifiedDocument | null>(null);
  const costsOn = modules.feature('documents.costs');
  const groceriesOn = modules.feature('documents.groceries');
  const reminderLinkOn = modules.feature('tasks.from-document');
  // HOUP-851: "Just me" files need a server with 20261211150000_just_me_files.
  const justMeOn = modules.server('documents.just-me');

  // The legacy files, links, cost lines, reminders and folders: core's one
  // reader for both apps, which starts from the last answer and draws again
  // only when the server's differs (HOUP-1042). The store's own files draw
  // at once and are never read again because a store row changed.
  const page = useDocumentsPage({
    groupId,
    userId: currentUserId,
    storeRows: nativeDocs,
    storeReady: storeLoaded,
    getClient: createClient,
    costs: costsOn,
    groceries: groceriesOn,
    onError: (e) => reportError('Documents load failed:', e),
  });
  const { docs, links, costItems, reminderByDoc, tags, folders, loading, load } = page;
  // The open folder lives in the URL, so browser and Android back climb out
  // one folder at a time instead of leaving the section, and a folder can be
  // linked. An id that isn't a folder (deleted, another group's) reads as
  // the top level once folders have loaded.
  const searchParams = useSearchParams();
  const folderParam = searchParams.get('folder');
  const folderId =
    folderParam && (loading || (justMeOn && folderParam === MY_FILES_VIEW) || folders.some((f) => f.id === folderParam)) ? folderParam : null;
  // Search, filters and sort, and the folders and sections they leave
  // (shared with mobile's documents screen).
  const view = useDocumentListView(docs, folders, folderId, currentUserId);
  const {
    categoryFilters,
    setCategoryFilters,
    toggleCategory,
    expiryFilter,
    setExpiryFilter,
    tagFilters,
    setTagFilters,
    toggleTagFilter,
    sort,
    setSort,
    search,
    setSearch,
    setTypesExpanded,
    typesOpen,
    clearAllFilters,
    browsing,
    childFolders,
    sortedDocs,
    sections,
    openFolder,
    ledeDocs,
    expiryCounts,
    myFiles,
    inMyFiles,
  } = view;
  // "My files" leads the folders at the top level while you have a Just me file (HOUP-851).
  const myFilesRow = justMeOn && browsing && folderId === null && myFiles.length > 0;
  const setFolderId = (id: string | null, opts?: { replace?: boolean }) => {
    const href = id ? `/documents?folder=${encodeURIComponent(id)}` : '/documents';
    if (opts?.replace) router.replace(href, { scroll: false });
    else router.push(href, { scroll: false });
  };
  // Folders, moves, select mode, deletes and Just me (shared with mobile's documents screen).
  const rows = useRowsClose();
  const filing = useDocumentFiling({
    groupId,
    userId: currentUserId,
    getClient: createClient,
    page,
    view,
    folderId,
    leaveFolder: () => setFolderId(null, { replace: true }),
    justMe: justMeOn,
    feel: { commit: hapticCommit, warn: hapticWarn },
    receiveMs: 450,
    beforeReflow: rows.before,
    flight: { out: flyInto, rest: carryRest, back: flyBackOut },
  });
  const { newFolder, editFolder, askDeleteFolder, startMove, startMoveFolder, leavingKey, receivingFolderId, newFolderId, folderToShow, select } = filing;
  const strip = useDropStrip({ page, filing, getClient: createClient, remind: reminderLinkOn, share: shareDroppedDocument });
  // The file that is open, by list key: in the wide explorer's preview pane, else in a sheet.
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const drag = useFileDrag({ docs, folders, myFiles, filing, strip, openKey: activeKey, onOpen: setActiveKey, onOpenFolder: (id) => (wide ? openInTree : setFolderId)(id) });
  // Tidy (HOUP-1133): the chip over the files, and the list of what it changed.
  const tidy = useTidy({ api, getClient: createClient, groupId, rows: nativeDocs, folders, folderId, filing });
  const [tidyingId, setTidyingId] = useState<string | null>(null);
  const tidyChip = tidy.chip && browsing ? (
    <PickChip Icon={tidy.chip.running ? X : Sparkles} label={tidy.chip.label} hint={tidy.chip.hint} onClick={tidy.chip.press} />
  ) : null;
  // Sends what is typed in the search to the Assistant (Guy's pick ask A); off with the Assistant.
  const ask = modules.feature('documents.tell') ? <AskRow text={search} onAsk={(text) => askAssistant((href) => router.push(href), { ask: text })} onClear={() => setSearch('')} /> : null;
  const searchHint = ask ? 'Search or ask Rooftap' : null;
  const { linksByDoc, costIdByKey, costNames } = useDocumentLinks(page);

  const wide = useWideLayout();
  // A search hit opens its file, in the folder it sits in.
  useOpenLink('open', setActiveKey, (key) => docs.some((d) => d.key === key));
  // The pane needs the wide layout at Tailwind's xl; narrower, the picked
  // file opens in a sheet instead (the phone's file sheet).
  const paneOpen = useMediaQuery('(min-width: 1280px)') && wide;
  // Live-refresh when document LINKS change in this group (FLUX-120). The
  // store's own rows repaint by themselves (useRows), so only the
  // `document_links` table needs a realtime-triggered read.
  useGroupTableRefetch({ table: 'document_links', groupId, refetch: () => load() });

  // Escape ends select mode, the way back does on Android. While the move
  // sheet is up, Escape is the sheet's.
  useEffect(() => {
    if (!select.on || select.moveOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) select.exit();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [select.on, select.moveOpen, select.exit]);

  // The store's files draw before the first load lands; with none to draw,
  // the spinner holds, since legacy files may still be on the way.
  const listLoading = cacheLoading || !storeLoaded || (loading && docs.length === 0);

  const { openCapture } = useCapture();
  // Docs sharing a cost sit next to each other (groupDocumentsByCost); the order is
  // the pairing, so no coloured rail marks it (retired, §3).
  const renderCard = (doc: UnifiedDocument, layout: 'list' | 'table' | 'pin' = wide ? 'table' : 'list') => (
    <DocumentCard
      key={doc.key}
      doc={doc}
      docLinks={doc.storeId ? (linksByDoc.get(doc.storeId) ?? []) : []}
      costItems={costItems}
      costNames={costNames}
      memberProfiles={memberProfiles}
      reminderTaskId={doc.storeId ? (reminderByDoc[doc.storeId] ?? null) : null}
      onOpenReminder={reminderLinkOn ? (taskId) => router.push(`/tasks?focus=${taskId}`) : null}
      onOpenLink={(link) => router.push(documentLinkHref(link))}
      onToggleTag={toggleTagFilter}
      onMoveToFolder={(storeId) =>
        startMove({ kind: 'document', id: storeId, from: doc.folderId ?? null, name: documentName(doc) })
      }
      onAddToCalendar={calendarOn ? () => setCalendarDoc(doc) : undefined}
      onTidy={tidy.on ? setTidyingId : undefined}
      pin={filing.pinOf(doc)}
      renaming={!!doc.storeId && tidy.renamingId === doc.storeId}
      jumping={strip.jumping.has(doc.key)}
      motion={leavingKey === doc.key ? 'leaving' : 'idle'}
      onChanged={load}
      onDelete={() => filing.dropDocuments([doc])}
      onSelect={() => select.start(doc)}
      selecting={select.on}
      selected={select.keys.has(doc.key)}
      onToggleSelect={() => select.toggle(doc)}
      // A tap picks the file: the wide explorer shows it in its preview
      // pane, anywhere narrower in the file sheet. A double-click opens it.
      onActivate={() => setActiveKey(doc.key)}
      active={paneOpen && activeKey === doc.key}
      layout={layout}
    />
  );

  // ── The wide explorer (Hearth §13.7 "Desktop shell"): folder tree, file
  // table and preview pane. Phones and the classic layout keep the list.
  const activeDoc = activeKey ? (docs.find((d) => d.key === activeKey) ?? null) : null;
  const explorerView: ExplorerView =
    expiryFilter !== 'all' && search.trim() === '' && categoryFilters.size === 0 && tagFilters.length === 0
      ? expiryFilter
      : 'folder';
  const allExpiry = useMemo(() => documentExpiryCounts(docs), [docs]);

  const openInTree = (id: string | null) => {
    clearAllFilters();
    setFolderId(id);
  };
  const showView = (view: 'soon' | 'expired') => {
    clearAllFilters();
    setExpiryFilter(view);
  };

  // Files picked or dropped from the computer go straight into the open
  // folder, filed by the rules guesser (core newFileFields, HOUP-1053): the
  // file name, the household's earlier files and its folders. Then the
  // server reads each one and refiles it by its contents (core readNewFile).
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(0);
  const into = explorerView === 'folder' && !search.trim() && folderId !== MY_FILES_VIEW ? folderId : null;
  const uploadFiles = async (files: File[]) => {
    if (!groupId || files.length === 0) return;
    setUploading((n) => n + files.length);
    // A file dropped on My files is filed as Just me (HOUP-851).
    const justMe = justMeOn && folderId === MY_FILES_VIEW;
    // The one way a file is added (core addNewFiles): saved at once, shown on
    // the Filed card, then read by the server and filed by what it says.
    const { added, failed: lost } = await addNewFiles({ api, supabase: createClient(), groupId, files: files.map(fileUploadInput), folderId: into, justMe, history: docs, folders, onEach: () => setUploading((n) => n - 1) });
    for (const f of lost) toast.error(`${f.filename}: ${f.error}`);
    const failed = files.length - added.length;
    if (files.length - failed > 0) hapticCommit();
    await load();
  };
  // HOUP-1055: the Filed card over the list, for the files just added.
  const filedSupabase = useMemo(() => createClient(), []);
  // HOUP-1056: with the Assistant on, the card has the Tell line and link suggestions.
  const filedCard = useFiledCard({ supabase: filedSupabase, api, onFailed: toast.error, groupId, userId: currentUserId, folders, assistant: modules.feature('documents.tell') ? assistantApi : null });
  const onFiledChip = (docId: string, kind: FiledChipKind) => {
    const doc = docs.find((d) => d.storeId === docId);
    if (!doc) return;
    if (kind === 'folder') startMove({ kind: 'document', id: docId, from: doc.folderId ?? null, name: documentName(doc) });
    else setActiveKey(doc.key);
  };
  const filed = <FiledCard card={filedCard} onChip={onFiledChip} />;
  // A file dropped anywhere on the page goes where Add files puts it (the app shell's FileDropHost).
  useFileDropTarget(justMeOn && folderId === MY_FILES_VIEW ? 'My files' : (into && openFolder?.name) || 'Documents', (files) => void uploadFiles(files));

  // The column headers sort the table: name A to Z, soonest expiry, newest.
  const sortHeader = (by: typeof sort, label: string, className?: string) => (
    <button
      type="button"
      onClick={() => setSort(by)}
      aria-sort={sort === by ? (by === 'recent' ? 'descending' : 'ascending') : undefined}
      className={cn('flex items-center gap-1 text-left transition-colors hover:text-foreground', sort === by && 'text-foreground', className)}
    >
      {label}
      {sort === by && <ArrowDown className="h-3 w-3" />}
    </button>
  );

  const inspector = (activeDoc: UnifiedDocument) => (
    <DocumentInspector
      key={activeDoc.key}
      doc={activeDoc}
      docLinks={activeDoc.storeId ? (linksByDoc.get(activeDoc.storeId) ?? []) : []}
      costItems={costItems}
      costNames={costNames}
      folders={folders}
      memberProfiles={memberProfiles}
      reminderTaskId={activeDoc.storeId ? (reminderByDoc[activeDoc.storeId] ?? null) : null}
      onOpenReminder={reminderLinkOn ? (taskId) => router.push(`/tasks?focus=${taskId}`) : null}
      onOpenLink={(link) => router.push(documentLinkHref(link))}
      onToggleTag={toggleTagFilter}
      onMoveToFolder={(storeId) => {
        // The file sheet steps aside for the move sheet; the pane stays.
        if (!paneOpen) setActiveKey(null);
        startMove({ kind: 'document', id: storeId, from: activeDoc.folderId ?? null, name: documentName(activeDoc) });
      }}
      onTidy={
        tidy.on
          ? (id) => {
              // The file sheet steps aside for the Tidy sheet; the pane stays.
              if (!paneOpen) setActiveKey(null);
              setTidyingId(id);
            }
          : undefined
      }
      onChanged={load}
      onClose={() => setActiveKey(null)}
      justMe={filing.justMeSwitch(activeDoc)}
    />
  );

  const pinnedFiles = <PinnedFiles files={view.pinned} render={(doc) => renderCard(doc, 'pin')} />;

  const folderGrid = (wideGrid: boolean) => (
    <FolderCards
      // "Show all" is for the level it was clicked on.
      key={folderId ?? 'top'}
      wide={wideGrid}
      shown={childFolders}
      folders={folders}
      documents={docs}
      myFiles={myFilesRow ? myFiles.length : 0}
      leavingKey={leavingKey}
      receivingId={receivingFolderId}
      newFolderId={newFolderId}
      folderToShow={folderToShow}
      onOpen={wideGrid ? openInTree : setFolderId}
      onEdit={editFolder}
      onMove={startMoveFolder}
      onDelete={askDeleteFolder}
    />
  );

  const folderActions = openFolder && (
    <FolderActionsButton folder={openFolder} onEdit={editFolder} onMove={startMoveFolder} onDelete={askDeleteFolder} />
  );

  const overlays = (
    <>
      {/* Narrower than the explorer's pane, the picked file opens in a sheet. */}
      <BottomSheet open={!paneOpen && !!activeDoc} onOpenChange={(open) => !open && setActiveKey(null)} className="max-h-[88dvh]">
        {activeDoc && inspector(activeDoc)}
      </BottomSheet>
      <FolderMoveSheet {...filing.moveSheet} />
      <FolderMoveSheet {...filing.bulkMoveSheet} />

      {calendarOn && <DocumentCalendarFlow doc={calendarDoc} onClose={() => setCalendarDoc(null)} onLinked={() => void load()} />}

      <FolderDeleteSheet {...filing.deleteFolderSheet} />
      <FolderLookSheet {...filing.folderSheet} />
      <TidyListSheet list={tidy.list} />
      <TidyFileSheet
        doc={tidyingId ? (nativeDocs.find((d) => d.id === tidyingId) ?? null) : null}
        onClose={() => setTidyingId(null)}
        api={api}
        getClient={createClient}
        folders={folders}
        filing={filing}
        tagSuggestions={tags}
      />

      {select.on && (
        <FloatingBar
          role="toolbar"
          aria-label="Selected documents"
          className="flex w-[calc(100vw-2rem)] max-w-md items-center gap-2 rounded-2xl border border-border bg-popover py-2 pl-4 pr-2 shadow-xl shadow-black/40"
        >
          <span className="min-w-0 flex-1 truncate text-sm font-medium tabular-nums text-foreground" aria-live="polite">
            {select.label}
          </span>
          <Button size="sm" variant="outline" disabled={select.keys.size === 0} onClick={select.openMove}>
            <FolderInput className="h-3.5 w-3.5" />
            Move
          </Button>
          {/* E4: destructive is danger text, never a fill. */}
          <Button
            size="sm"
            variant="outline"
            disabled={select.keys.size === 0}
            onClick={() => void select.removeAll()}
            className="text-destructive hover:text-destructive"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete
          </Button>
          <button
            type="button"
            onClick={select.exit}
            aria-label="Stop selecting"
            className="flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </FloatingBar>
      )}
    </>
  );

  // The type filter as one select: every type, the presets first.
  const typeValue =
    categoryFilters.size === 0
      ? ''
      : (PRESETS.find((p) => sameSet(categoryFilters, p.types))?.label ?? (categoryFilters.size === 1 ? [...categoryFilters][0] : 'custom'));
  const pickType = (value: string) => {
    if (!value) return setCategoryFilters(new Set());
    const preset = PRESETS.find((p) => p.label === value);
    setCategoryFilters(new Set(preset ? preset.types : [value as (typeof TYPE_FILTERS)[number]]));
  };
  const crumbs = explorerView === 'folder' && browsing ? folderBreadcrumb(folders, folderId) : [];
  const tableDocs = groupDocumentsByCost(sortedDocs, costIdByKey);
  const filtered = !browsing;
  const heroValue = explorerView === 'folder' && browsing ? ledeDocs.length : sortedDocs.length;
  const heroLabel =
    explorerView === 'soon'
      ? 'expiring soon'
      : explorerView === 'expired'
        ? 'expired'
        : filtered
          ? heroValue === 1 ? 'match' : 'matches'
          : openFolder
            ? `in ${openFolder.name}`
            : heroValue === 1 ? 'file' : 'files';

  const explorer = () => (
    <div className={cn('mx-auto grid max-w-[1680px] grid-cols-[15.5rem_minmax(0,1fr)] items-start xl:grid-cols-[15.5rem_minmax(0,1fr)_23rem]', select.on && 'pb-28')}>
      <div className="sticky top-0 flex h-[calc(100dvh-4rem)] min-h-0 flex-col border-r border-border/60">
        <FolderTree
          folders={folders}
          documents={docs}
          folderId={browsing ? folderId : null}
          view={explorerView}
          totalCount={docs.length}
          soonCount={allExpiry.soon}
          expiredCount={allExpiry.expired}
          receivingFolderId={receivingFolderId}
          myFilesCount={justMeOn ? myFiles.length : 0}
          onOpenFolder={openInTree}
          onView={showView}
          onNewFolder={newFolder}
          onEditFolder={editFolder}
          onMoveFolder={startMoveFolder}
          onDeleteFolder={askDeleteFolder}
            />
      </div>

      <main {...LASSO_AREA} className="relative flex min-h-[calc(100dvh-4rem)] min-w-0 flex-col gap-4 px-7 py-6">
        <div className="flex items-end gap-3">
          <div className="min-w-0 flex-1">
            {crumbs.length > 0 && (
              <nav aria-label="Folder path" className="mb-1 flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
                <button type="button" onClick={() => openInTree(null)} className="rounded-md px-0.5 transition-colors hover:text-foreground">
                  All files
                </button>
                {crumbs.map((f, i) => (
                  <span key={f.id} className="flex min-w-0 items-center gap-1">
                    <ChevronRight className="h-3 w-3 shrink-0 opacity-60" />
                    {i === crumbs.length - 1 ? (
                      <span aria-current="location" className="truncate text-foreground">{f.name}</span>
                    ) : (
                      <button type="button" onClick={() => openInTree(f.id)} className="truncate rounded-md px-0.5 transition-colors hover:text-foreground">
                        {f.name}
                      </button>
                    )}
                  </span>
                ))}
              </nav>
            )}
            {!listLoading && (
              <HeroLede
                className="min-w-0"
                value={heroValue}
                label={heroLabel}
                caption={
                  explorerView === 'folder' && (expiryCounts.soon > 0 || expiryCounts.expired > 0) ? (
                    <>
                      {expiryCounts.soon > 0 && <span className="font-medium text-warning">{expiryCounts.soon} expiring soon</span>}
                      {expiryCounts.soon > 0 && expiryCounts.expired > 0 && ' · '}
                      {expiryCounts.expired > 0 && <span className="font-medium text-destructive">{expiryCounts.expired} expired</span>}
                    </>
                  ) : undefined
                }
              />
            )}
          </div>
          {browsing && explorerView === 'folder' && folderActions}
          {browsing && explorerView === 'folder' && !inMyFiles && <NewFolderButton onPress={newFolder} />}
          <Button className="h-9" disabled={uploading > 0} onClick={() => fileInputRef.current?.click()}>
            {uploading > 0 ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            {uploading > 0 ? `Adding ${uploading}` : 'Add files'}
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept={DOCUMENT_ACCEPT_ATTR}
            className="hidden"
            onChange={(e) => {
              const files = [...(e.target.files ?? [])];
              e.target.value = '';
              void uploadFiles(files);
            }}
          />
        </div>

        {filed}
        {/* Filters (H5), directly above the table they scope. */}
        {(listLoading || docs.length > 0) && (
          <div className="flex flex-wrap items-center gap-2">
            <SectionSearchBar value={search} onChange={setSearch} placeholder={searchHint ?? 'Search all files…'} className="w-72 max-w-none" />
            <select
              value={typeValue}
              onChange={(e) => pickType(e.target.value)}
              aria-label="Filter by type"
              className="h-9 shrink-0 rounded-lg border border-input bg-input px-3 text-xs font-medium text-foreground outline-none focus:border-ring"
            >
              <option value="">Any type</option>
              {PRESETS.map((p) => (
                <option key={p.label} value={p.label}>{p.label}</option>
              ))}
              {TYPE_FILTERS.map((t) => (
                <option key={t} value={t}>{docTypeLabel(t)}</option>
              ))}
              {typeValue === 'custom' && <option value="custom">Several types</option>}
            </select>
            {tagFilters.map((t) => (
              <FilterChip key={t} active onClick={() => toggleTagFilter(t)} aria-label={`Remove tag filter ${t}`}>
                #{t} <X className="h-3 w-3" />
              </FilterChip>
            ))}
            {filtered && (
              <button type="button" onClick={clearAllFilters} className="h-9 px-2 text-xs font-medium text-primary hover:underline">
                Clear
              </button>
            )}
          </div>
        )}
        {ask}

        {listLoading || (loading && tableDocs.length === 0 && childFolders.length === 0) ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : tableDocs.length === 0 && childFolders.length === 0 ? (
          docs.length === 0 ? (
            <EmptyState
              icon={FileText}
              title="No documents yet"
              description="Keep receipts, warranties, IDs and leases in one place. Drop files here to add them."
            >
              <FirstSteps moduleId="documents" add={{ label: 'Add files', meta: 'Or drop them on this page', onClick: () => fileInputRef.current?.click() }} />
            </EmptyState>
          ) : filtered ? (
            <EmptyState
              icon={SearchX}
              title="Nothing matches"
              description="Try another search, or clear the filters."
              secondaryAction={{ label: 'Clear filters', onClick: clearAllFilters }}
            />
          ) : (
            <EmptyState
              icon={FolderOpen}
              title="This folder is empty"
              description="Drop files here, or drag a file onto this folder in the list on the left."
            />
          )
        ) : (
          <div>
            <div className="space-y-5">
              {pinnedFiles}
              {folderGrid(true)}
            </div>
            {tableDocs.length > 0 && (
              <div className={cn((childFolders.length > 0 || myFilesRow || view.pinned.length > 0) && 'pt-5')}>
              {browsing && explorerView === 'folder' && (tidyChip || childFolders.length > 0 || view.pinned.length > 0) && (
                <DocumentsSectionLabel label={view.filesLabel} count={tableDocs.length}>{tidyChip}</DocumentsSectionLabel>
              )}
              <div className="flex h-9 items-center gap-3 px-3 text-xs text-muted-foreground">
                <span className="w-9 shrink-0" />
                {sortHeader('name', 'Name', 'min-w-0 flex-1')}
                <span className={DOC_TABLE_COLUMNS.type}>Type</span>
                {sortHeader('expiry', 'Expires', DOC_TABLE_COLUMNS.expires)}
                {sortHeader('recent', 'Added', DOC_TABLE_COLUMNS.added)}
                <span className={DOC_TABLE_COLUMNS.menu} />
              </div>
              <ListGroup>
                {tableDocs.map((d) => renderCard(d))}
              </ListGroup>
              </div>
            )}
            {showDropHint && (
              <p className="px-3 pt-3 text-xs text-muted-foreground">
                Drop files here to add them{openFolder && explorerView === 'folder' ? ` to ${openFolder.name}` : ''}. Drag a file onto a folder to move it.
              </p>
            )}
          </div>
        )}
      </main>

      <div className="sticky top-0 hidden h-[calc(100dvh-4rem)] min-h-0 flex-col border-l border-border/60 xl:flex">
        {activeDoc ? (
          inspector(activeDoc)
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
            <MousePointerClick className="h-6 w-6 text-muted-foreground" />
            <p className="text-sm font-medium text-foreground">Pick a file to preview it</p>
            <p className="text-xs text-muted-foreground">Double-click a file to open it full size.</p>
          </div>
        )}
      </div>

      {overlays}
    </div>
  );

  const list = () => (
    // Select mode's bar floats over the foot of the page; the last row must
    // be able to scroll clear of it.
    <div className={cn('mx-auto px-4 py-6', wide ? 'max-w-[1400px] lg:px-8' : 'max-w-3xl', select.on && 'pb-28')}>
      {/* FLUX-187: title removed, the top nav already names this section.
          Inside a folder its path heads the page as micro labels, the way
          back out. Hearth v2 (Pulse, H1): the count is the page's Hero lede,
          held back until the first load lands so it never flashes "0"; New
          folder sits beside it, with the folders it makes (H5). Mirrors
          mobile's grammar. */}
      <PageHead
        className="mb-5"
        title={
          browsing && folderId !== null ? (
            <div className="flex items-center justify-between gap-2">
              <FolderPath folders={folders} folderId={folderId} onNavigate={(id) => setFolderId(id)} />
              {folderActions}
            </div>
          ) : undefined
        }
        value={listLoading ? undefined : ledeDocs.length}
        label={openFolder ? `in ${openFolder.name}` : ledeDocs.length === 1 ? 'document' : 'documents'}
        caption={
          expiryCounts.soon > 0 || expiryCounts.expired > 0 ? (
            <>
              {expiryCounts.soon > 0 && (
                <span className="font-medium text-warning">{expiryCounts.soon} expiring soon</span>
              )}
              {expiryCounts.soon > 0 && expiryCounts.expired > 0 && ' · '}
              {expiryCounts.expired > 0 && (
                <span className="font-medium text-destructive">{expiryCounts.expired} expired</span>
              )}
            </>
          ) : undefined
        }
        actionsAt="start"
        actions={browsing && !inMyFiles ? <NewFolderButton onPress={newFolder} /> : undefined}
      />

      {filed}
      {/* Filters (H5), inset controls directly above the list they scope.
          With nothing filed yet there is nothing to filter, so they hide (H)
          and the capture button stays the way in. */}
      {(listLoading || docs.length > 0) && (
        <div className="mb-2 space-y-2">
          <SectionSearchBar value={search} onChange={setSearch} placeholder={searchHint ?? 'Search documents…'} className="max-w-none" />
          {ask}
          <div className="flex items-center gap-2">
            <SegmentedControl
              options={EXPIRY_OPTIONS}
              value={expiryFilter}
              onChange={setExpiryFilter}
              size="sm"
              ariaLabel="Filter by expiry"
              className={cn(CONTROL_H, 'flex-1 sm:flex-none')}
            />
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as typeof sort)}
              aria-label="Sort documents"
              className={cn(
                CONTROL_H,
                'shrink-0 rounded-lg border border-input bg-input px-3 text-xs font-medium text-foreground outline-none focus:border-ring'
              )}
            >
              <option value="recent">Newest</option>
              <option value="expiry">Soonest expiry</option>
              <option value="name">Name A–Z</option>
            </select>
          </div>

          {/* Quick presets (FLUX-135), then every type behind "More types". */}
          <div className="flex flex-wrap items-center gap-x-1.5">
            {PRESETS.map((p) => {
              const active = sameSet(categoryFilters, p.types);
              return (
                <FilterChip
                  key={p.label}
                  active={active}
                  onClick={() => setCategoryFilters(active ? new Set() : new Set(p.types))}
                >
                  {p.label}
                </FilterChip>
              );
            })}
            <FilterChip
              active={false}
              onClick={() => setTypesExpanded(!typesOpen)}
              aria-pressed={undefined}
              aria-expanded={typesOpen}
            >
              More types
              <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', typesOpen && 'rotate-180')} />
            </FilterChip>
            {(categoryFilters.size > 0 || tagFilters.length > 0) && (
              <button
                type="button"
                onClick={() => { setCategoryFilters(new Set()); setTagFilters([]); }}
                className="min-h-11 px-2 text-xs font-medium text-primary hover:underline sm:min-h-9"
              >
                Clear
              </button>
            )}
          </div>

          {typesOpen && (
            <div className="flex flex-wrap gap-x-1.5" aria-label="Document types">
              {TYPE_FILTERS.map((t) => (
                <FilterChip key={t} active={categoryFilters.has(t)} onClick={() => toggleCategory(t)}>
                  {docTypeLabel(t)}
                </FilterChip>
              ))}
            </div>
          )}

          {/* Active tag filters: filled like any active chip, tap to drop. */}
          {tagFilters.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-1.5">
              {tagFilters.map((t) => (
                <FilterChip key={t} active onClick={() => toggleTagFilter(t)} aria-label={`Remove tag filter ${t}`}>
                  #{t} <X className="h-3 w-3" />
                </FilterChip>
              ))}
            </div>
          )}
        </div>
      )}

      {listLoading || (loading && sortedDocs.length === 0 && childFolders.length === 0 && !myFilesRow) ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      ) : sortedDocs.length === 0 && childFolders.length === 0 && !myFilesRow ? (
        // Hearth §11 empty states: centered on the ground, one headline, one
        // line, at most one action.
        docs.length === 0 ? (
          <EmptyState
            icon={FileText}
            title="No documents yet"
            description="Keep receipts, warranties, IDs and leases in one place."
          >
            <FirstSteps moduleId="documents" add={{ label: 'Scan or add a document', meta: 'A photo, a PDF or a file', onClick: openCapture }} />
          </EmptyState>
        ) : !browsing ? (
          <EmptyState
            icon={SearchX}
            title="Nothing matches"
            description="Try another search, or clear the filters."
            secondaryAction={{ label: 'Clear filters', onClick: clearAllFilters }}
          />
        ) : inMyFiles ? (
          <EmptyState icon={Lock} title="No Just me files" description="Turn on Just me on a file to keep it to yourself. It shows here." />
        ) : (
          <EmptyState
            icon={FolderOpen}
            title="This folder is empty"
            description="File a document here with Move to folder in its menu."
          />
        )
      ) : (
        <div className="space-y-7 pt-4">
          {/* Folders and files each get their own labelled section, so a
              folder never reads as one more row: folders lead as cards (a
              container before its contents), documents follow as line items
              in one card per section. */}
          {pinnedFiles}
          {folderGrid(false)}
          {/* Group headers are micro labels with a count (§6). The rows
              already tint their own expiry word, so the header stays muted
              (H2). */}
          {/* Hearth §13.7 "Desktop shell": on a wide screen the sections sit
              side by side as columns. */}
          <div className={cn(wide ? 'grid grid-cols-2 items-start gap-6 xl:grid-cols-3' : 'space-y-7')}>
            {sections.map((section, i) => (
              <section key={section.key}>
                <DocumentsSectionLabel label={section.label} count={section.docs.length}>{i === sections.length - 1 && tidyChip}</DocumentsSectionLabel>
                <ListGroup>{groupDocumentsByCost(section.docs, costIdByKey).map((d) => renderCard(d))}</ListGroup>
              </section>
            ))}
          </div>
        </div>
      )}

      {overlays}
    </div>
  );

  return (
    <CarryArea source={drag}>
      <div ref={rows.root} className="relative">{wide ? explorer() : list()}</div>
    </CarryArea>
  );
}
