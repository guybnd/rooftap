// HOUP-1054: what the household's Assistant model read in a new file, and how
// it lands on top of the rules guess (file-guess.ts). The server reads the
// file (apps/web /api/documents/read) and answers with this; both apps apply
// it through readingPatch, which only changes a field the person has not
// already changed since the upload.
//
// Order, strongest first, per field:
//   folder:  the folder the file was dropped into, then where the household
//            put a file of a similar name before, then the model's pick from
//            the household's folders, then a folder named after the type
//   title, type, expiry: the model, then the rules
//   tags:    both, the rules' first

import type { DocType, Document } from '../../types';
import { DOC_TYPES, normalizeTags } from './doc-kinds';
import { addDaysISO } from '../../date-utils';
import { typeFolder, type FileGuess, type FileGuessFolder } from './file-guess';

/** Something the model thinks the household may want next, shown on the Filed card. */
export interface FileSuggestion {
  kind: 'reminder' | 'cost' | 'link';
  /** What it says, for the person ("Remind me a month before it renews"). */
  label: string;
  /** A day it is about, yyyy-mm-dd. */
  date: string | null;
  /** An amount it is about, in the file's currency. */
  amount: number | null;
  /** For a link: what in the household it links to, by name ("Home insurance"). */
  target: string | null;
}

/** The model's answer, cleaned: every field checked against what the app accepts. */
export interface FileReading {
  title: string | null;
  docType: DocType | null;
  folderId: string | null;
  /** A folder it thinks the household should make for this file, when it was asked for one (Tidy, tidy.ts). */
  newFolder?: string | null;
  expiryDate: string | null;
  tags: string[];
  /** One sentence on what the file is, for the Filed card. */
  summary: string | null;
  suggestions: FileSuggestion[];
}

/** A read file's fields with what the server read, for the apps to apply. */
export interface FileReadResult {
  fields: Pick<FileGuess, 'title' | 'docType' | 'folderId' | 'expiryDate' | 'tags' | 'reasons'>;
  summary: string | null;
  suggestions: FileSuggestion[];
  /** 'model' when the Assistant model read it, 'rules' when only the rules ran (no model, or it failed). */
  by: 'model' | 'rules';
}

const ROW_TYPES = new Set<string>(DOC_TYPES);
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const TITLE_MAX = 80;
const SUMMARY_MAX = 200;
const TAGS_MAX = 6;
const SUGGESTIONS_MAX = 4;
/** A folder card holds about this much of a name. */
const NEW_FOLDER_MAX = 30;

/** Two folder names a person would read as the same one. */
export function sameFolderName(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

const text = (v: unknown, max: number): string | null => {
  if (typeof v !== 'string') return null;
  const s = v.replace(/\s+/g, ' ').trim();
  return s ? s.slice(0, max) : null;
};

const day = (v: unknown): string | null => {
  if (typeof v !== 'string' || !ISO_DAY.test(v)) return null;
  // A day that doesn't exist (30 February) rolls over, so it no longer reads the same.
  return addDaysISO(v, 0) === v ? v : null;
};

/** The model's raw JSON as a FileReading: unknown types, folders and bad dates are dropped, never trusted. */
export function cleanFileReading(raw: unknown, ctx: { folders: FileGuessFolder[]; mayAddFolder?: boolean }): FileReading {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const docType = typeof r.doc_type === 'string' && ROW_TYPES.has(r.doc_type) ? (r.doc_type as DocType) : null;
  let folderId = typeof r.folder_id === 'string' && ctx.folders.some((f) => f.id === r.folder_id) ? r.folder_id : null;
  let newFolder: string | null = null;
  if (ctx.mayAddFolder && !folderId) {
    const name = typeof r.new_folder === 'string' ? text(r.new_folder.replace(/[/\\]+/g, ' '), NEW_FOLDER_MAX) : null;
    // A name the household already has is that folder, not a second one.
    folderId = (name && ctx.folders.find((f) => sameFolderName(f.name, name))?.id) ?? null;
    newFolder = folderId ? null : name;
  }
  const tags = Array.isArray(r.tags)
    ? normalizeTags(r.tags.filter((t): t is string => typeof t === 'string').map((t) => t.slice(0, 30))).slice(0, TAGS_MAX)
    : [];
  const suggestions: FileSuggestion[] = [];
  for (const s of Array.isArray(r.suggestions) ? r.suggestions : []) {
    if (!s || typeof s !== 'object') continue;
    const o = s as Record<string, unknown>;
    const kind = o.kind === 'reminder' || o.kind === 'cost' || o.kind === 'link' ? o.kind : null;
    const label = text(o.label, 120);
    if (!kind || !label) continue;
    const amount = typeof o.amount === 'number' && Number.isFinite(o.amount) && o.amount >= 0 ? Math.round(o.amount * 100) / 100 : null;
    suggestions.push({ kind, label, date: day(o.date), amount, target: text(o.target, 80) });
    if (suggestions.length >= SUGGESTIONS_MAX) break;
  }
  return {
    title: text(r.title, TITLE_MAX),
    docType,
    folderId,
    ...(ctx.mayAddFolder ? { newFolder } : {}),
    expiryDate: day(r.expiry_date),
    tags,
    summary: text(r.summary, SUMMARY_MAX),
    suggestions,
  };
}

/** The rules guess with the model's reading laid over it (order at the top of this file). */
export function mergeFileReading(
  guess: FileGuess,
  reading: FileReading | null,
  ctx: { droppedFolderId?: string | null; folders?: FileGuessFolder[]; /** The reading follows what the person said, so it beats their habit. */ told?: boolean } = {}
): FileReadResult {
  if (!reading) {
    return { fields: guess, summary: null, suggestions: [], by: 'rules' };
  }
  const reasons: FileGuess['reasons'] = { ...guess.reasons };
  const docType = reading.docType ?? guess.docType;
  if (reading.docType) reasons.docType = 'read';

  // A dropped folder or the household's own habit beats the model's pick.
  const keepFolder = !!ctx.droppedFolderId || (!ctx.told && guess.reasons.folderId === 'history');
  let folderId = guess.folderId;
  if (!keepFolder && reading.folderId) {
    folderId = reading.folderId;
    reasons.folderId = 'read';
  } else if (!keepFolder && reading.docType && reading.docType !== guess.docType) {
    // The rules' type-named folder followed the rules' type: follow the model's instead.
    folderId = typeFolder(docType, ctx.folders);
    if (folderId) reasons.folderId = 'folder';
    else delete reasons.folderId;
  }

  const expiryDate = reading.expiryDate ?? guess.expiryDate;
  if (reading.expiryDate) reasons.expiryDate = 'read';

  const tags = normalizeTags([...guess.tags, ...reading.tags]).slice(0, TAGS_MAX);
  if (reading.tags.some((t) => !guess.tags.includes(t))) reasons.tags = guess.tags.length ? reasons.tags : 'read';

  return {
    fields: { title: reading.title ?? guess.title, docType, folderId, expiryDate, tags, reasons },
    summary: reading.summary,
    suggestions: reading.suggestions,
    by: 'model',
  };
}

type Filed = Pick<FileGuess, 'title' | 'docType' | 'folderId' | 'expiryDate' | 'tags'>;
type Row = Pick<Document, 'title' | 'doc_type' | 'folder_id' | 'expiry_date' | 'tags' | 'metadata'>;

const sameTags = (a: readonly string[] | null | undefined, b: readonly string[] | null | undefined) =>
  normalizeTags(a ? [...a] : []).join('\n') === normalizeTags(b ? [...b] : []).join('\n');

/**
 * The row change a read makes: each field only when the row still holds what
 * the file was uploaded with, so an edit the person made while the file was
 * being read always stays. The summary and suggestions go in metadata.read,
 * where the Filed card and the row's dot find them later.
 */
export function readingPatch(uploaded: Filed, row: Row, read: FileReadResult): Partial<Document> {
  const patch: Partial<Document> = {};
  const f = read.fields;
  if ((row.title ?? '') === (uploaded.title ?? '') && f.title && f.title !== row.title) patch.title = f.title;
  if (row.doc_type === uploaded.docType && f.docType !== row.doc_type) patch.doc_type = f.docType;
  if ((row.folder_id ?? null) === (uploaded.folderId ?? null) && f.folderId !== (row.folder_id ?? null)) patch.folder_id = f.folderId;
  if ((row.expiry_date ?? null) === (uploaded.expiryDate ?? null) && f.expiryDate && f.expiryDate !== row.expiry_date) {
    patch.expiry_date = f.expiryDate;
  }
  if (sameTags(row.tags, uploaded.tags) && !sameTags(row.tags, f.tags)) patch.tags = normalizeTags(f.tags);
  if (read.summary || read.suggestions.length) {
    patch.metadata = { ...(row.metadata ?? {}), read: { summary: read.summary, suggestions: read.suggestions, by: read.by } };
  }
  return patch;
}
