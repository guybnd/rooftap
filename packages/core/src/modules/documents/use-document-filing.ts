'use client';

// Everything the Documents page changes, once for the phone and the web page:
// folders, moves with their Undo and their exit, select mode, deletes and Just
// me. It used to be written in both pages, about 300 lines each. A page keeps
// its own drawing, buzzes and list animation, and passes those in.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { appToast } from '../../app-toast';
import { authGateway } from '../../auth/gateway';
import { useStoreHelpers } from '../../data/create-group-store';
import { documents$ } from '../../data/stores';
import { dialog } from '../../dialog-store';
import { reportError } from '../../report';
import { deleteDocumentReminder } from '../../reminders';
import { MOTION_DURATIONS_MS } from '../../tokens';
import { useModules } from '../../modules-store';
import type { Document, DocumentFolder } from '../../types';
import { undoToast } from '../../undo-toast';
import {
  canMoveFolder,
  createDocumentFolder,
  deleteDocumentFolder,
  documentCountLabel,
  draftDocumentFolder,
  folderDescendantIds,
  folderKey,
  isFilable,
  moveDocumentFolder,
  MY_FILES_VIEW,
  updateDocumentFolderLook,
} from './document-folders';
import { documentCostIds, documentLinksByDoc } from './document-list-view';
import type { DocumentMoveTarget } from './document-parts';
import { binDocuments, isBeingDeleted } from './document-bin';
import { deleteDocument, deleteLegacyDocument, setDocumentJustMe, storedDocumentKey, visibleDocumentLinks, type UnifiedDocument } from './documents';
import { CARRY_FLIGHT } from '../../carry/carry';
import { storedDocument } from './stored-document';
import type { FolderChoice, FolderLookDraft } from './folder-look';
import { documentName, useAdoptDocument } from './use-document-actions';
import type { FolderLookSheetProps } from './use-folder-look-sheet';
import type { useDocumentListView } from './use-document-list-view';
import type { DocumentsPage } from './use-documents-page';

/** How long a filed row takes to leave before the data changes (Hearth MO settle). */
export const ROW_LEAVE_MS = MOTION_DURATIONS_MS.settle;
/** How long the way back stays on screen after a move. */
const MOVE_UNDO_MS = 5000;
/** The message comes this long after the last file is in its folder. */
const LANDED_REST_MS = 120;

/** How a page shows files on their way into a folder card and, on Undo, back out (HOUP-1130). Keys are the list's own. */
export interface FolderFlight {
  /** Starts them off. Ends when the last one is in; null when the page can't show it (the row or the folder is off the screen, or motion is still). */
  out: (keys: readonly string[], folderId: string) => Promise<void> | null;
  /** Resolves once no file is carried or flies: until then `out` shows nothing. */
  rest: () => Promise<void>;
  /** Undo, called right before the rows come back to the list. */
  back: (keys: readonly string[], folderId: string) => void;
}

export interface DocumentFilingOptions {
  groupId: string | null;
  userId: string | null;
  /** A stable getter (a module function). */
  getClient: () => SupabaseClient;
  /** What useDocumentsPage gives. */
  page: DocumentsPage;
  /** What useDocumentListView gives. */
  view: Pick<ReturnType<typeof useDocumentListView>, 'browsing' | 'childFolders' | 'sections' | 'inMyFiles'>;
  /** The open folder, or MY_FILES_VIEW, or null at the top. */
  folderId: string | null;
  /** The open folder is going away: show the top level. */
  leaveFolder: () => void;
  /** Just me files work on this server (documents.just-me). */
  justMe: boolean;
  /** The page's buzzes. */
  feel: { commit: () => void; warn: () => void; remove?: () => void; select?: () => void };
  /** How long the folder that takes a file stays washed. */
  receiveMs: number;
  /** Runs right before rows change place, so a list can animate the gap. */
  beforeReflow?: () => void;
  /** Files fly into a folder that is in view. Without it a filed row plays its exit. */
  flight?: FolderFlight;
}

/** The files' links by file, the cost each file is paired with and the costs' names. Links into a switched-off module don't show (and don't pair by cost). */
export function useDocumentLinks({ docs, links, costItems }: Pick<DocumentsPage, 'docs' | 'links' | 'costItems'>) {
  const modules = useModules();
  const linksByDoc = useMemo(() => documentLinksByDoc(visibleDocumentLinks(links, modules.feature)), [links, modules]);
  const costIdByKey = useMemo(() => documentCostIds(docs, linksByDoc), [docs, linksByDoc]);
  const costNames = useMemo(() => Object.fromEntries(costItems.map((c) => [c.id, c.name])) as Record<string, string>, [costItems]);
  return { linksByDoc, costIdByKey, costNames };
}

export function useDocumentFiling(opts: DocumentFilingOptions) {
  const { groupId, userId, getClient, page, view, folderId, feel } = opts;
  const { docs, setDocs, folders, setFolders } = page;
  // For an Undo pressed later: where the folders are by then.
  const foldersNow = useRef(folders);
  useEffect(() => {
    foldersNow.current = folders;
  });
  const reload = () => page.load().catch((e: unknown) => reportError('Documents load failed:', e));
  const adopt = useAdoptDocument(groupId, getClient);
  // Documents move through the documents$ store, not a direct UPDATE. The
  // store syncs whole rows (updatePartial: false, written as an upsert), so a
  // direct folder_id write left the store holding the old folder, and the
  // next store write of that document (an edit, a reminder, a queued offline
  // change) pushed the old folder back and silently undid the move. The store
  // write is also instant and retried offline. Folders aren't a store table,
  // so folder moves still go direct.
  const { patchRow } = useStoreHelpers(documents$(groupId), null);

  const folderName = (id: string | null) => (id ? (folders.find((f) => f.id === id)?.name ?? 'folder') : 'All documents');

  /** A folder change failed: say so, and show what the server holds. */
  const folderFailed = (e: unknown, words: string) => {
    reportError('Folder operation failed:', e);
    appToast.error(words);
    void reload();
  };

  // ── Deletes ────────────────────────────────────────────────────────────

  // Deletes documents already taken off the list: store rows (and their
  // reminders) and old files from their source. Failures put back what the
  // server still holds via the reload.
  const deleteDocuments = async (picked: UnifiedDocument[]) => {
    if (picked.length === 0) return;
    const supabase = getClient();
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
      appToast.error(failed === 1 ? "Couldn't delete one document" : `Couldn't delete ${failed} documents`);
    }
    await reload();
  };

  /** Files leave the list at once; the storage removal, reminder cleanup and reload run behind it. */
  const dropDocuments = (picked: UnifiedDocument[]) => {
    const keys = new Set(picked.map((d) => d.key));
    opts.beforeReflow?.();
    setDocs((prev) => prev.filter((d) => !keys.has(d.key)));
    void deleteDocuments(picked);
  };

  /** Files let go over Bin (HOUP-1136): off the list at once, deleted when the Undo has gone. `gone` ends when their cards are in the bin. */
  const binWithUndo = (picked: UnifiedDocument[], gone: Promise<void>) => {
    if (picked.length === 0) return;
    opts.beforeReflow?.();
    const bin = binDocuments(picked.map((d) => d.key), () => deleteDocuments(picked));
    const undo = () => {
      opts.beforeReflow?.();
      if (!bin.takeBack()) appToast.error('Too late, that is already deleted');
    };
    void gone.then(() => undoToast(picked.length === 1 ? 'Deleted' : `${documentCountLabel(picked.length)} deleted`, undo, { ms: CARRY_FLIGHT.toastMs, onClosed: bin.empty }));
  };

  // ── Folders ────────────────────────────────────────────────────────────

  // Creating a folder shows it straight away: the row is drafted locally with
  // its final id and inserted in the background, instead of waiting on an
  // auth round trip, the insert and a reload of every document table before
  // anything appears. A failed insert takes it back out.
  const looks = useModules().server('documents.folder-looks');
  const [newFolderId, setNewFolderId] = useState<string | null>(null);
  // The New folder button's folder comes into view, once: the page empties this when it has shown the card. A folder
  // made while filing (a move sheet) leaves the page where it is, or the person loses their place in the list.
  const folderToShow = useRef<string | null>(null);
  const createFolder = async (name: string, look?: FolderChoice, { parentId = folderId === MY_FILES_VIEW ? null : folderId, show = false }: { parentId?: string | null; show?: boolean } = {}): Promise<DocumentFolder | null> => {
    if (!groupId) return null;
    const supabase = getClient();
    // getSession reads the stored session; getUser would ask the server.
    const { data } = await authGateway.getSession(supabase);
    const createdBy = data.session?.user.id;
    if (!createdBy) return null;
    // Only what someone picked is sent: a folder with no pick follows its name.
    const picked = looks && look && (look.icon || look.colour) ? look : undefined;
    const draft = draftDocumentFolder({ groupId, name, parentId, createdBy, look: picked });
    setFolders((prev) => [...prev, draft]);
    setNewFolderId(draft.id);
    if (show) folderToShow.current = draft.id;
    try {
      await createDocumentFolder(supabase, { groupId, name, parentId, createdBy, id: draft.id, look: picked });
      return draft;
    } catch (e) {
      setFolders((prev) => prev.filter((f) => f.id !== draft.id));
      if (folderToShow.current === draft.id) folderToShow.current = null;
      reportError('Folder operation failed:', e);
      appToast.error("Couldn't create that folder");
      return null;
    }
  };

  // A new name, picture or colour and a delete apply locally first too; only a failure reloads.
  const changeFolder = (id: string, changes: Partial<FolderLookDraft>) => {
    const { name, icon, colour, showsExpiry } = changes;
    setFolders((prev) =>
      prev.map((f) =>
        f.id === id ? { ...f, ...(name === undefined ? null : { name }), ...(icon === undefined ? null : { icon }), ...(colour === undefined ? null : { color: colour }), ...(showsExpiry === undefined ? null : { shows_expiry: showsExpiry }) } : f
      )
    );
    void updateDocumentFolderLook(getClient(), id, changes).catch((e) => folderFailed(e, "Couldn't change that folder"));
  };

  // The New folder and Edit folder sheet. The folder is kept while the sheet
  // dismisses, so its title and picture hold.
  const [editing, setEditing] = useState<DocumentFolder | null>(null);
  const [folderSheetOpen, setFolderSheetOpen] = useState(false);
  const openFolderSheet = (folder: DocumentFolder | null) => {
    setEditing(folder);
    setFolderSheetOpen(true);
  };
  const folderSheet: FolderLookSheetProps = {
    open: folderSheetOpen,
    onOpenChange: setFolderSheetOpen,
    folder: editing,
    looks,
    onSave: (changes) => {
      if (editing) changeFolder(editing.id, changes);
      else void createFolder(changes.name ?? '', { icon: changes.icon ?? null, colour: changes.colour ?? null }, { show: true });
    },
  };

  /** The folder and everything under it. */
  const subtreeOf = (id: string) => folderDescendantIds(folders, id).add(id);

  const removeFolder = (id: string, withDocuments: boolean) => {
    const affected = subtreeOf(id);
    const inside = (d: UnifiedDocument) => d.folderId != null && affected.has(d.folderId);
    setFolders((prev) => prev.filter((f) => !affected.has(f.id)));
    // Unfile the documents through the store as well: it upserts whole rows,
    // so a store row still naming the deleted folder would be pushed back.
    // One in the bin too: its Undo must not bring it back into a folder that is gone.
    for (const d of page.allDocs) {
      if (d.storeId && inside(d) && !isBeingDeleted(d.key)) patchRow(d.storeId, { folder_id: null });
    }
    if (withDocuments) dropDocuments(docs.filter(inside));
    else setDocs((prev) => prev.map((d) => (inside(d) ? { ...d, folderId: null } : d)), { inStore: true });
    void deleteDocumentFolder(getClient(), folders, id).catch((e) => folderFailed(e, "Couldn't delete that folder"));
  };

  // The folder the delete sheet is about, read when it opens and kept while
  // the sheet dismisses, by which time the folder is gone. The sheet asks what
  // happens to the documents inside; deleting them with the folder takes a
  // second, explicit confirm.
  const [deleting, setDeleting] = useState<{ id: string; name: string; count: number } | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const askDeleteFolder = (id: string) => {
    const subtree = subtreeOf(id);
    feel.warn();
    setDeleting({
      id,
      name: folders.find((f) => f.id === id)?.name ?? 'this folder',
      count: docs.filter((d) => d.folderId != null && subtree.has(d.folderId)).length,
    });
    setDeleteOpen(true);
  };
  const deleteFolder = (withDocuments: boolean) => {
    if (!deleting) return;
    feel.remove?.();
    // Standing inside the folder being deleted (or under it) would leave the
    // view pointing at a folder that no longer exists.
    if (folderId && subtreeOf(deleting.id).has(folderId)) opts.leaveFolder();
    removeFolder(deleting.id, withDocuments);
  };

  // ── Moves ──────────────────────────────────────────────────────────────

  // The filing choreography: the row on its way out (folder:<id> or a file's
  // key) and the folder row on screen that receives it.
  const [leavingKey, setLeavingKey] = useState<string | null>(null);
  const [receivingFolderId, setReceivingFolderId] = useState<string | null>(null);
  const receive = (destination: string | null) => {
    if (destination === null || !view.childFolders.some((f) => f.id === destination)) return;
    setReceivingFolderId(destination);
    setTimeout(() => setReceivingFolderId(null), opts.receiveMs);
  };

  /** Shows files in their new folder now; the store already has the change. */
  const showFiled = (folderOf: ReadonlyMap<string, string | null>) =>
    setDocs(
      (prev) => prev.map((d) => (d.storeId && folderOf.has(d.storeId) ? { ...d, folderId: folderOf.get(d.storeId) ?? null } : d)),
      { inStore: true }
    );

  /**
   * Says where these went and offers the way back, once they are in their
   * folder. The Undo takes back only what still is where this move put it: a
   * newer move of the same file stands. `moved` is each one's id and list key.
   */
  const sayMoved = (
    words: string,
    moved: ReadonlyMap<string, string>,
    { into, landed, isThere, putBack }: { into: string | null; landed: Promise<void> | null; isThere: (id: string) => boolean; putBack: (ids: readonly string[]) => void }
  ) => {
    const undo = () => {
      const ids = [...moved.keys()].filter(isThere);
      if (ids.length === 0) {
        appToast.message('Moved again since then');
        return;
      }
      if (landed && into) opts.flight?.back(ids.map((id) => moved.get(id)!), into);
      putBack(ids);
    };
    if (landed && into) void landed.then(() => setTimeout(() => undoToast(words, undo, { ms: CARRY_FLIGHT.toastMs }), LANDED_REST_MS));
    else undoToast(words, undo, { ms: MOVE_UNDO_MS });
  };
  const documentIsIn = (id: string, place: string | null) => {
    const row = storedDocument(groupId, id);
    return !!row && (row.folder_id ?? null) === place;
  };

  const applyMove = (target: DocumentMoveTarget, destination: string | null) => {
    opts.beforeReflow?.();
    if (target.kind === 'document') {
      patchRow(target.id, { folder_id: destination });
      showFiled(new Map([[target.id, destination]]));
      return;
    }
    setFolders((prev) => prev.map((f) => (f.id === target.id ? { ...f, parent_id: destination } : f)));
    void moveDocumentFolder(getClient(), target.id, destination)
      .then(reload, (e) => folderFailed(e, "Couldn't move that folder"));
  };

  // A row filed out of the folder on screen first plays its exit, then the
  // data changes; a folder on screen that receives it swells and washes so
  // the eye lands where it went. The toast says where it went and offers the
  // way back.
  // `given`: it is on its way in already, let go over the folder by hand.
  const moveTo = (target: DocumentMoveTarget, destination: string | null, destinationName = folderName(destination), given: Promise<void> | null = null) => {
    const rowKey = target.kind === 'folder' ? folderKey(target.id) : docs.find((d) => d.storeId === target.id)?.key;
    const words = `Moved to ${destinationName}`;
    const say = (landed: Promise<void> | null) =>
      sayMoved(words, new Map([[target.id, rowKey ?? '']]), {
        into: destination,
        landed,
        isThere: (id) => (target.kind === 'document' ? documentIsIn(id, destination) : foldersNow.current.some((f) => f.id === id && (f.parent_id ?? null) === destination)),
        putBack: () => applyMove(target, target.from),
      });
    // One whose row and folder are both in view flies there instead.
    const landed = given ?? (rowKey && destination ? (opts.flight?.out([rowKey], destination) ?? null) : null);
    if (landed && rowKey) {
      // A folder that leaves the page moves the cards after it up, also the one it flies to. So it leaves once it is in.
      if (target.kind === 'folder') void landed.then(() => applyMove(target, destination));
      else applyMove(target, destination);
      say(landed);
      return;
    }
    const onScreen =
      target.kind === 'folder'
        ? view.childFolders.some((f) => f.id === target.id)
        : view.sections.some((s) => s.docs.some((d) => d.key === rowKey));
    // A search spans the whole tree, so there a moved row stays where it is.
    // In My files a filed document stays in view (HOUP-851).
    const leavesView = view.browsing && !view.inMyFiles && destination !== folderId && !!rowKey && onScreen;
    const land = () => {
      applyMove(target, destination);
      setLeavingKey(null);
      feel.commit();
      receive(destination);
    };
    if (leavesView && rowKey) {
      setLeavingKey(rowKey);
      setTimeout(land, ROW_LEAVE_MS);
    } else {
      land();
    }
    say(null);
  };

  // What the move sheet is filing, and where it sits now. Kept after the
  // sheet closes so its title doesn't change mid-dismiss; moveOpen drives it.
  const [moving, setMoving] = useState<DocumentMoveTarget | null>(null);
  const [moveOpen, setMoveOpen] = useState(false);
  const startMove = (target: DocumentMoveTarget) => {
    setMoving(target);
    setMoveOpen(true);
  };
  const startMoveFolder = (f: DocumentFolder) => startMove({ kind: 'folder', id: f.id, from: f.parent_id ?? null, name: f.name });
  /** An old file is taken into the store first, then filed. */
  const startMoveDocument = async (doc: UnifiedDocument) => {
    if (isFilable(doc) && doc.storeId) {
      startMove({ kind: 'document', id: doc.storeId, from: doc.folderId ?? null, name: documentName(doc) });
      return;
    }
    const row = await adopt(doc);
    if (row) startMove({ kind: 'document', id: row.id, from: null, name: documentName(doc) });
  };

  // Files every picked document into one folder. Store rows move at once; old
  // files are taken into the store first, then filed, same as a single move.
  // One toast covers the lot, and its Undo puts each back where it was.
  // `landed`: they are on their way in already, let go over the folder by hand.
  const fileDocuments = async (picked: UnifiedDocument[], destination: string | null, destinationName = folderName(destination), landed: Promise<void> | null = null) => {
    if (picked.length === 0) return;
    const keys = picked.map((d) => d.key);
    if (!landed && destination) landed = opts.flight?.out(keys, destination) ?? null;
    const from = new Map<string, string | null>();
    const moved = new Map<string, string>();
    const file = (id: string, was: string | null, key: string) => {
      from.set(id, was);
      moved.set(id, key);
      patchRow(id, { folder_id: destination });
    };
    opts.beforeReflow?.();
    for (const d of picked) if (d.storeId) file(d.storeId, d.folderId ?? null, d.key);
    showFiled(new Map([...from.keys()].map((id) => [id, destination])));
    // A flight has its own buzz and its own folder that opens.
    if (!landed) {
      feel.commit();
      receive(destination);
    }
    const old = picked.filter((d) => !d.storeId);
    if (old.length > 0) {
      const rows = await Promise.all(old.map((d) => adopt(d, { quiet: true })));
      // They leave the list only now: the rows close up once more.
      if (rows.some(Boolean)) opts.beforeReflow?.();
      for (const row of rows) if (row) file(row.id, null, storedDocumentKey(row.id));
      if (rows.some((row) => !row)) appToast.error("Couldn't move some files from bills and receipts");
    }
    if (from.size === 0) return;
    sayMoved(
      from.size === 1 ? `Moved to ${destinationName}` : `Moved ${documentCountLabel(from.size)} to ${destinationName}`,
      moved,
      {
        into: destination,
        landed,
        isThere: (id) => documentIsIn(id, destination),
        putBack: (ids) => {
          opts.beforeReflow?.();
          const back = new Map(ids.map((id) => [id, from.get(id) ?? null]));
          for (const [id, was] of back) patchRow(id, { folder_id: was });
          showFiled(back);
        },
      }
    );
  };

  /** Files dragged onto a folder are filed there, the same as Move to folder. Ones already in it stay. `landed` when the page shows them on their way in. */
  const dropOnFolder = (docKeys: string | readonly string[], destination: string | null, landed?: Promise<void>) => {
    const keys = new Set(typeof docKeys === 'string' ? [docKeys] : docKeys);
    void fileDocuments(docs.filter((d) => keys.has(d.key) && (d.folderId ?? null) !== destination), destination, undefined, landed);
  };

  /** A folder dragged onto another goes in it, or to the top level. */
  const dropFolder = (id: string, destination: string | null, landed?: Promise<void>) => {
    const folder = folders.find((f) => f.id === id);
    if (!folder || (folder.parent_id ?? null) === destination || !canMoveFolder(folders, id, destination)) return;
    moveTo({ kind: 'folder', id, from: folder.parent_id ?? null, name: folder.name }, destination, undefined, landed);
  };

  /** One tap to a folder the page named itself (the likely one), with no sheet. */
  const fileInto = (doc: UnifiedDocument, destination: string) => dropOnFolder(doc.key, destination);

  // ── Tidy ───────────────────────────────────────────────────────────────

  /** Writes what a tidy changed on a file (use-tidy.ts). One with a new folder flies into it when both are in view; ends when it is in. `quiet` for an Undo, which only puts it back. `still` is asked after the wait: false when someone filed it by hand meanwhile, and then nothing is written. Says whether it wrote. */
  const putTidied = async (id: string, patch: Partial<Document>, how: { quiet?: boolean; still?: () => boolean } = {}): Promise<boolean> => {
    const into = patch.folder_id;
    const key = docs.find((d) => d.storeId === id)?.key;
    // One file after the other: each gets its own flight, and none starts under a finger that carries one.
    if (!how.quiet && into) await opts.flight?.rest();
    if (how.still && !how.still()) return false;
    const landed = !how.quiet && into && key ? (opts.flight?.out([key], into) ?? null) : null;
    if (into !== undefined) opts.beforeReflow?.();
    patchRow(id, patch);
    if (into === undefined) return true;
    showFiled(new Map([[id, into ?? null]]));
    if (landed) await landed;
    else if (!how.quiet) receive(into ?? null);
    return true;
  };

  /** Takes away a folder a tidy made once nothing is left in it. `leaving` is the file that is going out. */
  const dropEmptyFolder = (id: string, leaving: string) => {
    if (docs.some((d) => d.folderId === id && d.storeId !== leaving) || folders.some((f) => f.parent_id === id)) return;
    if (folderId === id) opts.leaveFolder();
    removeFolder(id, false);
  };

  // ── Select mode ────────────────────────────────────────────────────────

  // A tap ticks a document instead of opening it, and the bar at the foot
  // files or deletes every ticked one at once. Keyed by the merged list's
  // key, so old files can be ticked too. Ticks survive browsing between
  // folders, so a selection can gather files from anywhere.
  const [selecting, setSelecting] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState<ReadonlySet<string>>(new Set());
  const selectedDocs = useMemo(() => docs.filter((d) => selectedKeys.has(d.key)), [docs, selectedKeys]);
  const startSelect = (doc: UnifiedDocument) => {
    feel.select?.();
    setSelecting(true);
    setSelectedKeys(new Set([doc.key]));
  };
  const toggleSelect = (doc: UnifiedDocument) => {
    feel.select?.();
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (!next.delete(doc.key)) next.add(doc.key);
      return next;
    });
  };
  /** Ticks exactly these: a mouse drew a box round them, or clicked with shift or ctrl. None ends select mode. */
  const setSelect = (keys: readonly string[]) => {
    setSelecting(keys.length > 0);
    setSelectedKeys(new Set(keys));
  };
  // Stable, so a page can end select mode from a key or Back listener.
  const exitSelect = useCallback(() => {
    setSelecting(false);
    setSelectedKeys(new Set());
  }, []);

  // What the bulk move sheet is filing, read when it opens so its title holds
  // while it dismisses (the selection clears the moment a folder is picked).
  // It checks where the ticked documents sit, when they all sit in one place;
  // spread across folders, no row is current.
  const [bulk, setBulk] = useState<{ count: number; from: string | null | undefined }>({ count: 0, from: undefined });
  const [bulkOpen, setBulkOpen] = useState(false);
  const openBulkMove = () => {
    const places = new Set(selectedDocs.map((d) => d.folderId ?? null));
    setBulk({ count: selectedDocs.length, from: places.size === 1 ? [...places][0] : undefined });
    setBulkOpen(true);
  };

  const deleteSelected = async () => {
    const picked = selectedDocs;
    if (picked.length === 0) return;
    const confirmed = await dialog.confirm({
      title: `Delete ${documentCountLabel(picked.length)}?`,
      message: `${
        picked.some((d) => !d.storeId)
          ? 'Files from bills and receipts are removed from those too.'
          : 'They are deleted for everyone in the household.'
      } This can’t be undone.`,
      destructive: true,
    });
    if (!confirmed) return;
    exitSelect();
    dropDocuments(picked);
  };

  // "New folder" inside a move sheet: the folder is made where the person is
  // browsing, same as the header's New folder, and shows at once. The files
  // go in once the insert lands, since a document can't point at a folder the
  // server hasn't stored yet.
  const createThen = (name: string, file: (folder: DocumentFolder) => void) =>
    void createFolder(name).then((created) => {
      if (created) file(created);
    });

  // ── Just me ────────────────────────────────────────────────────────────

  // HOUP-851: Just me changes at once, like every switch, and flips back if
  // the server refuses (a file a cost line or a shop also names). Says whether
  // the server took it.
  const setJustMe = async (doc: UnifiedDocument, next: boolean): Promise<boolean> => {
    const id = doc.storeId;
    if (!id) return false;
    const show = (value: boolean) => setDocs((prev) => prev.map((d) => (d.key === doc.key ? { ...d, private: value } : d)));
    show(next);
    const problem = await setDocumentJustMe(getClient(), id, next);
    if (problem) {
      show(!next);
      dialog.alert('Just me', problem);
      return false;
    }
    // The server has it; keep this device's copy in step.
    patchRow(id, { private: next });
    return true;
  };
  /** The Just me switch of a file, for the person who added it; null hides it. */
  const justMeSwitch = (doc: UnifiedDocument | null) =>
    opts.justMe && doc?.storeId && userId && doc.uploadedBy === userId && doc.source !== 'grocery'
      ? { checked: doc.private === true, onChange: (next: boolean) => setJustMe(doc, next) }
      : null;

  // Pinned files (HOUP-1138). A pin is the household's, like the file.
  const pins = useModules().server('documents.pins');
  /** The Pin item of a file's menu; null where the server has no pins, or for a file with no row of its own yet. */
  const pinOf = (doc: UnifiedDocument): { pinned: boolean; toggle: () => void } | null => {
    const id = doc.storeId;
    if (!pins || !id) return null;
    return {
      pinned: !!doc.pinnedAt,
      toggle: () => {
        feel.commit();
        opts.beforeReflow?.();
        patchRow(id, { pinned_at: doc.pinnedAt ? null : new Date().toISOString() });
      },
    };
  };

  return {
    adopt,
    pinOf,
    createFolder,
    /** The folder made last, so its card is never left behind "Show all". */
    newFolderId,
    /** The folder whose card the page brings into view and then empties; null when there is none. */
    folderToShow,
    newFolder: () => openFolderSheet(null),
    editFolder: (folder: DocumentFolder) => openFolderSheet(folder),
    /** The New folder and Edit folder sheet, as props. */
    folderSheet,
    askDeleteFolder,
    startMove,
    startMoveFolder,
    startMoveDocument,
    dropOnFolder,
    dropFolder,
    fileInto,
    dropDocuments,
    binWithUndo,
    /** For use-tidy.ts. Its folders are made at the top level. */
    tidy: { put: putTidied, makeFolder: (name: string) => createFolder(name, undefined, { parentId: null }), dropEmptyFolder },
    justMeSwitch,
    leavingKey,
    receivingFolderId,
    /** The delete-folder sheet, as props. */
    deleteFolderSheet: {
      open: deleteOpen,
      onOpenChange: setDeleteOpen,
      folderName: deleting?.name ?? 'this folder',
      documentCount: deleting?.count ?? 0,
      onDelete: deleteFolder,
    },
    /** The move sheet for one file or folder, as props. */
    moveSheet: {
      open: moveOpen,
      onOpenChange: setMoveOpen,
      folders,
      // Moving a folder must not offer its own subtree as a destination.
      movingFolderId: moving?.kind === 'folder' ? moving.id : null,
      currentFolderId: moving?.from ?? null,
      title: moving?.kind === 'folder' ? 'Move folder to' : 'Move document to',
      itemName: moving?.name ?? null,
      onSelect: (destination: string | null) => {
        if (moving) moveTo(moving, destination, folderName(destination));
      },
      onCreateAndMove: (name: string) => {
        if (moving) createThen(name, (folder) => moveTo(moving, folder.id, folder.name));
      },
    },
    /** The move sheet for every ticked file, as props. */
    bulkMoveSheet: {
      open: bulkOpen,
      onOpenChange: setBulkOpen,
      folders,
      movingFolderId: null,
      currentFolderId: bulk.from,
      title: `Move ${documentCountLabel(bulk.count)} to`,
      itemName: null,
      onSelect: (destination: string | null) => {
        const picked = selectedDocs;
        exitSelect();
        void fileDocuments(picked, destination);
      },
      onCreateAndMove: (name: string) => {
        const picked = selectedDocs;
        exitSelect();
        createThen(name, (folder) => void fileDocuments(picked, folder.id, folder.name));
      },
    },
    /** Select mode and the bar at the foot. */
    select: {
      on: selecting,
      keys: selectedKeys,
      start: startSelect,
      toggle: toggleSelect,
      set: setSelect,
      exit: exitSelect,
      openMove: openBulkMove,
      moveOpen: bulkOpen,
      removeAll: deleteSelected,
      label: selectedKeys.size === 0 ? 'Tap documents to select' : `${selectedKeys.size} selected`,
    },
  };
}

export type DocumentFiling = ReturnType<typeof useDocumentFiling>;
