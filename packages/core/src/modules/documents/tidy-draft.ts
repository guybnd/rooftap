// HOUP-1134: the draft on the sheet that tidies one file: every line shown,
// and changed by hand or in words before Save. Apart from tidy.ts, which the
// server imports: what a line says needs the documents store's words.

import type { DocType, Document } from '../../types';
import { normalizeTags } from './doc-kinds';
import { documentMetadataValue, metadataSummary } from './document-fields';
import { docTypeLabel, documentDay } from './documents';
import { tidyLines, type TidyField, type TidyRow, type TidySuggestion } from './tidy';

/** A file as the Tidy sheet would save it. Null for a folder is "in no folder". */
export interface TidyDraft {
  title: string;
  docType: DocType;
  folder: { folderId: string } | { newFolder: string } | null;
  tags: string[];
  expiryDate: string | null;
}

/**
 * The draft for a file: what it holds, with the suggestion's lines over it
 * (`null` when there is none). `keep` names the lines a person already set in
 * `now`, which a later answer leaves alone.
 */
export function tidyDraft(doc: TidyRow, s: TidySuggestion | null, held: { now: TidyDraft | null; keep: ReadonlySet<TidyField> } = { now: null, keep: new Set() }): TidyDraft {
  const draft: TidyDraft = {
    title: doc.title?.trim() || doc.filename,
    docType: doc.doc_type ?? 'other',
    folder: doc.folder_id ? { folderId: doc.folder_id } : null,
    tags: normalizeTags(doc.tags),
    expiryDate: doc.expiry_date ?? null,
  };
  for (const line of s ? tidyLines(doc, s, 'one') : []) Object.assign(draft, { [line.field]: line.to });
  const { now } = held;
  if (now) for (const field of held.keep) Object.assign(draft, { [field]: now[field] });
  return draft;
}

/** What Save writes: only the lines that differ from the file. A folder still to be made is not in it. */
export function tidyDraftPatch(doc: TidyRow, draft: TidyDraft): Partial<Document> {
  const patch: Partial<Document> = {};
  const title = draft.title.trim();
  if (title && title !== (doc.title?.trim() || doc.filename)) patch.title = title;
  if (draft.docType !== (doc.doc_type ?? 'other')) patch.doc_type = draft.docType;
  const folder = draft.folder === null ? null : 'folderId' in draft.folder ? draft.folder.folderId : undefined;
  if (folder !== undefined && folder !== (doc.folder_id ?? null)) patch.folder_id = folder;
  const tags = normalizeTags(draft.tags);
  if (tags.join('\n') !== normalizeTags(doc.tags).join('\n')) patch.tags = tags;
  if ((draft.expiryDate || null) !== (doc.expiry_date ?? null)) patch.expiry_date = draft.expiryDate || null;
  return patch;
}

/** The lines Save would change. */
export function tidyDraftChanged(doc: TidyRow, draft: TidyDraft): ReadonlySet<TidyField> {
  const patch = tidyDraftPatch(doc, draft);
  const changed = new Set<TidyField>();
  if (patch.title !== undefined) changed.add('title');
  if (patch.doc_type !== undefined) changed.add('docType');
  if (patch.folder_id !== undefined || (draft.folder && 'newFolder' in draft.folder)) changed.add('folder');
  if (patch.tags !== undefined) changed.add('tags');
  if (patch.expiry_date !== undefined) changed.add('expiryDate');
  return changed;
}

/** What each changed line was, in words. A line that held nothing says nothing, but a file in no folder says so. */
export function tidyDraftWas(doc: TidyRow, draft: TidyDraft, folders: readonly { id: string; name: string }[]): Partial<Record<TidyField, string>> {
  const changed = tidyDraftChanged(doc, draft);
  const was: Partial<Record<TidyField, string>> = {};
  if (changed.has('title')) was.title = doc.title?.trim() || doc.filename;
  if (changed.has('docType')) was.docType = docTypeLabel(doc.doc_type ?? 'other');
  if (changed.has('folder')) was.folder = folders.find((f) => f.id === doc.folder_id)?.name ?? NO_FOLDER;
  const tags = normalizeTags(doc.tags);
  if (changed.has('tags') && tags.length > 0) was.tags = tags.join(', ');
  if (changed.has('expiryDate') && doc.expiry_date) was.expiryDate = documentDay(doc.expiry_date);
  return was;
}

/** How the sheet says "in no folder". */
export const NO_FOLDER = 'Not in a folder';

/** One line of the sheet: what the file would hold, and what it held where Save changes it. */
export interface TidyDraftLine {
  field: TidyField;
  label: string;
  value: string;
  was: string | null;
}

/** What the switch on a line does: back to what the file holds, or to the change again. */
export type TidySwitch = 'back' | 'again' | null;

/** What the sheet shows of the file, so a person can check the lines against it. A photo draws itself. */
export interface TidyPaper {
  heading: string;
  rows: { label: string; value: string }[];
}

/** A printed page is white with dark ink in every look, by day and by night. */
export const TIDY_PAPER_LOOK = { fill: '#FFFFFF', ink: '#161616' };

/** A file that is not a photo, as a sheet of paper: its type, and what is known of its contents. */
export function tidyPaper(doc: TidyRow & Pick<Document, 'metadata'>, draft: TidyDraft | null): TidyPaper {
  const type = draft?.docType ?? doc.doc_type ?? 'other';
  const known = metadataSummary(type, doc.metadata).slice(0, 3);
  return {
    heading: type === 'other' ? 'File' : docTypeLabel(type),
    rows: known.length > 0 ? known.map(({ label, value }) => ({ label, value: documentMetadataValue(value) })) : [{ label: '', value: doc.filename }],
  };
}

/** The sheet's lines, in order. */
export function tidyDraftLines(doc: TidyRow, draft: TidyDraft, folders: readonly { id: string; name: string }[]): TidyDraftLine[] {
  const was = tidyDraftWas(doc, draft, folders);
  const { folder } = draft;
  const inFolder = folder && ('newFolder' in folder ? `New: ${folder.newFolder}` : folders.find((f) => f.id === folder.folderId)?.name);
  const line = (field: TidyField, label: string, value: string) => ({ field, label, value, was: was[field] ?? null });
  return [
    line('title', 'Name', draft.title),
    line('docType', 'Type', docTypeLabel(draft.docType)),
    line('folder', 'Folder', inFolder || NO_FOLDER),
    line('tags', 'Tags', draft.tags.join(', ') || 'None'),
    line('expiryDate', 'Expires', draft.expiryDate ? documentDay(draft.expiryDate) : 'None'),
  ];
}

/** The name in "call it Mazda rego" or "rename to Mazda rego", or null for anything else. */
export function toldName(words: string): string | null {
  const name = /^\s*(?:please\s+)?(?:call it|name it|rename (?:it )?to|rename it)\s+["'\u201c]?(.+?)["'\u201d]?[.!]?\s*$/i.exec(words)?.[1]?.trim();
  // More than a name: "call it Mazda rego and put it in Car" is for the Assistant.
  if (!name || /\b(?:and|then)\s+(?:put|move|file|tag|add|set)\b|,/i.test(name)) return null;
  return name[0].toUpperCase() + name.slice(1, 120);
}
