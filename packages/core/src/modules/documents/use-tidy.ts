'use client';

// Tidy, for both apps (Guy's picks tidy B, C and one A of Dec 23 2026).
//
// `useTidy` tidies many files at once (HOUP-1133): it asks the server about
// the files nobody named or filed, a few at a time, and changes each as its
// answer comes: the name swaps, the tags land and the file goes into its
// folder. The list at the end says what changed, with an Undo for each file.
//
// `useTidyFile` tidies one file (HOUP-1134): it shows every line it would
// change, each can be changed by hand or told in words, and nothing is written
// until Save.
//
// What a tidy may change is tidy.ts; how a file moves is useDocumentFiling.

import { useEffect, useMemo, useRef, useState } from 'react';
import { use$ } from '@legendapp/state/react';
import { observable } from '@legendapp/state';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { DocType, Document, DocumentFolder } from '../../types';
import type { ApiClient } from '../../api-client';
import { appToast } from '../../app-toast';
import { useModules } from '../../modules-store';
import { syncDocumentReminder } from '../../reminders';
import { NAME_SWAP } from '../../pop-motion';
import { reportError } from '../../report';
import { isBinned, useBinnedDocuments } from './document-bin';
import { DOC_TYPE_PICKER_OPTIONS, documentBucket, storedDocumentKey } from './documents';
import { isImageFilename } from './document-parts';
import { MY_FILES_VIEW } from './document-folders';
import { cappedCards } from './folder-cards';
import type { FolderIcon } from './folder-glyphs';
import { folderFace } from './folder-look';
import { sameFolderName } from './file-reading';
import {
  filesToTidy,
  runTidy,
  tidyLines,
  tidyPatch,
  tidyUndoPatch,
  type TidyField,
  type TidySuggestion,
} from './tidy';
import { storedDocument } from './stored-document';
import { NO_FOLDER, tidyDraft, tidyDraftChanged, tidyDraftLines, tidyDraftPatch, tidyPaper, toldName, type TidyDraft, type TidySwitch } from './tidy-draft';
import type { DocumentFiling } from './use-document-filing';
import { useSignedFile } from './use-signed-file';

/** Long enough for a model to read a policy's first pages; the server stops at 60 s. */
const READ_TIMEOUT_MS = 60_000;
/** The new name is read before its file sets off (the mock's waits: in a run, and for one file). */
const NAMED_MS = { run: 300, one: 420 };
/** A new folder's card has sprung open. */
const FOLDER_IN_MS = 260;
/** The last file is in before the list comes up. */
const LIST_AFTER_MS = 500;
/** The sheet is out of the way before the file moves. */
const SHEET_AWAY_MS = 260;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** One file a run changed, as the list shows it. */
export interface TidiedFile {
  docId: string;
  title: string;
  docType: DocType;
  /** The name it had, when the tidy gave it a new one. */
  was: string | null;
  /** The folder it went into. */
  folder: string | null;
  /** A folder this run made for it. */
  madeFolderId: string | null;
  before: Partial<Document>;
  wrote: Partial<Document>;
  undone: boolean;
}

interface TidyRun {
  groupId: string;
  /** 'seen' once its list is closed: the list keeps its rows while the sheet slides away. */
  state: 'running' | 'done' | 'seen';
  asked: number;
  total: number;
  /** Files a next run can ask about. */
  waiting: number;
  files: TidiedFile[];
}

// Outside the hook: a run goes on when the person leaves Documents, and its
// list is there when they come back.
const run$ = observable<TidyRun | null>(null);
/** The file whose name changes right now. */
const renaming$ = observable<string | null>(null);
let stop: AbortController | null = null;
/** Files asked about since the app started: the next run starts with the others. */
const asked = new Set<string>();

const folderNameKey = (name: string) => name.trim().toLowerCase();
const nameOf = (doc: Pick<Document, 'title' | 'filename'>) => doc.title || doc.filename;

function askAbout(api: ApiClient, id: string, more: { newFolders?: string[]; tell?: string }): Promise<TidySuggestion> {
  return api.json<TidySuggestion>('/api/documents/tidy', { method: 'POST', body: JSON.stringify({ id, ...more }) }, { timeoutMs: READ_TIMEOUT_MS });
}

/** Lays a tidy on one file the way a person can follow: its name and facts first, then it goes into its folder. Gives what it wrote: a folder chosen by hand meanwhile stands. */
async function showTidied(filing: DocumentFiling, doc: Document, patch: Partial<Document>, readMs: number): Promise<Partial<Document>> {
  const { folder_id: folderId, ...facts } = patch;
  if (Object.keys(facts).length > 0) {
    if (facts.title) {
      // The old name leaves first (NameSwap).
      renaming$.set(doc.id);
      await wait(NAME_SWAP.outMs);
    }
    void filing.tidy.put(doc.id, facts);
    await wait(readMs);
  }
  const still = () => {
    const now = storedDocument(doc.group_id, doc.id);
    return !!now && !isBinned(storedDocumentKey(doc.id)) && (now.folder_id ?? null) === (doc.folder_id ?? null);
  };
  const filed = folderId !== undefined && (await filing.tidy.put(doc.id, { folder_id: folderId }, { still }));
  if (renaming$.peek() === doc.id) renaming$.set(null);
  return filed ? patch : facts;
}

/**
 * The expiry reminder follows the date and the name, as on the edit sheet.
 * `follow`: a run over many files only gives a dated one its file's new name.
 * It adds none, and leaves alone a to-do that someone made for a file with no date.
 */
async function moveReminder(getClient: () => SupabaseClient, was: Document, wrote: Partial<Document>, follow: boolean): Promise<void> {
  const now = { ...was, ...wrote };
  const renamed = wrote.title !== undefined && !!was.expiry_date;
  if (follow ? !(renamed && now.expiry_date) : !renamed && wrote.expiry_date === undefined) return;
  await syncDocumentReminder(getClient(), {
    id: was.id,
    groupId: was.group_id,
    name: nameOf(now),
    expiryDate: now.expiry_date,
    was: { name: nameOf(was), expiryDate: was.expiry_date },
    follow,
  }).catch((e: unknown) => reportError('[documents] could not move a reminder', e instanceof Error ? e.message : String(e)));
}

/** For tests: no run, and no file asked about yet. */
export function resetTidy(): void {
  stop?.abort();
  stop = null;
  run$.set(null);
  renaming$.set(null);
  asked.clear();
}

/** The words under a file's name in the list: "was scan0031, now in Car". */
export function tidiedWords(file: Pick<TidiedFile, 'was' | 'folder' | 'wrote'>): string {
  const parts = [file.was ? `was ${file.was}` : null, file.folder ? `now in ${file.folder}` : null].filter((p): p is string => !!p);
  if (parts.length === 0) {
    if (file.wrote.tags) parts.push(`tagged ${file.wrote.tags.join(', ')}`);
    else parts.push('details filled in');
  }
  const words = parts.join(', ');
  // A name is quoted as it was, a sentence starts with a capital.
  return file.was ? words : words[0].toUpperCase() + words.slice(1);
}

export interface TidyOptions {
  api: ApiClient;
  getClient: () => SupabaseClient;
  groupId: string | null;
  /** The store's rows (useRows). */
  rows: readonly Document[];
  folders: readonly DocumentFolder[];
  /** The open folder: a tidy there keeps to its files. */
  folderId: string | null;
  filing: DocumentFiling;
}

export function useTidy({ api, getClient, groupId, rows, folders, folderId, filing }: TidyOptions) {
  const on = useModules().server('documents.tidy');
  const stored = use$(run$);
  const run = stored && stored.groupId === groupId ? stored : null;
  const renaming = use$(renaming$);
  // A run outlives the render that started it: it works with what the page shows now.
  const live = useRef({ groupId, filing, folders });
  useEffect(() => {
    live.current = { groupId, filing, folders };
  });
  // Another household is open now: what is left of the run would land there.
  useEffect(() => {
    const now = run$.peek();
    if (groupId && now?.state === 'running' && now.groupId !== groupId) stop?.abort();
  }, [groupId]);
  const binned = useBinnedDocuments();
  const here = useMemo(
    () => (folderId === null && binned.size === 0 ? rows : rows.filter((d) => (folderId === null || d.folder_id === folderId) && !binned.has(storedDocumentKey(d.id)))),
    [rows, folderId, binned]
  );
  const open = useMemo(() => (on && folderId !== MY_FILES_VIEW ? filesToTidy(here).total : 0), [on, here, folderId]);

  const start = async () => {
    if (!groupId || run$.peek()?.state === 'running') return;
    const fresh = here.filter((d) => !asked.has(d.id));
    const picked = filesToTidy(filesToTidy(fresh).total > 0 ? fresh : here);
    if (picked.files.length === 0) return;
    const mine = new AbortController();
    stop = mine;
    run$.set({ groupId, state: 'running', asked: 0, total: picked.files.length, waiting: picked.total - picked.files.length, files: [] });
    const update = (change: (run: TidyRun) => Partial<TidyRun>) => {
      const now = run$.peek();
      if (now && stop === mine) run$.set({ ...now, ...change(now) });
    };

    // When another household opens, the file on its way still finishes in its own.
    let own = live.current;
    const page = () => (own = live.current.groupId === groupId ? live.current : own);

    // Two files for one new folder make it once.
    const made = new Map<string, Promise<DocumentFolder | null>>();
    const madeIds = new Set<string>();
    const makeFolder = (name: string) => {
      const known = page().folders.find((f) => sameFolderName(f.name, name));
      if (known) return Promise.resolve(known);
      const key = folderNameKey(name);
      if (!made.has(key)) {
        made.set(
          key,
          page().filing.tidy.makeFolder(name).then(async (folder) => {
            if (folder) {
              madeIds.add(folder.id);
              await wait(FOLDER_IN_MS);
            }
            return folder;
          })
        );
      }
      return made.get(key)!;
    };

    // Answers come three at a time; the files change one after the other.
    let turn: Promise<void> = Promise.resolve();
    const lay = async (doc: Document, suggestion: TidySuggestion | null) => {
      // Stopped: the file on its way finishes, the ones behind it stay as they are.
      if (mine.signal.aborted) return;
      asked.add(doc.id);
      const look = () => {
        const row = isBinned(storedDocumentKey(doc.id)) ? undefined : storedDocument(groupId, doc.id);
        return { row, lines: suggestion && row ? tidyLines(row, suggestion, 'all') : [] };
      };
      let { row, lines } = look();
      if (row && lines.length > 0) {
        const place = lines.find((l) => l.field === 'folder')?.to;
        const known = place && 'folderId' in place ? (page().folders.find((f) => f.id === place.folderId) ?? null) : null;
        const fresh = place && 'newFolder' in place ? await makeFolder(place.newFolder) : null;
        // Making a folder takes a moment, in which a person can change the file.
        if (fresh) ({ row, lines } = look());
        const patch = tidyPatch(lines, () => fresh?.id ?? null);
        const wrote = row && Object.keys(patch).length > 0 ? await showTidied(page().filing, row, patch, NAMED_MS.run) : {};
        if (fresh && madeIds.has(fresh.id) && wrote.folder_id !== fresh.id) {
          // Its file went elsewhere: no empty folder stays, and the next file for it makes it again.
          made.delete(folderNameKey(fresh.name));
          page().filing.tidy.dropEmptyFolder(fresh.id, doc.id);
        }
        if (row && Object.keys(wrote).length > 0) {
          void moveReminder(getClient, row, wrote, true);
          const had = row;
          const before = Object.fromEntries(Object.keys(wrote).map((k) => [k, had[k as keyof Document] ?? null])) as Partial<Document>;
          const file: TidiedFile = {
            docId: row.id,
            title: wrote.title ?? nameOf(row),
            docType: wrote.doc_type ?? row.doc_type,
            was: wrote.title ? nameOf(row) : null,
            folder: wrote.folder_id ? ((known ?? fresh)?.name ?? null) : null,
            madeFolderId: wrote.folder_id && madeIds.has(wrote.folder_id) ? wrote.folder_id : null,
            before,
            wrote,
            undone: false,
          };
          update((r) => ({ files: [...r.files, file] }));
        }
      }
      update((r) => ({ asked: r.asked + 1 }));
    };
    const { failed } = await runTidy({
      files: picked.files as Document[],
      ask: (doc, newFolders) => askAbout(api, doc.id, { newFolders }),
      onAnswer: (doc, suggestion) => (turn = turn.then(() => lay(doc, suggestion)).catch((e: unknown) => reportError('[documents] could not tidy a file', e))),
      signal: mine.signal,
    });
    await turn;
    if (stop !== mine) return;
    stop = null;
    const done = run$.peek();
    if (!done || done.files.length === 0) {
      run$.set(null);
      if (mine.signal.aborted) return;
      if (failed > 0) appToast.error(failed === picked.files.length ? "Couldn't read your files. Try again." : "Couldn't read some files");
      else appToast.message('Nothing to tidy: these files say too little to name or file them');
      return;
    }
    await wait(LIST_AFTER_MS);
    run$.set({ ...done, state: 'done' });
  };

  const undo = (docId: string) => {
    const file = run$.peek()?.files.find((f) => f.docId === docId);
    if (!file || file.undone || !groupId) return;
    const row = storedDocument(groupId, docId);
    const patch = row ? tidyUndoPatch(file.before, file.wrote, row) : {};
    if (row && Object.keys(patch).length > 0) {
      void filing.tidy.put(docId, patch, { quiet: true });
      void moveReminder(getClient, row, patch, true);
    }
    run$.set((r) => r && { ...r, files: r.files.map((f) => (f.docId === docId ? { ...f, undone: true } : f)) });
    // A folder the run made goes again with the last file in it.
    if (file.madeFolderId) filing.tidy.dropEmptyFolder(file.madeFolderId, docId);
  };

  const running = run?.state === 'running';
  return {
    /** This server can tidy. */
    on,
    /** The Tidy chip over the files, or null when there is nothing to tidy. */
    chip: running
      ? { label: `Tidying ${Math.min(run.asked + 1, run.total)} of ${run.total}`, running: true, hint: 'Stop tidying', press: () => stop?.abort() }
      : open > 0
        ? { label: 'Tidy', running: false, hint: open === 1 ? 'Tidy one file' : `Tidy ${open} files`, press: () => void start() }
        : null,
    /** What the last run changed. */
    list: {
      open: run?.state === 'done',
      files: run?.files ?? [],
      title: run?.files.length === 1 ? '1 file tidied' : `${run?.files.length ?? 0} files tidied`,
      waiting: run?.waiting ?? 0,
      undo,
      close: () => run$.set((r) => (r?.state === 'done' ? { ...r, state: 'seen' } : r)),
      more: () => {
        run$.set((r) => r && { ...r, state: 'seen' });
        setTimeout(() => void start(), SHEET_AWAY_MS);
      },
    },
    /** The file whose name changes right now (its row draws a NameSwap), or null. */
    renamingId: renaming,
  };
}
export type Tidy = ReturnType<typeof useTidy>;
export type TidyList = Tidy['list'];
export type TidyChipFacts = NonNullable<Tidy['chip']>;

// ── One file ─────────────────────────────────────────────────────────────────

/** One choice on a line of the sheet: a type, or a folder. */
export interface TidyChoice {
  key: string;
  label: string;
  /** A folder's picture; null for a type and for "Not in a folder". */
  icon: FolderIcon | null;
  on: boolean;
  pick: () => void;
}

export interface TidyFileOptions {
  api: ApiClient;
  getClient: () => SupabaseClient;
  /** The stored file; null closes the sheet. */
  doc: Document | null;
  folders: readonly DocumentFolder[];
  filing: DocumentFiling;
  onClose: () => void;
}

export function useTidyFile({ api, getClient, doc, folders, filing, onClose }: TidyFileOptions) {
  // The file as the sheet opened on it, kept while the sheet slides away.
  const [was, setWas] = useState<Document | null>(doc);
  const [draft, setDraft] = useState<TidyDraft | null>(null);
  const [state, setState] = useState<'reading' | 'ready' | 'failed'>('reading');
  const [editing, setEditing] = useState<TidyField | null>(null);
  const [allFolders, setAllFolders] = useState(false);
  /** The change on each line a person switched back, and whether it was theirs. */
  const [setAside, setSetAside] = useState<Partial<TidyDraft>>({});
  const theirs = useRef(new Set<TidyField>());
  /** Lines the person set by hand: a new answer leaves them. */
  const mine = useRef(new Set<TidyField>());
  /** The ask on its way: an answer to an older one is dropped. */
  const ask = useRef(0);
  /** Save was pressed: the button stays under a second tap while the sheet slides away. */
  const saved = useRef(false);

  const picture = useSignedFile(getClient, was && isImageFilename(was.filename) ? was.storage_path : null, was ? documentBucket(was.source) : null);

  const read = async (of: Document, tell?: string) => {
    const n = ++ask.current;
    setState('reading');
    try {
      const suggestion = await askAbout(api, of.id, { newFolders: [], tell });
      if (ask.current !== n) return;
      setDraft((now) => tidyDraft(of, suggestion, { now, keep: mine.current }));
      setState('ready');
    } catch (e) {
      if (ask.current !== n) return;
      reportError('[documents] could not tidy a file', e instanceof Error ? e.message : String(e));
      setDraft((now) => now ?? tidyDraft(of, null));
      setState('failed');
    }
  };
  const openId = doc?.id ?? null;
  useEffect(() => {
    if (!doc) {
      ask.current++;
      return;
    }
    mine.current = new Set();
    saved.current = false;
    // A copy: Save changes the store's own object while the sheet slides away.
    setWas({ ...doc });
    setDraft(null);
    setEditing(null);
    setAllFolders(false);
    setSetAside({});
    void read(doc);
    // Once for each file the sheet opens on, not for each change to its row.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId]);

  const set = <F extends TidyField>(field: F, value: TidyDraft[F]) => {
    mine.current.add(field);
    setDraft((d) => d && { ...d, [field]: value });
  };
  const changed = was && draft ? tidyDraftChanged(was, draft) : new Set<TidyField>();
  /** Between the change on a line and what the file holds. */
  const switchLine = (field: TidyField) => {
    if (!was || !draft) return;
    setEditing(null);
    if (changed.has(field)) {
      if (mine.current.has(field)) theirs.current.add(field);
      else theirs.current.delete(field);
      setSetAside((now) => ({ ...now, [field]: draft[field] }));
      set(field, tidyDraft(was, null)[field]);
    } else if (field in setAside) {
      set(field, setAside[field] as TidyDraft[typeof field]);
      // The Assistant's own change is open to its next answer again.
      if (!theirs.current.has(field)) mine.current.delete(field);
    }
  };
  const patch = was && draft ? tidyDraftPatch(was, draft) : {};
  const makes = draft?.folder && 'newFolder' in draft.folder ? draft.folder.newFolder : null;
  const inFolder = draft?.folder && 'folderId' in draft.folder ? draft.folder.folderId : null;
  /** A tap on a choice sets the line and closes it. */
  const choose = <F extends TidyField>(field: F, value: TidyDraft[F]) => () => {
    set(field, value);
    setEditing(null);
  };
  const typeChoices: TidyChoice[] = !draft || editing !== 'docType' ? [] : DOC_TYPE_PICKER_OPTIONS.map((o) => ({ key: o.value, label: o.primary, icon: null, on: o.value === draft.docType, pick: choose('docType', o.value as DocType) }));
  const folderChoices = (): { choices: TidyChoice[]; more: number } => {
    if (!draft || editing !== 'folder') return { choices: [], more: 0 };
    // The one it is in and the one it would go to lead, so both show before "Show all".
    const leads = [inFolder, was?.folder_id].filter((id): id is string => !!id);
    const ordered = [...folders].sort((a, b) => Number(leads.includes(b.id)) - Number(leads.includes(a.id)));
    const { cards: shown, total } = cappedCards(ordered, allFolders);
    const choices: TidyChoice[] = shown.map((f) => ({ key: f.id, label: f.name, icon: folderFace(f).icon, on: f.id === inFolder, pick: choose('folder', { folderId: f.id }) }));
    if (makes) choices.unshift({ key: 'new', label: `New: ${makes}`, icon: folderFace({ name: makes, icon: null, color: null }).icon, on: true, pick: () => setEditing(null) });
    choices.push({ key: 'none', label: NO_FOLDER, icon: null, on: draft.folder === null, pick: choose('folder', null) });
    return { choices, more: total };
  };

  const save = async () => {
    if (!was || !draft || saved.current) return;
    saved.current = true;
    const row = storedDocument(was.group_id, was.id);
    onClose();
    if (!row) return;
    const write = { ...patch };
    // The sheet slides away first, so the file is seen to change and go.
    const [folder] = await Promise.all([makes ? (folders.find((f) => sameFolderName(f.name, makes)) ?? filing.tidy.makeFolder(makes)) : null, wait(SHEET_AWAY_MS)]);
    if (folder) write.folder_id = folder.id;
    if (Object.keys(write).length === 0) return;
    await moveReminder(getClient, row, await showTidied(filing, row, write, NAMED_MS.one), false);
  };

  return {
    open: !!doc,
    close: onClose,
    file: was,
    draft,
    reading: state === 'reading',
    failed: state === 'failed',
    /** The lines to show; none while the file is first read. */
    lines: was && draft ? tidyDraftLines(was, draft, folders).map((l) => ({ ...l, switch: (changed.has(l.field) ? 'back' : l.field in setAside ? 'again' : null) as TidySwitch })) : [],
    switchLine,
    /** The file itself, over its lines. */
    paper: was ? tidyPaper(was, draft) : null,
    picture: was && isImageFilename(was.filename) ? { url: picture } : null,
    editing,
    edit: (field: TidyField | null) => setEditing(field),
    set,
    typeChoices,
    /** The folders to pick from, and how many a "Show all" stands for (0: none). */
    folderChoices: folderChoices(),
    showAllFolders: () => setAllFolders(true),
    tell: (words: string) => {
      if (!was) return;
      setEditing(null);
      // "Call it ..." needs no server.
      const name = toldName(words);
      if (name) set('title', name);
      else void read(was, words);
    },
    again: () => was && void read(was),
    canSave: !!draft && !!draft.title.trim() && (Object.keys(patch).length > 0 || !!makes),
    save: () => void save(),
  };
}
export type TidyFile = ReturnType<typeof useTidyFile>;
export type TidyFileLine = TidyFile['lines'][number];
