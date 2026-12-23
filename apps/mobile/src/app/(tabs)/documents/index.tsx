// HOUP-83: native Documents — offline-first list, capture, preview, edit.
// Mirrors apps/web/src/app/documents/page.tsx's data path (documents$ +
// core useDocumentsPage read-merge) and its filter/sort/grouping logic, which
// both share through @homeup/core's useDocumentListView. Faithful-but-focused per the approved plan:
// capture now also routes Invoice→Costs and Grocery Bill→Groceries, plus
// multi-file batch upload (HOUP-94), on top of the original Document/Photo/
// Other flow.
//
// HOUP-230: cost-link editing now lives in DocumentEditSheet (staged +
// diffed on save, same shape as web); search uses the shared
// `useFuzzySearch` (promoted to packages/core in HOUP-121 — no longer
// web-only); and `document_links` changes now trigger a debounced refetch via
// core `useGroupTableRefetch` (data/group-realtime.ts, the one realtime hook
// both apps share since HOUP-911).
import {
  reportError,
  documents$,
  useDocumentsPage,
  useFiledCard,
  type FiledChipKind,
  useRows,
  groupDocumentsByCost,
  useDocumentListView,
  MY_FILES_VIEW,
  cappedFolderCards,
  folderCards,
  folderRowMenu,
  type FolderCardFacts,
  type DocumentSort,
  signedDocumentUrl,
  documentBucket,
  SIGNED_URL_TTL_SECONDS,
  useReconnectSync,
  useStoreDrawable,
  useModules,
  documentLinkHref,
  type Document,
  type DocumentLink,
  type UnifiedDocument,
  useGroupTableRefetch,
  useDocumentFiling,
  useDocumentLinks,
  documentName,
  confirmDeleteDocument,
  remindAboutDocument,
  ROW_LEAVE_MS,
} from '@homeup/core';
import * as React from 'react';
import { BackHandler, LayoutAnimation, Pressable, Share as RNShare, View } from 'react-native';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { bringRowIntoView, PageList } from '@/components/page-scroll';
import { useFoldedBarClearance } from '@/components/folded-bar';
import { FileSystem } from '@/lib/device/files';
import { Sharing } from '@/lib/device/sharing';
import { type FlashListRef, type ListRenderItem } from '@shopify/flash-list';
import { Check, FileText, FolderInput, FolderOpen, Lock, SearchX, Trash2, X } from '@homeup/ui/src/icons';
import { Text, BottomSheet, Button, EmptyState, FloatingBar, FLOATING_BAR_CLEARANCE, ListGroup, ListItem, ListItemContent, ListItemTitle, ListItemTrailing, ScreenBackground, cn, haptics, toast, usePopGroupFrame, ListSlice, useListCards, type RowPos, SkeletonPage, FolderLookSheet, useRowMenuSheet } from '@homeup/ui';
import { DocumentsSectionLabel, FolderCardPair, FolderDeleteSheet, FolderMoveSheet, MoveMotion, ShowAllFolders } from '@/components/documents/folder-ui';
import { DocumentFileSheet } from '@/components/documents/file-sheet';
import { useDataCache } from '@/lib/data-cache';
import { NoGroupScreen } from '@/components/no-group-screen';
import { getCurrentSupabaseClient } from '@/lib/supabase-client';
import { api } from '@/lib/api-client';
import { setPendingShareImages } from '@/lib/share-ingest';
import { assistantApi } from '@/features/assistant/assistant-api';
import { DocumentRow } from '@/components/documents/document-row';
import { DocumentCalendarFlow } from '@/features/calendar/document-calendar-flow';
import { CaptureFlow } from '@/components/documents/capture-flow';
import { FiledCard } from '@/components/documents/filed-card';
import { DocumentEditSheet } from '@/components/documents/document-edit-sheet';
import { useOpenLink } from '@/lib/use-open-link';
import { DocumentPreview, isPdfFilename, openDocumentExternally } from '@/components/documents/document-preview';
import { DocumentsHead, DocumentsListHeader } from '@/components/documents/list-header';
import { FirstSteps } from '@/components/first-steps';

const SORT_OPTIONS: { value: DocumentSort; label: string }[] = [
  { value: 'recent', label: 'Newest' },
  { value: 'expiry', label: 'Soonest' },
  { value: 'name', label: 'A–Z' },
];
const SORT_LABEL: Record<DocumentSort, string> = { recent: 'Newest', expiry: 'Soonest', name: 'A–Z' };

// Folders and documents share one FlashList, so the row type is a union
// rather than a second list stacked above the first. Each section opens with
// its own label row, and each folder or document row draws its slice of its
// section's card.
type DocRow =
  | { kind: 'label'; id: string; label: string; count: number; first: boolean }
  // Folder cards, two across (HOUP-1128): one row of the list per pair, so a long set stays virtual.
  | { kind: 'cards'; id: string; pair: FolderCardFacts[] }
  | { kind: 'more'; id: string; total: number }
  | { kind: 'doc'; id: string; doc: UnifiedDocument; pos: RowPos };

function rowPos(index: number, length: number): RowPos {
  if (length === 1) return 'only';
  if (index === 0) return 'first';
  return index === length - 1 ? 'last' : 'middle';
}

/**
 * One document row's slice of its section's card. FlashList renders rows
 * flat, so each row draws its part of the frame: the v2 card's rounded-3xl
 * corners on the ends, the shared border at 60% and a hairline between rows
 * (H4: the card is the only border level; rows are never cards of their own).
 */
function docFrameClass(pos: RowPos): string {
  return cn(
    'border-x border-border/60 bg-card',
    (pos === 'first' || pos === 'only') && 'rounded-t-3xl border-t',
    (pos === 'last' || pos === 'only') && 'rounded-b-3xl border-b',
    (pos === 'middle' || pos === 'last') && 'border-t'
  );
}

export default function DocumentsSectionScreen() {
  // Pop: each card slice casts its share of the card's hard ink drop.
  const popFrame = usePopGroupFrame();
  const router = useRouter();
  const { group, memberProfiles, currentUserId, loading: cacheLoading } = useDataCache();
  const groupId = group?.id ?? null;

  useReconnectSync(documents$(groupId));
  // Drawable once the copy saved on this device loads, not only after the
  // server pull (HOUP-968).
  const storeLoaded = useStoreDrawable(documents$(groupId));
  // useRows hands back the same array, and the same row objects, until a row
  // changes, so an unchanged file keeps its row (HOUP-968, HOUP-1042).
  const nativeDocs = useRows(documents$(groupId));

  // Modules: bill links, cost grouping and legacy bill files need documents and
  // costs; legacy grocery receipts need documents and groceries; "Open reminder"
  // needs household and documents (module-features.ts).
  const modules = useModules();
  const costsOn = modules.feature('documents.costs');
  const groceriesOn = modules.feature('documents.groceries');
  const reminderLinkOn = modules.feature('tasks.from-document');
  // "Add to calendar" on a document links it to an event or makes one from it (document-calendar-flow.tsx).
  const calendarOn = modules.feature('calendar.event-documents');
  // HOUP-851: "Just me" files need a server with 20261211150000_just_me_files.
  const justMeOn = modules.server('documents.just-me');

  // The legacy files, links, cost lines, reminders, tags and folders: core's
  // one reader for both apps, which starts from the last answer and draws
  // again only when the server's differs (HOUP-1042). The store's own files
  // draw at once and are never read again because a store row changed.
  const page = useDocumentsPage({
    groupId,
    userId: currentUserId,
    storeRows: nativeDocs,
    storeReady: storeLoaded,
    getClient: getCurrentSupabaseClient,
    costs: costsOn,
    groceries: groceriesOn,
    onError: (e) => reportError('Documents load failed:', e),
  });
  const { docs, links, costItems, reminderByDoc, tags: groupTags, folders, loading, readFailed, load } = page;

  const [calendarDoc, setCalendarDoc] = React.useState<UnifiedDocument | null>(null);

  const [sortSheetOpen, setSortSheetOpen] = React.useState(false);
  const [folderId, setFolderId] = React.useState<string | null>(null);
  // Search, filters and sort, and the folders and sections they leave
  // (shared with web's documents page).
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
    sections,
    openFolder,
    ledeDocs,
    expiryCounts,
    myFiles,
    inMyFiles,
  } = view;
  const listRef = React.useRef<FlashListRef<DocRow>>(null);
  // Folders, moves, select mode, deletes and Just me (shared with web's documents page).
  const filing = useDocumentFiling({
    groupId,
    userId: currentUserId,
    getClient: getCurrentSupabaseClient,
    page,
    view,
    folderId,
    leaveFolder: () => setFolderId(null),
    justMe: justMeOn,
    feel: haptics,
    receiveMs: 700,
    // The list closes (or reopens) the gap at settle instead of jumping.
    beforeReflow: () => {
      listRef.current?.prepareForLayoutAnimationRender();
      LayoutAnimation.configureNext(LayoutAnimation.create(ROW_LEAVE_MS, 'easeInEaseOut', 'opacity'));
    },
  });
  const { adopt, askDeleteFolder, startMoveFolder, startMoveDocument, leavingKey, receivingFolderId, newFolderId, folderToShow, select } = filing;
  const { linksByDoc, costIdByKey, costNames } = useDocumentLinks(page);
  // One menu sheet for every folder card, not one per card.
  const folderMenu = useRowMenuSheet();
  // "Show all" folders, for the level it was tapped on.
  const [allCardsOf, setAllCardsOf] = React.useState<string | null | undefined>(undefined);

  const [captureOpen, setCaptureOpen] = React.useState(false);
  const [editingDoc, setEditingDoc] = React.useState<Document | null>(null);
  const [previewingDoc, setPreviewingDoc] = React.useState<UnifiedDocument | null>(null);
  // The file sheet: a tap on a file shows it there before anything opens.
  const [sheetKey, setSheetKey] = React.useState<string | null>(null);
  // A search hit opens its file, in the folder it sits in.
  useOpenLink(
    'open',
    (key) => {
      setFolderId(docs.find((d) => d.key === key)?.folderId ?? null);
      setSheetKey(key);
    },
    { ready: (key) => docs.some((d) => d.key === key) },
  );
  const sheetDoc = sheetKey ? (docs.find((d) => d.key === sheetKey) ?? null) : null;
  // The row a PDF is opening from: fetching its link takes a moment, so the
  // row shows a spinner until the viewer is up.
  const [openingKey, setOpeningKey] = React.useState<string | null>(null);

  // Live-refresh when document LINKS change in this group (same on web).
  // The store's own rows repaint by themselves (useRows), so only the
  // `document_links` table needs a realtime-triggered read.
  useGroupTableRefetch({ table: 'document_links', groupId, refetch: () => void load() });

  // Android back climbs out of a folder before it leaves the section; the
  // tabs navigator's history back would otherwise jump to another section.
  // Open sheets are Modals and take back themselves before this sees it.
  // Back ends select mode first.
  useFocusEffect(
    React.useCallback(() => {
      if (folderId === null && !select.on) return undefined;
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        if (select.on) select.exit();
        else setFolderId(folders.find((f) => f.id === folderId)?.parent_id ?? null);
        return true;
      });
      return () => sub.remove();
    }, [folderId, folders, select.on, select.exit])
  );

  const openLink = (link: Pick<DocumentLink, 'entity_type' | 'entity_id'>) => router.push(documentLinkHref(link) as Href);

  const remove = (doc: UnifiedDocument) =>
    void confirmDeleteDocument(doc).then((yes) => {
      if (yes) filing.dropDocuments([doc]);
    });

  const setReminder = async (doc: UnifiedDocument) => {
    const id = doc.storeId ?? (await adopt(doc))?.id;
    if (!id) return;
    await remindAboutDocument(getCurrentSupabaseClient(), id, doc);
    await load();
  };

  const share = async (doc: UnifiedDocument) => {
    const supabase = getCurrentSupabaseClient();
    const url = await signedDocumentUrl(supabase, doc.storagePath, SIGNED_URL_TTL_SECONDS, doc.bucket);
    if (!url) return;
    try {
      const localUri = `${FileSystem.cacheDirectory}${doc.filename}`;
      const { uri } = await FileSystem.downloadAsync(url, localUri);
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri);
        return;
      }
    } catch {
      // fall through to a link share below
    }
    await RNShare.share({ message: url, url, title: documentName(doc) });
  };

  const preview = async (doc: UnifiedDocument) => {
    if (isPdfFilename(doc.filename)) {
      if (openingKey) return;
      setOpeningKey(doc.key);
      try {
        const opened = await openDocumentExternally(getCurrentSupabaseClient(), doc.storagePath, doc.bucket);
        if (!opened) toast.error("Couldn't open that file");
      } catch {
        toast.error("Couldn't open that file");
      } finally {
        setOpeningKey(null);
      }
    } else {
      setPreviewingDoc(doc);
    }
  };

  const openEdit = (doc: UnifiedDocument) => {
    if (!doc.storeId) {
      void adopt(doc).then((row) => row && setEditingDoc(row));
      return;
    }
    const row = nativeDocs.find((d) => d.id === doc.storeId);
    if (row) setEditingDoc(row);
  };

  // HOUP-205: one flat FlashList data array. Every section opens with its own
  // label row (label + count), so a folder never reads as another file:
  // "Folders" is one card of folder rows, then "Expiring soon" and "Files"
  // are each one card of document rows. Inside a section docs sharing a cost
  // sit next to each other; the order is the pairing (no rail, §3).
  const flatData = React.useMemo<DocRow[]>(() => {
    const rows: DocRow[] = [];
    // HOUP-851: "My files" leads the cards at the top level while you have a
    // Just me file. The header counts every card.
    const cards = folderCards({ shown: childFolders, folders, documents: docs, myFiles: justMeOn && browsing && folderId === null ? myFiles.length : 0 });
    if (cards.length > 0) {
      rows.push({ kind: 'label', id: 'label:folders', label: 'Folders', count: cards.length, first: true });
      const capped = cappedFolderCards(cards, allCardsOf === folderId, newFolderId);
      for (let i = 0; i < capped.cards.length; i += 2) rows.push({ kind: 'cards', id: `cards:${i / 2}`, pair: capped.cards.slice(i, i + 2) });
      if (capped.total > 0) rows.push({ kind: 'more', id: 'cards:more', total: capped.total });
    }
    for (const section of sections) {
      const ordered = groupDocumentsByCost(section.docs, costIdByKey);
      rows.push({ kind: 'label', id: `label:${section.key}`, label: section.label, count: ordered.length, first: rows.length === 0 });
      ordered.forEach((doc, i) => rows.push({ kind: 'doc', id: doc.key, doc, pos: rowPos(i, ordered.length) }));
    }
    return rows;
  }, [childFolders, folders, docs, sections, costIdByKey, justMeOn, browsing, folderId, myFiles.length, allCardsOf, newFolderId]);
  // Each row's card, so a section's label and rows move as one in the page's arrive (HOUP-783).
  // The rows draw their own frame slice (they move on their own when filed away), so the slice around them draws none.
  const cards = useListCards(flatData);

  const openFolderMenu = (id: string) => {
    const folder = folders.find((f) => f.id === id);
    if (!folder) return;
    folderMenu.open(
      folderRowMenu(folder, { open: id === folderId ? undefined : () => setFolderId(id), edit: () => filing.editFolder(folder), move: () => startMoveFolder(folder), remove: () => askDeleteFolder(id) })
    );
  };

  const renderItem = React.useCallback<ListRenderItem<DocRow>>(
    ({ item, index }) => {
      if (item.kind === 'label') {
        return (
          <ListSlice card={cards.get(item.id) ?? item.id}>
            <DocumentsSectionLabel label={item.label} count={item.count} first={item.first} />
          </ListSlice>
        );
      }
      if (item.kind === 'cards') {
        return (
          <ListSlice card={cards.get(item.id) ?? item.id}>
            <FolderCardPair pair={item.pair} leavingKey={leavingKey} receivingId={receivingFolderId} onOpen={setFolderId} onMenu={openFolderMenu} />
          </ListSlice>
        );
      }
      if (item.kind === 'more') {
        return (
          <ListSlice card={cards.get(item.id) ?? item.id}>
            <ShowAllFolders total={item.total} onPress={() => setAllCardsOf(folderId)} />
          </ListSlice>
        );
      }
      const { doc: d } = item;
      return (
        // Android does not re-clip an overflow-hidden view when only its
        // corner radii change, so a row that went from "only" to "first" in
        // its card (a search adding a row under it) drew blank. A new slice
        // gets a fresh view.
        <ListSlice card={cards.get(item.id) ?? item.id} pos={item.pos} frame={false}>
        <MoveMotion key={item.pos} className={docFrameClass(item.pos)} style={popFrame(item.pos)} leaving={leavingKey === item.id} receiving={false}>
          <DocumentRow
            doc={d}
            costLinks={d.storeId ? (linksByDoc.get(d.storeId) ?? []) : []}
            costNames={costNames}
            memberProfiles={memberProfiles}
            reminderTaskId={d.storeId ? (reminderByDoc[d.storeId] ?? null) : null}
            onPreview={preview}
            onDetails={(doc) => setSheetKey(doc.key)}
            opening={openingKey === d.key}
            onEdit={openEdit}
            onDelete={remove}
            onSetReminder={setReminder}
            onShare={share}
            onToggleTag={toggleTagFilter}
            onMoveToFolder={() => void startMoveDocument(d)}
            onAddToCalendar={calendarOn && d.storeId ? () => setCalendarDoc(d) : null}
            onOpenReminder={reminderLinkOn ? (taskId) => router.push(`/tasks?focus=${taskId}`) : null}
            onOpenLink={openLink}
            onSelect={select.start}
            selecting={select.on}
            selected={select.keys.has(d.key)}
            onToggleSelect={select.toggle}
          />
        </MoveMotion>
        </ListSlice>
      );
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [flatData, cards, popFrame, linksByDoc, costNames, memberProfiles, reminderByDoc, folders, folderId, reminderLinkOn, calendarOn, leavingKey, receivingFolderId, select.on, select.keys, openingKey]
  );

  /** HOUP-1063: a saved picture starts a listing, the way a shared one did. */
  const startListing = async (row: Document) => {
    const url = await signedDocumentUrl(getCurrentSupabaseClient(), row.storage_path, undefined, documentBucket(row.source));
    if (!url || !FileSystem.cacheDirectory) throw new Error('no address for the picture');
    const ext = row.filename.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
    const { uri, status } = await FileSystem.downloadAsync(url, `${FileSystem.cacheDirectory}listing-${row.id}.${ext}`);
    if (status !== 200) throw new Error(`the picture answered ${status}`);
    setPendingShareImages([uri]);
    router.push('/apartment/new');
  };

  // HOUP-1062: the Filed card over the list, for the files just added.
  const filedCard = useFiledCard({ supabase: getCurrentSupabaseClient(), api, groupId, userId: currentUserId, folders, onListing: startListing, onFailed: toast.error, assistant: modules.feature('documents.tell') ? assistantApi : null });
  // The card sits above the list, so files that just came in bring the list back to its top.
  const filedCount = filedCard.entries.length;
  React.useEffect(() => {
    if (filedCount > 0) listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [filedCount, filedCard.openedAt]);
  // What Rooftap answers shows at the card's foot: the list moves just far enough to show it. Measured
  // on screen once the row is drawn, and again after the keyboard has gone (it moves the list back itself).
  const toldKey = filedCard.told.map((t) => `${t.id}:${t.state}`).join();
  const filedBox = React.useRef<View>(null);
  const listFoot = React.useRef<View>(null);
  React.useEffect(() => {
    if (!toldKey) return;
    const show = () =>
      filedBox.current?.measureInWindow((_x, top, _w, height) =>
        listFoot.current?.measureInWindow((_fx, foot) => {
          const list = listRef.current;
          const hidden = top + height - foot;
          if (list && hidden > 0) list.scrollToOffset({ offset: list.getAbsoluteLastScrollOffset() + hidden, animated: true });
        })
      );
    const timers = [setTimeout(show, 200), setTimeout(show, 900)];
    return () => timers.forEach(clearTimeout);
  }, [toldKey]);
  const onFiledChip = (docId: string, kind: FiledChipKind) => {
    const doc = docs.find((d) => d.storeId === docId);
    if (!doc) return;
    if (kind === 'folder') void startMoveDocument(doc);
    else openEdit(doc);
  };

  // New folder stays on the folded header, and the cards sort by name: from anywhere on the page, go to the new card.
  const bar = useFoldedBarClearance();
  React.useEffect(() => {
    const id = folderToShow.current;
    if (!id || !listRef.current) return;
    const row = flatData.findIndex((r) => r.kind === 'cards' && r.pair.some((c) => c.id === id));
    if (row < 0) return;
    folderToShow.current = null;
    bringRowIntoView(listRef.current, row, bar);
  }, [flatData, folderToShow, bar]);

  // Stable memoized element (never an inline `() => <Header/>` closure) so the
  // SectionSearchBar TextInput inside it never remounts and loses focus mid-type.
  const listHeader = React.useMemo(
    () => (
      <DocumentsListHeader
        // With nothing filed yet there is nothing to filter.
        showFilters={loading || docs.length > 0}
        search={search}
        onSearchChange={setSearch}
        expiryFilter={expiryFilter}
        onExpiryFilterChange={setExpiryFilter}
        sortLabel={SORT_LABEL[sort]}
        onOpenSort={() => setSortSheetOpen(true)}
        categoryFilters={categoryFilters}
        typesOpen={typesOpen}
        onToggleTypes={() => setTypesExpanded(!typesOpen)}
        onToggleCategory={toggleCategory}
        onSelectPreset={(types, active) => setCategoryFilters(active ? new Set() : new Set(types))}
        onClearFilters={() => { setCategoryFilters(new Set()); setTagFilters([]); }}
        tagFilters={tagFilters}
        onToggleTagFilter={toggleTagFilter}
      />
    ),
    [loading, docs.length, search, setSearch, expiryFilter, setExpiryFilter, sort, categoryFilters, setCategoryFilters, toggleCategory, typesOpen, setTypesExpanded, tagFilters, setTagFilters, toggleTagFilter]
  );

  // Hearth §11 empty states: centered on the ground, one headline, one line.
  // "Add" already heads the screen (M1), so the first-run state points at it
  // instead of stacking a second primary button under it (H5).
  // While the first fetch is out a store with no files may still have legacy
  // ones on the way, so nothing claims the list is empty yet.
  const emptyComponent = loading || (!storeLoaded && !readFailed) ? null : !browsing ? (
    <EmptyState
      icon={SearchX}
      title="Nothing matches"
      description="Try another search, or clear the filters."
      secondaryAction={{ label: 'Clear filters', onPress: clearAllFilters }}
    />
  ) : inMyFiles ? (
    <EmptyState icon={Lock} title="No Just me files" description="Turn on Just me on a file to keep it to yourself. It shows here." />
  ) : folderId !== null ? (
    <EmptyState icon={FolderOpen} title="This folder is empty" description="File a document here with Move to folder in its menu." />
  ) : (
    <EmptyState icon={FileText} title="No documents yet" description="Keep receipts, warranties, IDs and leases in one place, and find them when you need them.">
      <FirstSteps moduleId="documents" add={{ label: 'Scan or add a document', meta: 'A photo, a PDF or a file', onPress: () => setCaptureOpen(true) }} />
    </EmptyState>
  );

  // The skeleton holds until the store's own files can draw (the reads may
  // already have their last answer, which must not draw alone, HOUP-1042),
  // or offline, until a read fails.
  if (cacheLoading || (!storeLoaded && !readFailed)) {
    return (
      <SkeletonPage />
    );
  }

  if (!group) {
    return <NoGroupScreen />;
  }

  return (
    <ScreenBackground>
      <PageList
        head={
          <DocumentsHead
            lede={
              !storeLoaded && !readFailed
                ? null
                : {
                    value: ledeDocs.length,
                    label: openFolder
                      ? `in ${openFolder.name}`
                      : ledeDocs.length === 1
                        ? 'document'
                        : 'documents',
                    soon: expiryCounts.soon,
                    expired: expiryCounts.expired,
                  }
            }
            onAddDocument={() => setCaptureOpen(true)}
            folders={folders}
            folderId={folderId}
            onNavigateFolder={setFolderId}
            onNewFolder={filing.newFolder}
            onFolderMenu={openFolder ? () => openFolderMenu(openFolder.id) : null}
            browsing={browsing}
          />
        }
        headGap={20}
        ref={listRef}
        data={flatData}
        keyExtractor={(row) => row.id}
        getItemType={(row) => row.kind}
        renderItem={renderItem}
        ListHeaderComponent={
          <>
            {listHeader}
            {filedCard.open && (
              <View ref={filedBox} collapsable={false} className="pb-3 pt-1">
                <FiledCard card={filedCard} onChip={onFiledChip} />
              </View>
            )}
          </>
        }
        ListEmptyComponent={emptyComponent}
        // The Filed card's Tell line sits low on the page: the list scrolls it clear of the keyboard.
        keyboard
        contentContainerStyle={{
          // PrimaryTabBar sits in flow under this screen and pads the safe
          // area itself, so the list only clears the capture button's raised
          // lip (~20px). `insets.bottom + 96` (sized for a floating bar)
          // left a ~120-150px empty band under the last card on every phone.
          // Select mode's bar floats over the foot of the list; the last
          // row must be able to scroll clear of it.
          paddingBottom: select.on ? FLOATING_BAR_CLEARANCE : 32,
        }}
      />
      {filedCard.open && <View ref={listFoot} collapsable={false} />}

      {select.on && (
        <FloatingBar className="py-2 pl-4 pr-2">
          <Text className="flex-1 text-sm font-medium tabular-nums text-foreground" numberOfLines={1}>
            {select.label}
          </Text>
          <Button
            size="sm"
            variant="outline"
            disabled={select.keys.size === 0}
            onPress={select.openMove}
            accessibilityLabel="Move selected documents"
          >
            <FolderInput size={14} className="text-foreground" />
            <Text className="text-sm font-medium text-foreground">Move</Text>
          </Button>
          {/* E4: destructive is danger text, never a fill. */}
          <Button
            size="sm"
            variant="outline"
            disabled={select.keys.size === 0}
            onPress={() => void select.removeAll()}
            accessibilityLabel="Delete selected documents"
          >
            <Trash2 size={14} className="text-destructive" />
            <Text className="text-sm font-medium text-destructive">Delete</Text>
          </Button>
          <Pressable
            onPress={select.exit}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel="Stop selecting"
            className="h-9 w-9 items-center justify-center rounded-full"
          >
            <X size={16} className="text-muted-foreground" />
          </Pressable>
        </FloatingBar>
      )}

      <BottomSheet open={sortSheetOpen} onOpenChange={setSortSheetOpen} className="pb-2">
        <Text className="px-3.5 pb-1 pt-1 text-micro-label uppercase text-muted-foreground">Sort by</Text>
        <ListGroup className="mx-1.5 mb-1.5 border-0 bg-transparent">
          {SORT_OPTIONS.map((opt) => (
            <ListItem
              key={opt.value}
              onPress={() => { setSort(opt.value); setSortSheetOpen(false); }}
            >
              <ListItemContent>
                <ListItemTitle>{opt.label}</ListItemTitle>
              </ListItemContent>
              {sort === opt.value && (
                <ListItemTrailing>
                  <Check size={16} className="text-primary" />
                </ListItemTrailing>
              )}
            </ListItem>
          ))}
        </ListGroup>
      </BottomSheet>

      <CaptureFlow
        open={captureOpen}
        onClose={() => setCaptureOpen(false)}
        groupId={group.id}
        onAdded={() => void load()}
        folderId={browsing && folderId !== MY_FILES_VIEW ? folderId : null}
        justMe={justMeOn && folderId === MY_FILES_VIEW}
        stayHere
      />

      <DocumentEditSheet
        key={editingDoc?.id ?? 'none'}
        open={!!editingDoc}
        onClose={() => setEditingDoc(null)}
        doc={editingDoc}
        docLinks={editingDoc ? (linksByDoc.get(editingDoc.id) ?? []) : []}
        costItems={costItems}
        groupTags={groupTags}
        onSaved={() => void load()}
      />

      <FolderLookSheet {...filing.folderSheet} />
      {folderMenu.sheet}

      <FolderMoveSheet {...filing.moveSheet} />
      <FolderMoveSheet {...filing.bulkMoveSheet} />

      {calendarOn && <DocumentCalendarFlow doc={calendarDoc} onClose={() => setCalendarDoc(null)} onLinked={() => void load()} />}

      <FolderDeleteSheet {...filing.deleteFolderSheet} />

      <DocumentFileSheet
        doc={sheetDoc}
        onClose={() => setSheetKey(null)}
        folders={folders}
        docLinks={sheetDoc?.storeId ? (linksByDoc.get(sheetDoc.storeId) ?? []) : []}
        costNames={costNames}
        memberProfiles={memberProfiles}
        reminderTaskId={sheetDoc?.storeId ? (reminderByDoc[sheetDoc.storeId] ?? null) : null}
        opening={!!sheetDoc && openingKey === sheetDoc.key}
        onOpen={(doc) => void preview(doc)}
        onEdit={openEdit}
        onShare={(doc) => void share(doc)}
        onMove={(doc) => void startMoveDocument(doc)}
        onSetReminder={(doc) => void setReminder(doc)}
        onOpenReminder={reminderLinkOn ? (taskId) => router.push(`/tasks?focus=${taskId}`) : null}
        onOpenLink={openLink}
        justMe={filing.justMeSwitch(sheetDoc)}
      />

      {previewingDoc && (
        <DocumentPreview
          open={!!previewingDoc}
          onClose={() => setPreviewingDoc(null)}
          supabase={getCurrentSupabaseClient()}
          filename={previewingDoc.filename}
          storagePath={previewingDoc.storagePath}
          bucket={previewingDoc.bucket}
          label={previewingDoc.title}
        />
      )}
    </ScreenBackground>
  );
}
