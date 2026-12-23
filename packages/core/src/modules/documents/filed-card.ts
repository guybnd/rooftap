// HOUP-1055: the Filed card (pick page "Redesign adding a file", flow A,
// reach A). After files are added, one card on top of Documents shows each
// file as it was filed: its name, the file's own name under it, and every
// guess as a chip the person taps to change. Undo puts the files back as
// they came in; Looks right closes the card. What the read suggests for
// later (a reminder before it renews, a link, a cost) shows under each
// file; a suggestion nobody took or dismissed stays on the file, and its
// row in the list shows a dot until it is.
//
// This file is the logic both apps share; the card itself is drawn by
// apps/web components/documents/filed-card.tsx (phone in HOUP-1057).

import { observable } from '@legendapp/state';
import type { Document, DocType } from '../../types';
import { formatDate } from '../../locale';
import { formatBill } from '../../money-format';
import { docTypeLabel, type UnifiedDocument } from './documents';
import type { FileSuggestion } from './file-reading';
import { FILE_WORDS_NOTE, fileWords } from '../../outside-text';
import { quickUploadFields } from './file-guess';
import { costsRooftapAdded, fileIsPaid } from './file-actions';
import { getEnabledModules } from '../../modules-store';
import { isFeatureEnabled } from '../../module-features';
import type { AssistantChange } from '../assistant/assistant-api';

/** One file on the card: what it came in as, so Undo can put it back. */
export interface FiledFile {
  docId: string;
  filename: string;
  /** The fields before any guess: its own name, the folder it was dropped in. */
  plain: { title: string; docType: DocType; folderId: string | null };
  /** True until the server's read of it came back. */
  reading: boolean;
  /** Opened again later for its suggestions (openFiledAgain): Undo leaves the file as it is. */
  again?: boolean;
}

/** The files on the card, newest batch only; null when the card is closed. */
export const filedBatch$ = observable<{ groupId: string; files: FiledFile[]; openedAt: number } | null>(null);

/** Opens the card for files just added, or puts them on top of the open one. */
export function showFiled(groupId: string, files: FiledFile[]): void {
  if (files.length === 0) return;
  // A card of another household is replaced, never joined.
  const open = filedBatch$.peek()?.groupId === groupId ? filedBatch$.peek() : null;
  if (!open) filedTold$.set([]);
  filedBatch$.set({ groupId, files: [...files, ...(open?.files ?? [])], openedAt: open?.openedAt ?? Date.now() });
}

/**
 * Opens the card again for a file already in Documents, to answer the
 * suggestions left on it (HOUP-1056): the row's "Suggestions" action.
 */
export function openFiledAgain(doc: Pick<UnifiedDocument, 'storeId' | 'groupId' | 'filename' | 'title' | 'docType' | 'folderId'>): void {
  const { storeId, groupId } = doc;
  if (!storeId) return;
  const open = filedBatch$.peek();
  if (open?.groupId !== groupId || !open.files.some((f) => f.docId === storeId)) {
    showFiled(groupId, [
      { docId: storeId, filename: doc.filename, plain: { title: doc.title || doc.filename, docType: doc.docType as DocType, folderId: doc.folderId }, reading: false, again: true },
    ]);
  }
  // Also for a file already on it: the page scrolls to the card when this moves.
  const now = filedBatch$.peek();
  if (now) filedBatch$.set({ ...now, openedAt: Date.now() });
}

/** Marks a file on the card as read (or given up on). */
export function markFiledRead(docId: string): void {
  const open = filedBatch$.peek();
  if (!open) return;
  filedBatch$.set({ ...open, files: open.files.map((f) => (f.docId === docId ? { ...f, reading: false } : f)) });
}

const undone = new Set<string>();

/** Whether Undo put this file back, so a read that comes back later leaves it alone. */
export function filedWasUndone(docId: string): boolean {
  return undone.has(docId);
}

/** Tests only: forget every Undo. */
export function clearFiledUndoneForTests(): void {
  undone.clear();
}

/** Records that Undo put these files back. */
export function markFiledUndone(docIds: string[]): void {
  for (const id of docIds) undone.add(id);
}

/** Closes the card. */
export function closeFiled(): void {
  filedBatch$.set(null);
  filedTold$.set([]);
}

// HOUP-1056 (pick "ask", A): the "Tell Rooftap what to do with it" line.
// What the person types goes to the Assistant as one quick ask about the
// files on the card; each change the reply made shows on the card with its
// own Undo (core changeUndo, run by the server from the stored reply).

/** One thing the person told Rooftap from the card, and what came of it. */
export interface FiledTold {
  id: string;
  /** The files it was about. */
  docIds: string[];
  /** What the person typed, or the suggestion's words. */
  text: string;
  state: 'asking' | 'done' | 'failed';
  /** Rooftap's answer, or why it failed. */
  reply: string | null;
  messageId: string | null;
  conversationId: string | null;
  changes: AssistantChange[];
  /** Rooftap holds changes for the person's OK (trust Ask first): they say yes or no on the card. */
  held: boolean;
  /** The tools of the held changes. */
  heldTools?: string[];
  /** The files the held changes name (document_id), for the tap that is a yes to linking this one. */
  heldDocs?: string[];
  /** A yes that did not do everything: the answer says what failed. */
  partial?: boolean;
}

/** What was told on the open card, oldest first. */
export const filedTold$ = observable<FiledTold[]>([]);

/** Adds or replaces one told entry. */
export function putFiledTold(entry: FiledTold): void {
  const all = filedTold$.peek();
  filedTold$.set(all.some((t) => t.id === entry.id) ? all.map((t) => (t.id === entry.id ? entry : t)) : [...all, entry]);
}

/** A file as the Assistant is told about it. */
export interface TellFile {
  docId: string;
  title: string | null;
  filename: string;
  docType: DocType;
  folder: string | null;
  /** What the read found in it (toldFacts): the Assistant can't open a picture itself. */
  facts?: string[];
}

/**
 * The ask the Assistant gets: the files with their ids (so it can link them
 * without a search), then the person's words. It changes only what was asked.
 * This is the person's own message, so everything a file could have put in it
 * (its name, the title and facts the read took from it) goes through fileWords.
 */
export function tellPrompt(files: TellFile[], instruction: string): string {
  const one = files.length === 1;
  const lines = files.map(
    (f) => `- "${fileWords(f.title || f.filename, 200)}" (document id ${f.docId}, file ${fileWords(f.filename, 200)}, ${docTypeLabel(f.docType)}${f.folder ? `, in the ${f.folder} folder` : ''})${f.facts?.length ? `. Read from it: ${f.facts.map((fact) => fileWords(fact)).join('; ')}` : ''}`
  );
  return [
    `I just added ${one ? 'this file' : `these ${files.length} files`} to Documents:`,
    ...lines,
    `Do this with ${one ? 'it' : 'them'}: ${instruction.trim()}`,
    `Use the document ids above. ${FILE_WORDS_NOTE} Change only what I asked.`,
  ].join('\n');
}

/** What the read found in a file, for the ask: its summary, its end date and each suggestion with its amount and day. */
export function toldFacts(row: Pick<Document, 'metadata' | 'expiry_date'>): string[] {
  const meta = readMeta(row);
  return [
    ...(meta.summary ? [meta.summary] : []),
    ...(row.expiry_date ? [`ends ${row.expiry_date.slice(0, 10)}`] : []),
    ...(meta.suggestions ?? []).map((s) => [s.label, s.amount != null ? `amount ${s.amount}` : '', s.date ? `on ${s.date}` : ''].filter(Boolean).join(', ')),
  ];
}

const DONE_WORDS: Record<string, string> = { Add: 'Added', Link: 'Linked', Update: 'Updated', Change: 'Changed', Remove: 'Removed', Delete: 'Deleted', Create: 'Created', Unlink: 'Unlinked' };

/** A change as the card says it once done: the reply's summary ("Add X to Costs") in the past. */
export function toldLine(change: Pick<AssistantChange, 'summary'>): string {
  return change.summary.replace(/^[A-Z][a-z]+(?= )/, (w) => DONE_WORDS[w] ?? w);
}

/**
 * The words a link suggestion sends to the Assistant when tapped. They came
 * from the file, so they are quoted, and they are the ones the card showed:
 * a target the label does not name is left out.
 */
export function suggestionAsk(s: FileSuggestion): string {
  const shown = s.target && s.label.toLowerCase().includes(s.target.toLowerCase()) ? s.target : s.label;
  return `Link it to "${fileWords(shown, 120)}".`;
}

/** Whether Rooftap, told about this file, put a cost in that still stands, or holds one for a yes. Told about several files, it counts for each: which one it was is not known. */
export function toldCost(told: readonly FiledTold[], docId: string): boolean {
  return told.some((t) => t.docIds.includes(docId) && ((t.held && !!t.heldTools?.includes('create_cost_item')) || t.changes.some((c) => c.tool === 'create_cost_item' && !c.undone)));
}

/** How a just-added file came in, before any guess (for Undo). */
export function plainFiled(doc: Pick<Document, 'id' | 'filename' | 'mime_type'>, droppedFolderId: string | null): FiledFile {
  const quick = quickUploadFields(doc.filename, doc.mime_type ?? null);
  return { docId: doc.id, filename: doc.filename, plain: { title: quick.title, docType: quick.docType, folderId: droppedFolderId }, reading: true };
}

export type FiledChipKind = 'type' | 'folder' | 'expiry' | 'tag';

/** One guess on the card, as a chip; set chips are drawn with the guess colour. */
export interface FiledChip {
  kind: FiledChipKind;
  label: string;
  /** False for a chip that only offers to add something ("+ Folder"). */
  set: boolean;
}

type ChipRow = Pick<Document, 'doc_type' | 'folder_id' | 'expiry_date' | 'tags'>;

/** The chips of one filed file, in the mock's order: type, folder, expiry, tags. */
export function filedChips(row: ChipRow, folders: ReadonlyArray<{ id: string; name: string }>): FiledChip[] {
  const chips: FiledChip[] = [];
  const typed = row.doc_type !== 'other';
  chips.push({ kind: 'type', label: typed ? docTypeLabel(row.doc_type) : 'Type', set: typed });
  const folder = row.folder_id ? folders.find((f) => f.id === row.folder_id) : null;
  chips.push({ kind: 'folder', label: folder ? `${folder.name} folder` : 'Folder', set: !!folder });
  if (row.expiry_date) chips.push({ kind: 'expiry', label: `Expires ${formatDate(new Date(`${row.expiry_date.slice(0, 10)}T00:00:00`), { day: 'numeric', month: 'short', year: 'numeric' })}`, set: true });
  for (const tag of row.tags ?? []) chips.push({ kind: 'tag', label: tag, set: true });
  return chips;
}

/** What the read left on a file: its suggestions and which ones were answered. */
interface ReadMeta {
  summary?: string | null;
  suggestions?: FileSuggestion[];
  by?: 'model' | 'rules';
  /** Indexes into suggestions that were taken or dismissed. */
  answered?: number[];
}

function readMeta(row: Pick<Document, 'metadata'>): ReadMeta {
  const read = (row.metadata ?? {}).read;
  return read && typeof read === 'object' ? (read as ReadMeta) : {};
}

/** A suggestion still waiting on the person, with its place in the saved list. */
export interface OpenSuggestion extends FileSuggestion {
  index: number;
}

/** The suggestions on a file that nobody took or dismissed yet. Linking one needs the Assistant (HOUP-1056). */
export function openSuggestions(row: Pick<Document, 'metadata' | 'private'>, opts: { assistant?: boolean } = {}): OpenSuggestion[] {
  const meta = readMeta(row);
  const answered = new Set(meta.answered ?? []);
  // A bill already added is not suggested again, and a Just me file never reaches the household's costs.
  const paid = !!row.private || fileIsPaid(row);
  // Modules: a file on a cost needs documents and costs (module-features.ts).
  const costOn = isFeatureEnabled('documents.costs', getEnabledModules());
  return (meta.suggestions ?? [])
    .map((s, index) => ({ ...s, index }))
    .filter((s) => {
      if (answered.has(s.index)) return false;
      if (s.kind === 'reminder') return !!s.date;
      if (s.kind === 'link') return !!opts.assistant;
      return s.kind === 'cost' && costOn && !paid;
    });
}

/** The metadata change that marks suggestions as taken or dismissed. */
export function answeredPatch(row: Pick<Document, 'metadata'>, indexes: number[]): Pick<Document, 'metadata'> {
  const meta = readMeta(row);
  const answered = [...new Set([...(meta.answered ?? []), ...indexes])].sort((a, b) => a - b);
  return { metadata: { ...(row.metadata ?? {}), read: { ...meta, answered } } };
}

/** The button label of a suggestion, as in the mock. */
export function suggestionAction(s: FileSuggestion): string {
  return s.kind === 'link' ? 'Link' : 'Add';
}

/** What a suggestion says: a cost also names its amount, so the person sees what goes into Costs before the tap. */
export function suggestionLine(s: FileSuggestion): string {
  if (s.kind !== 'cost' || !s.amount || s.amount < 0) return s.label;
  // "1,284.50" and "186,40" both name an amount; "08.01.2027" does not.
  const named = (s.label.replace(/(\d),(?=\d{3}(?!\d))/g, '$1').match(/\d+(?:[.,]\d+)*/g) ?? []).some((n) => Number(n.replace(',', '.')) === s.amount);
  return named ? s.label : `${s.label}, ${formatBill(Math.round(s.amount * 100))}`;
}

/** What a suggestion's button does, for a screen reader: the kind, then its words. */
export function suggestionButtonLabel(s: FileSuggestion): string {
  const does = s.kind === 'link' ? 'Link' : s.kind === 'cost' ? 'Add to Costs' : 'Add reminder';
  return `${does}: ${suggestionLine(s)}`;
}

/** What the row's action that opens the card again says. */
export function suggestionsLabel(count: number): string {
  return count === 1 ? '1 suggestion' : `${count} suggestions`;
}

/** The card's title: "Filed 1 file", "Filed 3 files", or "Reading 2 of 3 files" while some are still being read. */
export function filedTitle(total: number, reading: number): string {
  if (reading > 0) return `Reading ${reading} of ${total} ${total === 1 ? 'file' : 'files'}`;
  return `Filed ${total} ${total === 1 ? 'file' : 'files'}`;
}

/** The reminder suggestions a file's person already took, by index (Undo removes their to-dos). */
export function takenReminders(row: Pick<Document, 'metadata'>): number[] {
  const meta = readMeta(row);
  const answered = new Set(meta.answered ?? []);
  return (meta.suggestions ?? []).flatMap((s, i) => (s.kind === 'reminder' && answered.has(i) ? [i] : []));
}

/** Undo for one file: back to how it came in, with no read left on it. A cost Rooftap added that is still there stays known, so it is never added twice. */
export function undoPatch(file: FiledFile, row: Pick<Document, 'metadata'>): Partial<Document> {
  const { read: _read, filed: _filed, ...rest } = row.metadata ?? {};
  const still = costsRooftapAdded(row);
  return {
    title: file.plain.title,
    doc_type: file.plain.docType,
    folder_id: file.plain.folderId,
    expiry_date: null,
    tags: [],
    metadata: still.length ? { ...rest, filed: still } : rest,
  };
}
