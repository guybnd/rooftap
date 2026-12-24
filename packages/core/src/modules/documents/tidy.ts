// HOUP-1132: Tidy puts files that are already in Documents in order. The
// server reads one file and suggests a name, a type, tags, a date and a
// folder (apps/web /api/documents/tidy); this file decides which files to
// ask about, what of a suggestion is a change, and what puts a file back.
//
// Two rules keep it safe:
//   - The model only suggests. Every field is checked (cleanFileReading), and
//     the only things a tidy can do are change those fields and make a folder.
//     It never deletes, shares or reads a file the person can't open.
//   - Tidy all never writes over what a person chose. It names a file that
//     still has its file name, files one that is in no folder, types one that
//     is "Other", dates one with no date, and adds tags to the ones there.
//     Tidy on one file may suggest more, since the person sees every line and
//     picks (scope 'one').

import type { DocType, Document } from '../../types';
import { normalizeTags } from './doc-kinds';
import { fileNameWords, quickUploadFields } from './file-guess';
import { sameFolderName, type FileReadResult } from './file-reading';

/** Files one Tidy run asks about, so a big household's first run stays short. */
export const TIDY_MAX_FILES = 30;
/** Files being read at the same time in a run. */
export const TIDY_AT_ONCE = 3;

/** What the server answers for one file. */
export interface TidySuggestion {
  title: string;
  docType: DocType;
  /** A folder the household has, or null with newFolder for one to make. */
  folderId: string | null;
  newFolder: string | null;
  expiryDate: string | null;
  tags: string[];
  /** 'model' when the Assistant model read it, 'rules' when only the rules ran. */
  by: 'model' | 'rules';
}

export type TidyField = 'title' | 'folder' | 'docType' | 'tags' | 'expiryDate';
/** The order a person reads the lines in. */
const TIDY_FIELDS: readonly TidyField[] = ['title', 'folder', 'docType', 'tags', 'expiryDate'];

export type TidyRow = Pick<Document, 'title' | 'filename' | 'mime_type' | 'doc_type' | 'folder_id' | 'tags' | 'expiry_date'>;

/** Whether a file's title is only what its file name made it (or a camera's), so nobody named it. */
export function hasOnlyFileName(doc: Pick<TidyRow, 'title' | 'filename' | 'mime_type'>): boolean {
  const title = doc.title?.trim();
  if (!title || title === doc.filename) return true;
  return fileNameWords(title) === fileNameWords(quickUploadFields(doc.filename, doc.mime_type ?? null).title);
}

/** How much a tidy could add to a file: 0 when there is nothing left to do. */
function untidiness(doc: TidyRow): number {
  return (
    (hasOnlyFileName(doc) ? 4 : 0) +
    (doc.folder_id ? 0 : 2) +
    (normalizeTags(doc.tags).length ? 0 : 1) +
    (!doc.doc_type || doc.doc_type === 'other' ? 1 : 0)
  );
}

/**
 * The files a Tidy run asks about: the ones no person named or filed, the
 * untidiest first, then the newest. `total` counts them all, so the screen can
 * say how many wait for the next run.
 */
export function filesToTidy<T extends TidyRow & Pick<Document, 'id' | 'created_at' | 'deleted'>>(docs: readonly T[], max = TIDY_MAX_FILES): { files: T[]; total: number } {
  const open = docs
    // A name or a folder missing is worth a read; a missing tag alone is not.
    .filter((d) => !d.deleted && (hasOnlyFileName(d) || !d.folder_id))
    .sort((a, b) => untidiness(b) - untidiness(a) || (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0));
  return { files: open.slice(0, max), total: open.length };
}

/** One line of a suggestion: what a field is and what it would be. */
export type TidyLine =
  | { field: 'title'; from: string | null; to: string }
  | { field: 'docType'; from: DocType | null; to: DocType }
  | { field: 'folder'; from: string | null; to: { folderId: string } | { newFolder: string } }
  | { field: 'tags'; from: string[]; to: string[] }
  | { field: 'expiryDate'; from: string | null; to: string };

/**
 * The lines a suggestion comes down to for a file as it is now: only what
 * would change, in reading order. Scope 'all' leaves out every field a person
 * already chose (top of this file).
 */
export function tidyLines(doc: TidyRow, s: TidySuggestion, scope: 'all' | 'one'): TidyLine[] {
  const one = scope === 'one';
  const lines: Partial<Record<TidyField, TidyLine>> = {};
  const title = s.title.trim();
  // The rules only know the file name, so only the model's name is one.
  if (s.by === 'model' && title && title !== doc.title?.trim() && (one || hasOnlyFileName(doc))) lines.title = { field: 'title', from: doc.title || null, to: title };

  if (one || !doc.folder_id) {
    if (s.folderId && s.folderId !== doc.folder_id) lines.folder = { field: 'folder', from: doc.folder_id ?? null, to: { folderId: s.folderId } };
    else if (!s.folderId && s.newFolder) lines.folder = { field: 'folder', from: doc.folder_id ?? null, to: { newFolder: s.newFolder } };
  }

  // "Other" says less than any type a person or a rule gave it.
  if (s.docType !== 'other' && s.docType !== doc.doc_type && (one || !doc.doc_type || doc.doc_type === 'other')) {
    lines.docType = { field: 'docType', from: doc.doc_type ?? null, to: s.docType };
  }

  const had = normalizeTags(doc.tags);
  const tags = normalizeTags([...had, ...s.tags]);
  if (tags.length > had.length) lines.tags = { field: 'tags', from: had, to: tags };

  if (s.expiryDate && s.expiryDate !== doc.expiry_date && (one || !doc.expiry_date)) {
    lines.expiryDate = { field: 'expiryDate', from: doc.expiry_date ?? null, to: s.expiryDate };
  }
  return TIDY_FIELDS.flatMap((f) => lines[f] ?? []);
}

/** The row change the lines make. `folderIdFor` answers a new folder's id once it is made. */
export function tidyPatch(lines: readonly TidyLine[], folderIdFor: (newFolder: string) => string | null): Partial<Document> {
  const patch: Partial<Document> = {};
  for (const line of lines) {
    if (line.field === 'title') patch.title = line.to;
    else if (line.field === 'docType') patch.doc_type = line.to;
    else if (line.field === 'tags') patch.tags = line.to;
    else if (line.field === 'expiryDate') patch.expiry_date = line.to;
    else {
      const id = 'folderId' in line.to ? line.to.folderId : folderIdFor(line.to.newFolder);
      // A folder that could not be made leaves the file where it is.
      if (id) patch.folder_id = id;
    }
  }
  return patch;
}

/**
 * What puts a tidied file back: each field the tidy wrote, as it was, and only
 * while the file still holds what the tidy wrote. A change someone made since
 * then stays.
 */
export function tidyUndoPatch(before: Partial<Document>, wrote: Partial<Document>, now: Partial<Document>): Partial<Document> {
  const undo: Partial<Document> = {};
  for (const key of Object.keys(wrote) as (keyof Document)[]) {
    // The database spells a time its own way, and a pin is only there or not.
    const same = key === 'pinned_at' ? !now[key] === !wrote[key] : JSON.stringify(now[key] ?? null) === JSON.stringify(wrote[key] ?? null);
    if (same) Object.assign(undo, { [key]: before[key] ?? null });
  }
  return undo;
}

/** The new folder names a run suggested so far, each once, with the first spelling kept. */
export function newFolderNames(suggestions: readonly Pick<TidySuggestion, 'newFolder'>[]): string[] {
  const names: string[] = [];
  for (const { newFolder } of suggestions) {
    if (newFolder && !names.some((n) => sameFolderName(n, newFolder))) names.push(newFolder);
  }
  return names;
}

/** The server's reading of a file (mergeFileReading) as a suggestion. A new folder only stands when nothing the household has fits. */
export function tidySuggestion(read: FileReadResult, newFolder: string | null | undefined): TidySuggestion {
  const { title, docType, folderId, expiryDate, tags } = read.fields;
  return { title, docType, folderId, newFolder: folderId ? null : (newFolder ?? null), expiryDate, tags, by: read.by };
}

/**
 * Asks about many files, a few at a time, and hands each answer over as it
 * comes, so the first row moves within seconds. `ask` gets the new folder
 * names suggested so far, so two car papers land in one "Car". One file that
 * fails does not stop the rest. Stops asking once `signal` aborts.
 */
export async function runTidy<T>(args: {
  files: readonly T[];
  ask: (file: T, newFolders: string[]) => Promise<TidySuggestion | null>;
  onAnswer: (file: T, suggestion: TidySuggestion | null) => void | Promise<void>;
  signal?: AbortSignal;
  atOnce?: number;
}): Promise<{ asked: number; failed: number }> {
  const { files, ask, onAnswer, signal, atOnce = TIDY_AT_ONCE } = args;
  const seen: TidySuggestion[] = [];
  // A stop does not wait for the reads on their way, which can take a minute.
  const stopped = new Promise<null>((ok) => signal?.addEventListener('abort', () => ok(null), { once: true }));
  let next = 0;
  let failed = 0;
  let asked = 0;
  const lane = async () => {
    while (next < files.length && !signal?.aborted) {
      const file = files[next++];
      asked++;
      let answer: TidySuggestion | null = null;
      try {
        answer = await Promise.race([ask(file, newFolderNames(seen)), stopped]);
      } catch {
        failed++;
      }
      if (signal?.aborted) return;
      if (answer) {
        // Two answers in flight can spell one new folder two ways: the first spelling wins.
        const known = answer.newFolder && newFolderNames(seen).find((n) => sameFolderName(n, answer!.newFolder!));
        if (known) answer = { ...answer, newFolder: known };
        seen.push(answer);
      }
      await onAnswer(file, answer);
    }
  };
  await Promise.all(Array.from({ length: Math.min(atOnce, files.length) }, lane));
  return { asked, failed };
}
