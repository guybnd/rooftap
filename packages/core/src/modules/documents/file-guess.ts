// HOUP-1053: what a new file is filed as when nothing can read it (a
// household with no Assistant model, or the model is down). Plain rules,
// each one recorded as a reason so the Filed card can show why it guessed:
//   1. words in the file name (policy, invoice, receipt, warranty, licence...)
//   2. what the household did with files of a similar name before
//      (the last AAMI file went to Insurance, so the next one does too)
//   3. the folder the file was dropped into, or a folder named after the type
//   4. a date next to "expires", "valid until" or "renews" in the file's text
// The Assistant path (HOUP-1054) starts from this guess and overrides it.

import type { DocType } from '../../types';
import type { UnifiedDocument } from './documents';
import { EXPIRY_CATEGORIES } from './doc-kinds';
import { todayISO } from '../../date-utils';

/**
 * What a file dropped straight into a folder is filed as, before anyone
 * edits it: a photo for an image, otherwise "Other", titled after its
 * filename without the extension.
 */
export function quickUploadFields(filename: string, mimeType: string | null): { docType: 'photo' | 'other'; title: string } {
  const title = filename.replace(/\.[a-z0-9]{1,5}$/i, '').replace(/[_-]+/g, ' ').trim() || filename;
  return { docType: mimeType?.startsWith('image/') ? 'photo' : 'other', title };
}

export type FileGuessReason = 'name' | 'history' | 'folder' | 'text' | 'kind' | 'read';

export interface FileGuessFolder {
  id: string;
  name: string;
}

/** A file the household filed before, as it is now (after any hand fixes). */
export interface FileGuessPast {
  filename: string;
  docType: string;
  folderId: string | null;
  tags?: string[] | null;
}

export interface FileGuessInput {
  filename: string;
  mimeType: string | null;
  /** The folder the file was dropped into, if any. */
  folderId?: string | null;
  folders?: FileGuessFolder[];
  /** The household's earlier files, newest first. */
  history?: FileGuessPast[];
  /** Text read from the file without AI (a PDF's text layer), if any. */
  text?: string | null;
  /** Today as YYYY-MM-DD (core todayISO), to skip dates already past. */
  today: string;
}

export interface FileGuess {
  title: string;
  docType: DocType;
  folderId: string | null;
  expiryDate: string | null;
  tags: string[];
  /** Why each field was guessed, for the Filed card's chips. */
  reasons: Partial<Record<'docType' | 'folderId' | 'expiryDate' | 'tags', FileGuessReason>>;
}

/** File-name words that say what a file is. First match wins, so order matters. */
/** Types a photo may become from its name: things people photograph on paper. */
const PHOTO_TYPES = new Set<DocType>(['id_personal', 'receipt', 'medical', 'vehicle', 'insurance', 'warranty']);

const NAME_RULES: Array<{ docType: DocType; words: RegExp; tag?: string }> = [
  { docType: 'insurance', words: /\b(insurance|insurer|policy|policies|pds|certificate of currency|ctp|green slip)\b/, tag: 'insurance' },
  { docType: 'warranty', words: /\b(warranty|guarantee)\b/, tag: 'warranty' },
  { docType: 'appliance_manual', words: /\b(manual|user guide|instructions|handbook)\b/ },
  { docType: 'invoice', words: /\b(invoice|tax invoice|bill (?:for|from|no)|(?:electricity|power|gas|water|phone|mobile|internet|council|energy|rates|utility|utilities) bill|(?<!super )statement|amount due)\b|\bbill$/ },
  { docType: 'receipt', words: /\b(receipt|docket|order confirmation)\b/ },
  { docType: 'lease_contract', words: /\b(lease|tenancy|rental agreement|bond)\b/ },
  { docType: 'contract', words: /\b(contract|agreement|terms)\b/ },
  { docType: 'id_personal', words: /\b(passport|licen[cs]e|medicare|visa|birth certificate|id card|identity)\b/, tag: 'identification' },
  { docType: 'medical', words: /\b(medical|prescription|referral|pathology|doctor|dental|vaccination)\b/, tag: 'medical' },
  { docType: 'vehicle', words: /\b(rego|vehicle registration|car registration|registration renewal|vehicle|car service|roadworthy)\b/ },
  { docType: 'tax_financial', words: /\b(tax return|tax|super statement|super fund|payslip|pay slip|superannuation|ato|group certificate|payg)\b/, tag: 'tax' },
];

/** The words of a file name, lower case, without extension or separators. */
export function fileNameWords(filename: string): string {
  return filename
    .replace(/\.[a-z0-9]{1,5}$/i, '')
    .replace(/[_\-.()[\]]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** App and camera prefixes that say nothing about what a file is. */
const LEAD_STOP = /^(whats|app|cam|img|image|images|scan|scanned|scanner|camscanner|adobe|photo|photos|pxl|dsc|dcim|screenshot|screen|shot|whatsapp|signal|telegram|messenger|document|documents|doc|file|new|untitled|download|downloads|copy|final|draft|attachment|edited|mvimg|vid|video|pdf)$/;

/** The first word of a name that can link it to earlier files ("aami"), or null for photo-style names (99917, img 2026...). */
function leadWord(words: string): string | null {
  const first = words.split(' ').find((w) => /[a-z]/.test(w) && w.length >= 3 && !LEAD_STOP.test(w));
  return first ?? null;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

function iso(y: number, m: number, d: number): string | null {
  if (y < 100) y += y < 70 ? 2000 : 1900;
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 2000 || y > 2100) return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCMonth() !== m - 1) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Every date written in a piece of text, day-first (as in AU, IL and most of the world), as YYYY-MM-DD. */
export function datesInText(text: string): string[] {
  const out: string[] = [];
  const re = /\b(\d{4})-(\d{1,2})-(\d{1,2})\b|\b(\d{1,2})[/.](\d{1,2})[/.](\d{2,4})\b|\b(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3,9})\.?,?\s+(\d{4})\b|\b([a-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/gi;
  for (const m of text.matchAll(re)) {
    let date: string | null = null;
    if (m[1]) date = iso(+m[1], +m[2], +m[3]);
    else if (m[4]) date = iso(+m[6], +m[5], +m[4]);
    else if (m[7]) {
      const mi = MONTHS.indexOf(m[8].slice(0, 3).toLowerCase());
      if (mi >= 0) date = iso(+m[9], mi + 1, +m[7]);
    } else if (m[10]) {
      const mi = MONTHS.indexOf(m[10].slice(0, 3).toLowerCase());
      if (mi >= 0) date = iso(+m[12], mi + 1, +m[11]);
    }
    if (date) out.push(date);
  }
  return out;
}

/**
 * Where a sentence ends inside a file's text: a full stop and a space (not
 * after a month like "Jul." and not inside 14.07.2027), a semicolon, a bar,
 * or a spaced dash that is not followed by a date ("27/10/2026 - 27/10/2027"
 * is one range).
 */
const SENTENCE_END = /(?<!\b(?:jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec))\.\s|;|\s\|\s|\s[-\u2013\u2014]\s(?!\d|[a-z]{3,9}\.?\s+\d)/i;

/** "to", "until" or a dash right between two dates: a period that ends on its last date. */
const RANGE = /\d\s*(?:to|until|till|through|-|\u2013|\u2014)\s*\d/i;

/** The date that follows "expires", "valid until", "renews" and the like in a file's text, if it is still ahead. */
export function expiryFromText(text: string, today: string): string | null {
  const flat = text.replace(/\s+/g, ' ');
  const cue = /(expir(?:y|es|ation)(?: date)?|valid (?:until|to|thru|through)|renew(?:al|s)? (?:date|on)|renews|period of (?:insurance|cover)|policy period|cover(?:ed)? (?:until|to)|end date)/gi;
  for (const m of flat.matchAll(cue)) {
    const start = (m.index ?? 0) + m[0].length;
    // Only the same sentence (see SENTENCE_END).
    const after = flat.slice(start, start + 80).split(SENTENCE_END)[0];
    const dates = datesInText(after);
    if (!dates.length) continue;
    // A period ("27/10/2026 to 27/10/2027") ends on its second date; every other cue names one date.
    const isPeriod = dates.length > 1 && (/period/i.test(m[0]) || RANGE.test(after));
    const pick = isPeriod ? dates[dates.length - 1] : dates[0];
    if (pick > today) return pick;
  }
  return null;
}

/** The household's folder named after a type ("Insurance" for insurance, "Invoices" for invoice), or null. */
export function typeFolder(docType: DocType, folders: FileGuessFolder[] | undefined): string | null {
  if (docType === 'other' || docType === 'photo' || !folders?.length) return null;
  const want = docType.replace(/_/g, ' ');
  return folders.find((f) => f.name.trim().toLowerCase() === want || f.name.trim().toLowerCase() === `${want}s`)?.id ?? null;
}

/** What a new file is filed as from plain rules. Never throws; falls back to today's quick fields. */
export function guessFileFields(input: FileGuessInput): FileGuess {
  const quick = quickUploadFields(input.filename, input.mimeType);
  const words = fileNameWords(input.filename);
  const reasons: FileGuess['reasons'] = {};
  let docType: DocType = quick.docType;
  if (quick.docType === 'photo') reasons.docType = 'kind';
  let folderId: string | null = null;
  const tags: string[] = [];

  // The file name first; the text's opening only when the name says nothing.
  // A picture only changes type on a strong word (a photo of a licence is ID;
  // "Super bowl party.jpg" stays a photo).
  const isPhoto = quick.docType === 'photo';
  const rules = isPhoto ? NAME_RULES.filter((r) => PHOTO_TYPES.has(r.docType)) : NAME_RULES;
  const head = input.text ? input.text.slice(0, 600).toLowerCase() : '';
  const fromName = rules.find((r) => r.words.test(words));
  const byName = fromName ?? (head ? rules.find((r) => r.words.test(head)) : undefined);
  if (byName) {
    docType = byName.docType;
    reasons.docType = fromName ? 'name' : 'text';
    if (byName.tag) {
      tags.push(byName.tag);
      reasons.tags = reasons.docType;
    }
  }

  // What this household did with a file of a similar name before.
  const lead = leadWord(words);
  if (lead && input.history?.length) {
    const past = input.history.find((p) => leadWord(fileNameWords(p.filename)) === lead && (p.folderId || (p.docType && p.docType !== 'other')));
    if (past) {
      if (!isPhoto && !fromName && past.docType && past.docType !== 'other' && past.docType !== 'photo') {
        docType = past.docType as DocType;
        reasons.docType = 'history';
      }
      if (past.folderId) {
        folderId = past.folderId;
        reasons.folderId = 'history';
      }
      for (const t of past.tags ?? []) if (!tags.includes(t)) tags.push(t);
      if (past.tags?.length) reasons.tags = 'history';
    }
  }

  // The folder it was dropped into wins over every guess.
  if (input.folderId) {
    folderId = input.folderId;
    reasons.folderId = 'folder';
  } else if (!folderId) {
    folderId = typeFolder(docType, input.folders);
    if (folderId) reasons.folderId = 'folder';
  }

  let expiryDate: string | null = null;
  if (input.text && (EXPIRY_CATEGORIES.has(docType) || docType === 'other')) {
    expiryDate = expiryFromText(input.text, input.today);
    if (expiryDate) reasons.expiryDate = 'text';
  }

  return { title: quick.title, docType, folderId, expiryDate, tags, reasons };
}

/** A household's documents as the guesser's history: real rows only, newest first, Just me rows only for a Just me upload. */
export function fileGuessHistory(
  docs: ReadonlyArray<Pick<UnifiedDocument, 'filename' | 'docType' | 'folderId' | 'tags' | 'createdAt' | 'legacy' | 'private'>>,
  opts: { justMe?: boolean } = {}
): FileGuessPast[] {
  // A Just me file never lends its tags or folder to a file the household
  // will see: only a new Just me file may learn from them.
  return docs
    .filter((d) => !d.legacy && (opts.justMe || !d.private))
    .slice()
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0))
    .map((d) => ({ filename: d.filename, docType: d.docType, folderId: d.folderId, tags: d.tags }));
}

/**
 * The fields a new file is uploaded with, on phone and web: the rules guess
 * from the household's own documents and folders. Spread into uploadDocument.
 */
export function newFileFields(
  file: { filename: string; mimeType: string | null; text?: string | null },
  ctx: { docs: Parameters<typeof fileGuessHistory>[0]; folders?: FileGuessFolder[]; folderId?: string | null; justMe?: boolean }
): { title: string; docType: DocType; folderId: string | null; expiryDate: string | null; tags: string[] } {
  const g = guessFileFields({
    filename: file.filename,
    mimeType: file.mimeType,
    text: file.text,
    folderId: ctx.folderId,
    folders: ctx.folders,
    history: fileGuessHistory(ctx.docs, { justMe: ctx.justMe }),
    today: todayISO(),
  });
  return { title: g.title, docType: g.docType, folderId: g.folderId, expiryDate: g.expiryDate, tags: g.tags };
}
