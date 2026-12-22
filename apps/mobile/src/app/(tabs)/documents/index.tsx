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
import { reportError } from '@homeup/core';
import { authGateway } from "@homeup/core";
import * as React from 'react';
import { BackHandler, LayoutAnimation, Pressable, Share as RNShare, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { FileSystem } from '@/lib/device/files';
import { Sharing } from '@/lib/device/sharing';
import { FlashList, type FlashListRef, type ListRenderItem } from '@shopify/flash-list';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { Check, FileText, FolderInput, FolderOpen, Lock, SearchX, Trash2, X } from '@homeup/ui/src/icons';
import { Text, BottomSheet, Button, EmptyState, FloatingBar, FLOATING_BAR_CLEARANCE, ListGroup, ListItem, ListItemContent, ListItemTitle, ListItemTrailing, ScreenBackground, cn, haptics, toast, usePopGroupFrame, ListSlice, useListCards, type RowPos, SkeletonPage } from '@homeup/ui';
import { DocumentsSectionLabel, FolderDeleteSheet, FolderNameSheet, FolderMoveSheet, FolderRow, MoveMotion, MyFilesRow, ROW_LEAVE_MS } from '@/components/documents/folder-ui';
import { DocumentFileSheet } from '@/components/documents/file-sheet';
import { adoptLegacyDocument, createManualReminder, deleteDocument, deleteDocumentReminder, deleteLegacyDocument, documents$, useDocumentsPage, useFiledCard, type FiledChipKind, useRows, useStoreHelpers, createDocumentFolder, draftDocumentFolder, renameDocumentFolder, moveDocumentFolder, deleteDocumentFolder, folderDescendantIds, documentCostIds, documentLinksByDoc, groupDocumentsByCost, useDocumentListView, isFilable, MY_FILES_VIEW, setDocumentJustMe, type DocumentFolder, type DocumentSort, reminderKey, signedDocumentUrl, documentBucket, SIGNED_URL_TTL_SECONDS, syncDocumentReminder, useReconnectSync, useStoreDrawable, useModules, visibleDocumentLinks, documentLinkHref, type Document, type DocumentLink, type UnifiedDocument, dialog } from '@homeup/core';
import { useDataCache } from '@/lib/data-cache';
import { NoGroupScreen } from '@/components/no-group-screen';
import { getCurrentSupabaseClient } from '@/lib/supabase-client';
import { api } from '@/lib/api-client';
import { setPendingShareImages } from '@/lib/share-ingest';
import { assistantApi } from '@/features/assistant/assistant-api';
import { useGroupTableRefetch } from '@homeup/core';
import { DocumentRow } from '@/components/documents/document-row';
import { DocumentCalendarFlow } from '@/features/calendar/document-calendar-flow';
import { CaptureFlow } from '@/components/documents/capture-flow';
import { FiledCard } from '@/components/documents/filed-card';
import { DocumentEditSheet } from '@/components/documents/document-edit-sheet';
import { DocumentPreview, isPdfFilename, openDocumentExternally } from '@/components/documents/document-preview';
import { DocumentsListHeader } from '@/components/documents/list-header';
import { FirstSteps } from '@/components/first-steps';

/** A document or folder being filed, with where it sits now and its name. */
type MoveTarget = { kind: 'document' | 'folder'; id: string; from: string | null; name: string };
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
  | { kind: 'folder'; id: string; folder: DocumentFolder; pos: RowPos }
  | { kind: 'myfiles'; id: string; count: number; pos: RowPos }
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
  const insets = useSafeAreaInsets();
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
  const {
    docs,
    setDocs,
    links,
    costItems,
    reminderByDoc,
    tags: groupTags,
    folders,
    setFolders,
    loading,
    readFailed,
    load,
  } = useDocumentsPage({
    groupId,
    userId: currentUserId,
    storeRows: nativeDocs,
    storeReady: storeLoaded,
    getClient: getCurrentSupabaseClient,
    costs: costsOn,
    groceries: groceriesOn,
    onError: (e) => reportError('Documents load failed:', e),
  });

  const [calendarDoc, setCalendarDoc] = React.useState<UnifiedDocument | null>(null);

  const [sortSheetOpen, setSortSheetOpen] = React.useState(false);
  const [folderId, setFolderId] = React.useState<string | null>(null);
  // Search, filters and sort, and the folders and sections they leave
  // (shared with web's documents page).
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
  } = useDocumentListView(docs, folders, folderId, currentUserId);
  // What the move sheet is filing, and where it sits now. Kept after the
  // sheet closes so its title doesn't change mid-dismiss; moveOpen drives it.
  const [moving, setMoving] = React.useState<MoveTarget | null>(null);
  const [moveOpen, setMoveOpen] = React.useState(false);
  const startMove = (target: MoveTarget) => {
    setMoving(target);
    setMoveOpen(true);
  };
  // Select mode: a tap ticks a document instead of opening it, and the bar at
  // the foot files or deletes every ticked one at once. Keyed by the merged
  // list's key, so legacy files can be ticked too. Ticks survive browsing
  // between folders, so a selection can gather files from anywhere.
  const [selecting, setSelecting] = React.useState(false);
  const [selectedKeys, setSelectedKeys] = React.useState<Set<string>>(new Set());
  // What the bulk move sheet is filing, read when it opens so its title holds
  // while it dismisses (the selection clears the moment a folder is picked).
  const [bulkMove, setBulkMove] = React.useState<{ count: number; from: string | null | undefined }>({ count: 0, from: undefined });
  const [bulkMoveOpen, setBulkMoveOpen] = React.useState(false);
  // The folder the delete sheet is about, read when it opens and kept while
  // the sheet dismisses, by which time the folder is gone.
  const [deleting, setDeleting] = React.useState<{ id: string; name: string; count: number } | null>(null);
  const [deleteFolderOpen, setDeleteFolderOpen] = React.useState(false);
  // Null when closed; { id: null } creates, { id } renames.
  const [naming, setNaming] = React.useState<{ id: string | null; current: string } | null>(null);

  const [captureOpen, setCaptureOpen] = React.useState(false);
  const [editingDoc, setEditingDoc] = React.useState<Document | null>(null);
  const [previewingDoc, setPreviewingDoc] = React.useState<UnifiedDocument | null>(null);
  // The file sheet: a tap on a file shows it there before anything opens.
  const [sheetKey, setSheetKey] = React.useState<string | null>(null);
  const sheetDoc = sheetKey ? (docs.find((d) => d.key === sheetKey) ?? null) : null;
  // The row a PDF is opening from: fetching its link takes a moment, so the
  // row shows a spinner until the viewer is up.
  const [openingKey, setOpeningKey] = React.useState<string | null>(null);

  const costNames = React.useMemo(() => Object.fromEntries(costItems.map((c) => [c.id, c.name])), [costItems]);

  // Live-refresh when document LINKS change in this group (same on web).
  // The store's own rows repaint by themselves (useRows), so only the
  // `document_links` table needs a realtime-triggered read.
  useGroupTableRefetch({ table: 'document_links', groupId, refetch: () => void load() });

  // Folder mutations reload rather than patching local state: the document
  // list is a merge of the store and two legacy tables, so a hand-rolled
  // optimistic patch would have to reproduce that merge.
  const withFolders = React.useCallback(
    async (fn: (supabase: ReturnType<typeof getCurrentSupabaseClient>) => Promise<void>) => {
      if (!groupId) return;
      try {
        await fn(getCurrentSupabaseClient());
        await load();
      } catch (e) {
        reportError('Folder operation failed:', e);
      }
    },
    [groupId, load]
  );

  // Creating a folder shows it straight away: the row is drafted locally with
  // its final id and inserted in the background, instead of waiting on an
  // auth round trip, the insert and a reload of every document table before
  // anything appears. A failed insert takes it back out.
  const createFolder = async (name: string): Promise<DocumentFolder | null> => {
    if (!groupId) return null;
    const supabase = getCurrentSupabaseClient();
    // getSession reads the stored session; getUser would ask the server.
    const { data } = await authGateway.getSession(supabase);
    const userId = data.session?.user.id;
    if (!userId) return null;
    const draft = draftDocumentFolder({ groupId, name, parentId: folderId === MY_FILES_VIEW ? null : folderId, createdBy: userId });
    setFolders((prev) => [...prev, draft]);
    try {
      await createDocumentFolder(supabase, { groupId, name, parentId: folderId === MY_FILES_VIEW ? null : folderId, createdBy: userId, id: draft.id });
      return draft;
    } catch (e) {
      setFolders((prev) => prev.filter((f) => f.id !== draft.id));
      reportError('Folder operation failed:', e);
      toast.error("Couldn't create that folder");
      return null;
    }
  };

  // Rename and delete apply locally first too; only a failure reloads.
  const renameFolder = (id: string, name: string) => {
    setFolders((prev) => prev.map((f) => (f.id === id ? { ...f, name } : f)));
    void renameDocumentFolder(getCurrentSupabaseClient(), id, name).catch((e) => {
      reportError('Folder operation failed:', e);
      toast.error("Couldn't rename that folder");
      void load();
    });
  };

  const removeFolder = (id: string, withDocuments: boolean) => {
    const affected = folderDescendantIds(folders, id);
    affected.add(id);
    const inside = (d: UnifiedDocument) => d.folderId != null && affected.has(d.folderId);
    setFolders((prev) => prev.filter((f) => !affected.has(f.id)));
    // Unfile the documents through the store as well: it upserts whole rows,
    // so a store row still naming the deleted folder would be pushed back.
    for (const d of docs) {
      if (d.storeId && inside(d)) patchRow(d.storeId, { folder_id: null });
    }
    if (withDocuments) {
      const doomed = docs.filter(inside);
      setDocs((prev) => prev.filter((d) => !inside(d)));
      void deleteDocuments(doomed);
    } else {
      setDocs((prev) => prev.map((d) => (inside(d) ? { ...d, folderId: null } : d)), { inStore: true });
    }
    void deleteDocumentFolder(getCurrentSupabaseClient(), folders, id).catch((e) => {
      reportError('Folder operation failed:', e);
      toast.error("Couldn't delete that folder");
      void load();
    });
  };

  const submitFolderName = (name: string) => {
    const target = naming;
    setNaming(null);
    if (!target) return;
    if (target.id) renameFolder(target.id, name);
    else void createFolder(name);
  };

  // The sheet asks what happens to the documents inside; deleting them with
  // the folder takes a second, explicit confirm (FolderDeleteSheet).
  const confirmDeleteFolder = (id: string) => {
    const subtree = folderDescendantIds(folders, id);
    subtree.add(id);
    haptics.warn();
    setDeleting({
      id,
      name: folders.find((f) => f.id === id)?.name ?? 'this folder',
      count: docs.filter((d) => d.folderId != null && subtree.has(d.folderId)).length,
    });
    setDeleteFolderOpen(true);
  };

  const deleteFolder = (withDocuments: boolean) => {
    const id = deleting?.id;
    if (!id) return;
    haptics.remove();
    // Standing inside the folder being deleted (or under it) would leave the
    // view pointing at a folder that no longer exists.
    if (folderId === id || (folderId && folderDescendantIds(folders, id).has(folderId))) setFolderId(null);
    removeFolder(id, withDocuments);
  };

  // Documents move through the documents$ store, not a direct UPDATE. The
  // store syncs whole rows (updatePartial: false, written as an upsert), so a
  // direct folder_id write left the store holding the old folder, and the
  // next store write of that document (an edit, a reminder, a queued offline
  // change) pushed the old folder back and silently undid the move. The store
  // write is also instant and retried offline. Folders aren't a store table,
  // so folder moves still go direct.
  const { patchRow, seedRow } = useStoreHelpers(documents$(groupId), null);

  const applyMove = (target: MoveTarget, destination: string | null) => {
    if (target.kind === 'document') {
      patchRow(target.id, { folder_id: destination });
      // docs is load()'s merged list; patch it now rather than wait out
      // load's network round trip for the row to change folder.
      setDocs((prev) => prev.map((d) => (d.storeId === target.id ? { ...d, folderId: destination } : d)), { inStore: true });
      return;
    }
    setFolders((prev) => prev.map((f) => (f.id === target.id ? { ...f, parent_id: destination } : f)));
    void withFolders((supabase) => moveDocumentFolder(supabase, target.id, destination));
  };

  // Filing choreography state, keyed by flatData row id.
  const [leavingKey, setLeavingKey] = React.useState<string | null>(null);
  const [receivingFolderId, setReceivingFolderId] = React.useState<string | null>(null);
  const listRef = React.useRef<FlashListRef<DocRow>>(null);

  // The list closes (or reopens) the gap at settle instead of jumping.
  const animateReflow = () => {
    listRef.current?.prepareForLayoutAnimationRender();
    LayoutAnimation.configureNext(LayoutAnimation.create(ROW_LEAVE_MS, 'easeInEaseOut', 'opacity'));
  };

  // A row or tile filed out of the folder on screen first plays its exit
  // (MoveMotion), then the data changes and the list breathes up; a folder
  // tile on screen that receives it swells and washes so the eye lands where
  // it went. The toast says where it went and offers the way back.
  const confirmMove = (target: MoveTarget, destination: string | null, destinationName: string) => {
    const rowKey = target.kind === 'folder' ? `folder:${target.id}` : docs.find((d) => d.storeId === target.id)?.key;
    const onScreen =
      target.kind === 'folder'
        ? childFolders.some((f) => f.id === target.id)
        : flatData.some((r) => r.kind === 'doc' && r.id === rowKey);
    // A search spans the whole tree, so there a moved row stays where it is.
    // In My files a filed document stays in view (HOUP-851).
    const leavesView = browsing && !inMyFiles && destination !== folderId && !!rowKey && onScreen;
    const landsOnScreen = destination !== null && childFolders.some((f) => f.id === destination);
    const land = () => {
      animateReflow();
      applyMove(target, destination);
      setLeavingKey(null);
      haptics.commit();
      if (landsOnScreen) {
        setReceivingFolderId(destination);
        setTimeout(() => setReceivingFolderId(null), 700);
      }
    };
    if (leavesView && rowKey) {
      setLeavingKey(rowKey);
      setTimeout(land, ROW_LEAVE_MS);
    } else {
      land();
    }
    toast.message(`Moved to ${destinationName}`, {
      duration: 5000,
      action: {
        label: 'Undo',
        onPress: () => {
          animateReflow();
          applyMove(target, target.from);
        },
      },
    });
  };

  const handleMoveSelection = (destination: string | null) => {
    if (!moving) return;
    const name = destination ? (folders.find((f) => f.id === destination)?.name ?? 'folder') : 'All documents';
    confirmMove(moving, destination, name);
  };

  // "New folder" inside the move sheet: the folder is made where the user is
  // browsing, same as the header's New folder, and the item goes straight in.
  // Not through withFolders: its reload would merge the document list from
  // before the move and put the row back where it was.
  const handleCreateAndMove = (name: string) => {
    const target = moving;
    if (!target) return;
    // The folder appears at once; the item moves in once the insert lands,
    // since a document can't point at a folder the server hasn't stored yet.
    void createFolder(name).then((created) => {
      if (created) confirmMove(target, created.id, created.name);
    });
  };

  // Android back climbs out of a folder before it leaves the section; the
  // tabs navigator's history back would otherwise jump to another section.
  // Open sheets are Modals and take back themselves before this sees it.
  // Back ends select mode first.
  useFocusEffect(
    React.useCallback(() => {
      if (folderId === null && !selecting) return undefined;
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        if (selecting) {
          setSelecting(false);
          setSelectedKeys(new Set());
        } else {
          setFolderId(folders.find((f) => f.id === folderId)?.parent_id ?? null);
        }
        return true;
      });
      return () => sub.remove();
    }, [folderId, folders, selecting])
  );

  // Links into a switched-off module don't render (and don't pair by cost).
  const linksByDoc = React.useMemo(() => documentLinksByDoc(visibleDocumentLinks(links, modules.feature)), [links, modules]);
  const costIdByKey = React.useMemo(() => documentCostIds(docs, linksByDoc), [docs, linksByDoc]);

  const openLink = (link: Pick<DocumentLink, 'entity_type' | 'entity_id'>) => router.push(documentLinkHref(link) as Href);

  const remove = (doc: UnifiedDocument) => {
    if (!doc.storeId) return;
    dialog.alert(`Delete "${doc.title || doc.filename}"?`, 'This removes it from the store.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          dropNow(doc);
        },
      },
    ]);
  };

  // Legacy files (bill attachments, grocery receipts) have no store row to
  // edit, file or remind on. The first such action adopts the file into the
  // store, which the old Adopt button did as a separate step, and seeds the
  // store with the new row so the action lands on it at once.
  const adoptLegacy = async (doc: UnifiedDocument): Promise<Document | null> => {
    try {
      const row = await adoptLegacyDocument(getCurrentSupabaseClient(), doc);
      seedRow(row);
      return row;
    } catch (e) {
      reportError('Adopting a legacy file failed:', e);
      toast.error("Couldn't open that file for editing");
      return null;
    }
  };

  const moveDoc = (doc: UnifiedDocument) => {
    const name = doc.title || doc.filename;
    if (isFilable(doc)) {
      startMove({ kind: 'document', id: doc.storeId as string, from: doc.folderId ?? null, name });
      return;
    }
    void adoptLegacy(doc).then((row) => {
      if (row) startMove({ kind: 'document', id: row.id, from: null, name });
    });
  };

  const removeLegacy = (doc: UnifiedDocument) => {
    dialog.alert(`Delete "${doc.title || doc.filename}"?`, `This removes the file from its source.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          dropNow(doc);
        },
      },
    ]);
  };

  // Deletes documents already taken off the list: store rows (and their
  // reminders) and legacy files from their source. Failures put back what
  // the server still holds via the reload.
  const deleteDocuments = async (picked: UnifiedDocument[]) => {
    if (picked.length === 0) return;
    const supabase = getCurrentSupabaseClient();
    const results = await Promise.allSettled(
      picked.map(async (d) => {
        if (d.storeId) {
          await deleteDocument(supabase, { id: d.storeId, storage_path: d.storagePath, source: d.source, group_id: d.groupId });
          await deleteDocumentReminder(supabase, d.groupId, d.storeId);
        } else {
          await deleteLegacyDocument(supabase, d);
        }
      })
    );
    const failed = results.filter((res) => res.status === 'rejected').length;
    if (failed > 0) {
      reportError('Deleting documents failed:', results);
      toast.error(failed === 1 ? "Couldn't delete one document" : `Couldn't delete ${failed} documents`);
    }
    await load();
  };

  // A single delete leaves the list at once, like a batch delete: the
  // storage removal, reminder cleanup and reload run behind it, and a
  // failure puts the row back through that reload.
  const dropNow = (doc: UnifiedDocument) => {
    setDocs((prev) => prev.filter((d) => d.key !== doc.key));
    void deleteDocuments([doc]);
  };

  const selectedDocs = React.useMemo(() => docs.filter((d) => selectedKeys.has(d.key)), [docs, selectedKeys]);

  const startSelect = (doc: UnifiedDocument) => {
    haptics.select();
    setSelecting(true);
    setSelectedKeys(new Set([doc.key]));
  };

  const exitSelect = () => {
    setSelecting(false);
    setSelectedKeys(new Set());
  };

  const toggleSelect = (doc: UnifiedDocument) => {
    haptics.select();
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(doc.key)) next.delete(doc.key);
      else next.add(doc.key);
      return next;
    });
  };

  const countLabel = (n: number) => (n === 1 ? '1 document' : `${n} documents`);

  // Files every picked document into one folder. Store rows move at once;
  // legacy files are adopted first, then filed, same as a single move. One
  // toast covers the lot, and its Undo puts each back where it was.
  const fileDocuments = async (picked: UnifiedDocument[], destination: string | null, destinationName: string) => {
    if (picked.length === 0) return;
    const moved: { id: string; from: string | null }[] = [];
    animateReflow();
    for (const d of picked) {
      if (!d.storeId) continue;
      moved.push({ id: d.storeId, from: d.folderId ?? null });
      patchRow(d.storeId, { folder_id: destination });
    }
    const movedKeys = new Set(picked.filter((d) => d.storeId).map((d) => d.key));
    setDocs((prev) => prev.map((d) => (movedKeys.has(d.key) ? { ...d, folderId: destination } : d)), { inStore: true });
    haptics.commit();
    if (destination !== null && childFolders.some((f) => f.id === destination)) {
      setReceivingFolderId(destination);
      setTimeout(() => setReceivingFolderId(null), 700);
    }
    const legacy = picked.filter((d) => !d.storeId);
    if (legacy.length > 0) {
      const rows = await Promise.all(legacy.map(adoptLegacy));
      for (const row of rows) {
        if (!row) continue;
        patchRow(row.id, { folder_id: destination });
        moved.push({ id: row.id, from: null });
      }
    }
    if (moved.length === 0) return;
    toast.message(`Moved ${countLabel(moved.length)} to ${destinationName}`, {
      duration: 5000,
      action: {
        label: 'Undo',
        onPress: () => {
          animateReflow();
          const fromById = new Map(moved.map((m) => [m.id, m.from]));
          for (const m of moved) patchRow(m.id, { folder_id: m.from });
          setDocs(
            (prev) =>
              prev.map((d) => (d.storeId && fromById.has(d.storeId) ? { ...d, folderId: fromById.get(d.storeId) ?? null } : d)),
            { inStore: true }
          );
        },
      },
    });
  };

  const moveSelected = (destination: string | null) => {
    const picked = selectedDocs;
    exitSelect();
    const name = destination ? (folders.find((f) => f.id === destination)?.name ?? 'folder') : 'All documents';
    void fileDocuments(picked, destination, name);
  };

  const createAndMoveSelected = (name: string) => {
    const picked = selectedDocs;
    exitSelect();
    void createFolder(name).then((created) => {
      if (created) void fileDocuments(picked, created.id, created.name);
    });
  };

  const deleteSelected = () => {
    const picked = selectedDocs;
    if (picked.length === 0) return;
    const fromSources = picked.some((d) => !d.storeId);
    dialog.alert(
      `Delete ${countLabel(picked.length)}?`,
      fromSources
        ? 'Files from bills and receipts are removed from those too. This can’t be undone.'
        : 'They are deleted for everyone in the household. This can’t be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            exitSelect();
            const keys = new Set(picked.map((d) => d.key));
            animateReflow();
            setDocs((prev) => prev.filter((d) => !keys.has(d.key)));
            void deleteDocuments(picked);
          },
        },
      ]
    );
  };

  // The move sheet checks where the ticked documents sit, when they all sit
  // in one place; spread across folders, no row is current.
  const openBulkMove = () => {
    const places = new Set(selectedDocs.map((d) => d.folderId ?? null));
    setBulkMove({ count: selectedDocs.length, from: places.size === 1 ? [...places][0] : undefined });
    setBulkMoveOpen(true);
  };

  const setReminder = async (legacyOrStored: UnifiedDocument) => {
    let doc = legacyOrStored;
    if (!doc.storeId) {
      const row = await adoptLegacy(doc);
      if (!row) return;
      doc = { ...doc, storeId: row.id };
    }
    if (!doc.storeId) return;
    const supabase = getCurrentSupabaseClient();
    const name = doc.title || doc.filename;
    if (doc.expiryDate) {
      await syncDocumentReminder(supabase, { id: doc.storeId, groupId: doc.groupId, name, expiryDate: doc.expiryDate });
    } else {
      await createManualReminder(supabase, {
        groupId: doc.groupId, templateKey: reminderKey('document', doc.storeId, 'expiry'), title: `Renew ${name}`,
      });
    }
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
    await RNShare.share({ message: url, url, title: doc.title || doc.filename });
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

  // HOUP-851: Just me changes at once, like every switch, and flips back if
  // the server refuses (a file a cost line or a shop also names).
  const setJustMe = (doc: UnifiedDocument, next: boolean) => {
    const id = doc.storeId;
    if (!id) return;
    setDocs((prev) => prev.map((d) => (d.key === doc.key ? { ...d, private: next } : d)));
    void setDocumentJustMe(getCurrentSupabaseClient(), id, next).then((problem) => {
      if (problem) {
        setDocs((prev) => prev.map((d) => (d.key === doc.key ? { ...d, private: !next } : d)));
        dialog.alert('Just me', problem);
        return;
      }
      // The server has it; keep this device's copy in step.
      patchRow(id, { private: next });
    });
  };


  const openEdit = (doc: UnifiedDocument) => {
    if (!doc.storeId) {
      void adoptLegacy(doc).then((row) => row && setEditingDoc(row));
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
    // HOUP-851: "My files" leads the folders card at the top level while you
    // have a Just me file. The header counts the rows the card shows.
    const myFilesRow = justMeOn && browsing && folderId === null && myFiles.length > 0;
    const cardLength = childFolders.length + (myFilesRow ? 1 : 0);
    if (cardLength > 0) {
      rows.push({ kind: 'label', id: 'label:folders', label: 'Folders', count: cardLength, first: true });
      if (myFilesRow) rows.push({ kind: 'myfiles', id: 'myfiles', count: myFiles.length, pos: rowPos(0, cardLength) });
      const offset = myFilesRow ? 1 : 0;
      childFolders.forEach((folder, i) =>
        rows.push({ kind: 'folder', id: `folder:${folder.id}`, folder, pos: rowPos(i + offset, cardLength) })
      );
    }
    for (const section of sections) {
      const ordered = groupDocumentsByCost(section.docs, costIdByKey);
      rows.push({ kind: 'label', id: `label:${section.key}`, label: section.label, count: ordered.length, first: rows.length === 0 });
      ordered.forEach((doc, i) => rows.push({ kind: 'doc', id: doc.key, doc, pos: rowPos(i, ordered.length) }));
    }
    return rows;
  }, [childFolders, sections, costIdByKey, justMeOn, browsing, folderId, myFiles.length]);
  // Each row's card, so a section's label and rows move as one in the page's arrive (HOUP-783).
  // The rows draw their own frame slice (they move on their own when filed away), so the slice around them draws none.
  const cards = useListCards(flatData);

  const renderItem = React.useCallback<ListRenderItem<DocRow>>(
    ({ item, index }) => {
      if (item.kind === 'label') {
        return (
          <ListSlice card={cards.get(item.id) ?? item.id}>
            <DocumentsSectionLabel label={item.label} count={item.count} first={item.first} />
          </ListSlice>
        );
      }
      if (item.kind === 'myfiles') {
        return (
          <ListSlice card={cards.get(item.id) ?? item.id} pos={item.pos} frame={false}>
            <MyFilesRow
              count={item.count}
              className={docFrameClass(item.pos)}
              style={popFrame(item.pos)}
              onOpen={() => setFolderId(MY_FILES_VIEW)}
            />
          </ListSlice>
        );
      }
      if (item.kind === 'folder') {
        const f = item.folder;
        return (
          <ListSlice card={cards.get(item.id) ?? item.id} pos={item.pos} frame={false}>
          <FolderRow
            key={item.pos}
            folder={f}
            folders={folders}
            documents={docs}
            className={docFrameClass(item.pos)}
            style={popFrame(item.pos)}
            onOpen={() => setFolderId(f.id)}
            onRename={() => setNaming({ id: f.id, current: f.name })}
            onMove={() => startMove({ kind: 'folder', id: f.id, from: f.parent_id ?? null, name: f.name })}
            onDelete={() => confirmDeleteFolder(f.id)}
            leaving={leavingKey === `folder:${f.id}`}
            receiving={receivingFolderId === f.id}
          />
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
            onDeleteLegacy={removeLegacy}
            onSetReminder={setReminder}
            onShare={share}
            onToggleTag={toggleTagFilter}
            onMoveToFolder={() => moveDoc(d)}
            onAddToCalendar={calendarOn && d.storeId ? () => setCalendarDoc(d) : null}
            onOpenReminder={reminderLinkOn ? (taskId) => router.push(`/tasks?focus=${taskId}`) : null}
            onOpenLink={openLink}
            onSelect={startSelect}
            selecting={selecting}
            selected={selectedKeys.has(d.key)}
            onToggleSelect={toggleSelect}
          />
        </MoveMotion>
        </ListSlice>
      );
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [flatData, cards, popFrame, linksByDoc, costNames, memberProfiles, reminderByDoc, folders, docs, reminderLinkOn, calendarOn, leavingKey, receivingFolderId, selecting, selectedKeys, openingKey]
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
    if (kind === 'folder') startMove({ kind: 'document', id: docId, from: doc.folderId ?? null, name: doc.title || doc.filename });
    else openEdit(doc);
  };

  // Stable memoized element (never an inline `() => <Header/>` closure) so the
  // SectionSearchBar TextInput inside it never remounts and loses focus mid-type.
  const listHeader = React.useMemo(
    () => (
      <DocumentsListHeader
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
        // With nothing filed yet there is nothing to filter.
        showFilters={loading || docs.length > 0}
        onAddDocument={() => setCaptureOpen(true)}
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
        folders={folders}
        folderId={folderId}
        onNavigateFolder={setFolderId}
        onNewFolder={() => setNaming({ id: null, current: '' })}
        browsing={browsing}
      />
    ),
    [loading, storeLoaded, readFailed, ledeDocs.length, openFolder, docs.length, expiryCounts, search, setSearch, expiryFilter, setExpiryFilter, sort, categoryFilters, setCategoryFilters, toggleCategory, typesOpen, setTypesExpanded, tagFilters, setTagFilters, toggleTagFilter, folders, folderId, browsing]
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
      <FlashList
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
        renderScrollComponent={KeyboardAwareScrollView}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingTop: insets.top + 16,
          // PrimaryTabBar sits in flow under this screen and pads the safe
          // area itself, so the list only clears the capture button's raised
          // lip (~20px). `insets.bottom + 96` (sized for a floating bar)
          // left a ~120-150px empty band under the last card on every phone.
          // Select mode's bar floats over the foot of the list; the last
          // row must be able to scroll clear of it.
          paddingBottom: selecting ? FLOATING_BAR_CLEARANCE : 32,
        }}
      />
      {filedCard.open && <View ref={listFoot} collapsable={false} />}

      {selecting && (
        <FloatingBar className="py-2 pl-4 pr-2">
          <Text className="flex-1 text-sm font-medium tabular-nums text-foreground" numberOfLines={1}>
            {selectedKeys.size === 0 ? 'Tap documents to select' : `${selectedKeys.size} selected`}
          </Text>
          <Button
            size="sm"
            variant="outline"
            disabled={selectedKeys.size === 0}
            onPress={openBulkMove}
            accessibilityLabel="Move selected documents"
          >
            <FolderInput size={14} className="text-foreground" />
            <Text className="text-sm font-medium text-foreground">Move</Text>
          </Button>
          {/* E4: destructive is danger text, never a fill. */}
          <Button
            size="sm"
            variant="outline"
            disabled={selectedKeys.size === 0}
            onPress={deleteSelected}
            accessibilityLabel="Delete selected documents"
          >
            <Trash2 size={14} className="text-destructive" />
            <Text className="text-sm font-medium text-destructive">Delete</Text>
          </Button>
          <Pressable
            onPress={exitSelect}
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

      <FolderNameSheet
        open={naming !== null}
        onOpenChange={(open) => { if (!open) setNaming(null); }}
        title={naming?.id ? 'Rename folder' : 'New folder'}
        initialValue={naming?.current ?? ''}
        submitLabel={naming?.id ? 'Rename' : 'Create'}
        onSubmit={submitFolderName}
      />

      <FolderMoveSheet
        open={moveOpen}
        onOpenChange={setMoveOpen}
        folders={folders}
        // Moving a folder must not offer its own subtree as a destination.
        movingFolderId={moving?.kind === 'folder' ? moving.id : null}
        currentFolderId={moving?.from ?? null}
        title={moving?.kind === 'folder' ? 'Move folder to' : 'Move document to'}
        itemName={moving?.name ?? null}
        onSelect={handleMoveSelection}
        onCreateAndMove={handleCreateAndMove}
      />

      <FolderMoveSheet
        open={bulkMoveOpen}
        onOpenChange={setBulkMoveOpen}
        folders={folders}
        movingFolderId={null}
        currentFolderId={bulkMove.from}
        title={`Move ${countLabel(bulkMove.count)} to`}
        itemName={null}
        onSelect={moveSelected}
        onCreateAndMove={createAndMoveSelected}
      />

      {calendarOn && <DocumentCalendarFlow doc={calendarDoc} onClose={() => setCalendarDoc(null)} onLinked={() => void load()} />}

      <FolderDeleteSheet
        open={deleteFolderOpen}
        onOpenChange={setDeleteFolderOpen}
        folderName={deleting?.name ?? 'this folder'}
        documentCount={deleting?.count ?? 0}
        onDelete={deleteFolder}
      />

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
        onMove={moveDoc}
        onSetReminder={(doc) => void setReminder(doc)}
        onOpenReminder={reminderLinkOn ? (taskId) => router.push(`/tasks?focus=${taskId}`) : null}
        onOpenLink={openLink}
        justMe={
          justMeOn && sheetDoc?.storeId && currentUserId && sheetDoc.uploadedBy === currentUserId && sheetDoc.source !== 'grocery'
            ? { checked: sheetDoc.private === true, onChange: (next) => setJustMe(sheetDoc, next) }
            : null
        }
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
