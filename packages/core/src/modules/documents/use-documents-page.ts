'use client';

// What the Documents page shows beside the store's own files, read once for
// the phone and the web page (HOUP-1042): the legacy bill and receipt files,
// the files' links, the cost lines they name, their reminders, the group's
// tags and its folders. It goes through useServerRead, so a page opens with
// the last answer (this run, or this device after a cold start) and draws
// again only when the server's answer differs. It used to live in each page's
// own state, start after the page drew, and re-run every time a store row
// changed; when it landed it rebuilt every row, and the list redrew and
// jumped about a second after the page opened.

import { useCallback, useMemo, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { CostItem, Document, DocumentFolder, DocumentLink } from '../../types';
import { missingNames } from '../../data/use-read-for-missing';
import { useServerRead } from '../../data/use-server-read';
import { listCostItems } from '../costs/cost-items';
import { listDocumentReminderTasks } from '../../reminders';
import { listDocumentTags, listLegacyDocuments, listLinksForGroup, mergeUnifiedDocuments, unifiedStoreDocuments, type UnifiedDocument } from './documents';
import { listDocumentFolders } from './document-folders';
import { documentReminderMap } from './document-list-view';
import { useBinnedDocuments } from './document-bin';

interface DocumentsPageReads {
  legacy: UnifiedDocument[];
  links: DocumentLink[];
  costItems: CostItem[];
  reminderByDoc: Record<string, string>;
  tags: string[];
  folders: DocumentFolder[];
}

const folderIds = (folders: DocumentFolder[]) => new Set(folders.map((f) => f.id));

const NONE: DocumentsPageReads = { legacy: [], links: [], costItems: [], reminderByDoc: {}, tags: [], folders: [] };

type ListEdit = (list: UnifiedDocument[]) => UnifiedDocument[];
/** A page edit; `rows` is the store's rows when the page also wrote the change to the store. */
interface PageEdit {
  edit: ListEdit;
  rows: Document[] | null;
}
const NO_EDITS: PageEdit[] = [];

export interface DocumentsPage {
  /** The store's files and the legacy ones, with the page's unsaved edits on top. */
  docs: UnifiedDocument[];
  /** `docs` with the files in the bin as well, which an Undo can still bring back. */
  allDocs: UnifiedDocument[];
  /**
   * Changes the list at once (a delete, a move, Just me) while the server saves it. The next read drops it;
   * with `inStore` (the page wrote the same change to the store first) the next store change does too.
   */
  setDocs: (edit: ListEdit, opts?: { inStore?: boolean }) => void;
  links: DocumentLink[];
  costItems: CostItem[];
  reminderByDoc: Record<string, string>;
  tags: string[];
  folders: DocumentFolder[];
  setFolders: (edit: (folders: DocumentFolder[]) => DocumentFolder[]) => void;
  /** True until the reads have an answer to draw: none kept from before and none landed. */
  loading: boolean;
  /** A read failed before the store opened (offline): the page stops waiting for the store. */
  readFailed: boolean;
  /** Reads again; resolves once the answer is in, rejects when a read fails. */
  load: () => Promise<void>;
}

export interface DocumentsPageOptions {
  groupId: string | null;
  /** The person: links and reminders can name their Just me files, so the kept answer is theirs alone. */
  userId: string | null;
  /** The store's rows (useRows), drawn as they are with no read. */
  storeRows: Document[];
  /** A stable getter (a module function). */
  getClient: () => SupabaseClient;
  /** documents.costs: legacy bill files and cost lines. */
  costs: boolean;
  /** documents.groceries: legacy grocery receipts. */
  groceries: boolean;
  /** The store's own files can draw (useStoreDrawable). */
  storeReady: boolean;
  /** A read the page did not await failed (offline): the last answer stays. */
  onError?: (error: unknown) => void;
}

export function useDocumentsPage(opts: DocumentsPageOptions): DocumentsPage {
  const { groupId, userId, storeRows, getClient, costs, groceries } = opts;
  // The reads start as the page mounts, beside the store opening: they no
  // longer need its rows, since the legacy files merge with them in render.
  const scope = groupId && userId ? `${groupId}.${userId}` : null;
  const read = useCallback(async (): Promise<DocumentsPageReads> => {
    if (!groupId) return NONE;
    const supabase = getClient();
    const [legacy, links, costItems, reminders, tags, folders] = await Promise.all([
      listLegacyDocuments(supabase, groupId, { costs, groceries }),
      listLinksForGroup(supabase, groupId),
      costs ? listCostItems(supabase, groupId) : Promise.resolve([] as CostItem[]),
      listDocumentReminderTasks(supabase, groupId),
      listDocumentTags(supabase, groupId),
      listDocumentFolders(supabase, groupId),
    ]);
    return { legacy, links, costItems, reminderByDoc: documentReminderMap(reminders), tags, folders };
  }, [groupId, getClient, costs, groceries]);

  // Edits the page made since the last answer, in order, played over the list
  // each render. A landed read drops them all: the server has them now, or
  // refused them. An edit that only shows a change the page also wrote to the
  // store (a move) goes as soon as the store's rows change, so a later change
  // from another device shows; a delete or Just me waits for the read.
  const [edits, setEdits] = useState<PageEdit[]>(NO_EDITS);
  const dropEdits = useCallback(() => setEdits((prev) => (prev.length === 0 ? prev : NO_EDITS)), []);
  const rowsRef = useRef(storeRows);
  rowsRef.current = storeRows;
  // Offline before the store opens (an empty saved copy waits for the server):
  // a failed read ends the page's wait, so it can say what it has.
  const storeReadyRef = useRef(opts.storeReady);
  storeReadyRef.current = opts.storeReady;
  const [readFailed, setReadFailed] = useState(false);
  const onLand = dropEdits;
  const onErrorRef = useRef(opts.onError);
  onErrorRef.current = opts.onError;
  const onError = useCallback((e: unknown) => {
    if (!storeReadyRef.current) setReadFailed(true);
    onErrorRef.current?.(e);
  }, []);
  const missing = useCallback(
    (data: unknown) => missingNames(storeRows.map((r) => (r.deleted ? null : r.folder_id)), folderIds((data as DocumentsPageReads).folders)),
    [storeRows]
  );
  const reads = useServerRead('documents.page', scope, read, {
    keep: true,
    variant: `${costs ? 'c' : ''}${groceries ? 'g' : ''}`,
    onError,
    onLand,
    missing,
  });
  const data = reads.data ?? NONE;

  const storeDocs = useMemo(() => unifiedStoreDocuments(storeRows), [storeRows]);
  const merged = useMemo(() => mergeUnifiedDocuments(storeDocs, data.legacy), [storeDocs, data.legacy]);
  const liveEdits = useMemo(() => {
    const live = edits.filter((e) => !e.rows || e.rows === storeRows);
    return live.length === edits.length ? edits : live;
  }, [edits, storeRows]);
  // A file in a folder this answer lacks shows at the top level until the read
  // that brings the folder, never in no list at all.
  const { folders } = data;
  const landed = reads.data !== null;
  const placed = useMemo(() => {
    const list = liveEdits.reduce((l, e) => e.edit(l), merged);
    if (!landed) return list;
    const known = folderIds(folders);
    const lost = (d: UnifiedDocument) => !!d.folderId && !known.has(d.folderId);
    return list.some(lost) ? list.map((d) => (lost(d) ? { ...d, folderId: null } : d)) : list;
  }, [merged, liveEdits, folders, landed]);
  const binned = useBinnedDocuments();
  const docs = useMemo(() => (binned.size === 0 ? placed : placed.filter((d) => !binned.has(d.key))), [placed, binned]);
  const setDocs = useCallback((edit: ListEdit, opts?: { inStore?: boolean }) => {
    const entry: PageEdit = { edit, rows: opts?.inStore ? rowsRef.current : null };
    setEdits((prev) => [...prev, entry]);
  }, []);
  const { update } = reads;
  const setFolders = useCallback(
    (edit: (folders: DocumentFolder[]) => DocumentFolder[]) => update((d) => ({ ...d, folders: edit(d.folders) })),
    [update]
  );

  return {
    docs,
    allDocs: placed,
    setDocs,
    links: data.links,
    costItems: data.costItems,
    reminderByDoc: data.reminderByDoc,
    tags: data.tags,
    folders: data.folders,
    setFolders,
    loading: reads.loading,
    readFailed,
    load: reads.refresh,
  };
}
