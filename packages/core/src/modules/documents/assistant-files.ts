// Pure helpers for the Assistant's document tools (read_document and
// upload_document in apps/web/src/lib/mcp/tools/documents-tools.ts): folder
// paths given as words, file names, file types and a page of a long text.
// The tools run on the server; these stay here so they can be tested alone.
// Server code imports this file, so it never imports documents.ts (which
// reaches the client-only synced stores).

import type { DocumentFolder } from '../../types';
import { folderBreadcrumb } from './document-folders';

/** The kinds of file Documents takes (DOCUMENT_ACCEPTED_TYPES in documents.ts). */
export type AcceptedDocumentType = 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf';

/** metadata.added_via on a document the Assistant filed (upload_document). */
export const ADDED_VIA_ASSISTANT = 'assistant';
const APP_NAME_MAX = 40;

/**
 * The metadata of a document a tool filed: by the Assistant, or by the
 * connected app of this name. An app names itself, so the name is cleaned and
 * cut before the household sees it on the file's row (documentFooter).
 */
export function addedViaMetadata(app?: string | null): { added_via: string; added_via_app?: string } {
  const name = [...(app ?? '').replace(/\s+/g, ' ').replace(/[\p{Cc}\p{Cf}]/gu, '').trim()].slice(0, APP_NAME_MAX).join('').trim();
  return { added_via: ADDED_VIA_ASSISTANT, ...(name ? { added_via_app: name } : {}) };
}

/** A folder path never nests deeper than this when the Assistant names it. */
export const ASSISTANT_FOLDER_DEPTH = 8;
/** The longest folder name the Assistant may create. */
export const ASSISTANT_FOLDER_NAME_MAX = 80;
/** The most text one read_document call gives back; the rest comes with next_offset. */
export const DOCUMENT_TEXT_PAGE_CHARS = 10_000;
/**
 * The largest file upload_document takes. The file arrives inside the tool
 * call as base64, and a hosted request body is capped at about 4.5 MB.
 */
export const ASSISTANT_UPLOAD_MAX_BYTES = 3 * 1024 * 1024;
export const ASSISTANT_UPLOAD_MAX_LABEL = '3 MB';
/** The largest file a connected app may send by link (start_upload). The server reads it whole to check it. */
export const LINK_UPLOAD_MAX_BYTES = 25 * 1024 * 1024;
export const LINK_UPLOAD_MAX_LABEL = '25 MB';

/** "Israel / Insurance" or "Israel/Insurance" as folder names, root first. */
export function splitFolderPath(path: string | null | undefined): string[] {
  return (path ?? '')
    .split('/')
    .map((part) => part.trim().replace(/\s+/g, ' '))
    .filter(Boolean);
}

/** Why a folder path can't be used, or null when it can. */
export function folderPathProblem(names: readonly string[]): string | null {
  if (names.length > ASSISTANT_FOLDER_DEPTH) return `A folder path can be at most ${ASSISTANT_FOLDER_DEPTH} folders deep.`;
  const long = names.find((n) => n.length > ASSISTANT_FOLDER_NAME_MAX);
  if (long) return `Folder names can be at most ${ASSISTANT_FOLDER_NAME_MAX} characters.`;
  return null;
}

const sameName = (a: string, b: string) => a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();

/**
 * Walks a folder path through the household's folders, matching names without
 * regard to case. Gives the deepest folder that exists (null = the root) and
 * the names still to create under it, in order. A folder whose own name holds
 * a slash ("Tax 2025/26") is found by its whole path, since the split takes
 * its name apart.
 */
export function planFolderPath(
  folders: readonly DocumentFolder[],
  names: readonly string[],
): { parentId: string | null; missing: string[] } {
  let parentId: string | null = null;
  for (let i = 0; i < names.length; i++) {
    const found: DocumentFolder | undefined = folders.find((f) => (f.parent_id ?? null) === parentId && sameName(f.name, names[i]));
    if (!found) return slashedFolder(folders, names, i) ?? { parentId, missing: names.slice(i) };
    parentId = found.id;
  }
  return { parentId, missing: [] };
}

/** The deepest folder on the path that only its whole path finds, past the first `known` names. */
function slashedFolder(folders: readonly DocumentFolder[], names: readonly string[], known: number): { parentId: string; missing: string[] } | null {
  if (!folders.some((f) => f.name.includes('/'))) return null;
  const paths = folders.map((f) => ({ id: f.id, names: splitFolderPath(folderBreadcrumb([...folders], f.id).map((p) => p.name).join('/')) }));
  for (let end = names.length; end > known; end--) {
    const found = paths.find((p) => p.names.length === end && p.names.every((n, i) => sameName(n, names[i])));
    if (found) return { parentId: found.id, missing: names.slice(end) };
  }
  return null;
}

const MIME_BY_EXTENSION: Record<string, AcceptedDocumentType> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

/** The file's type from its name, when Documents takes that kind of file. */
export function documentMimeFromFilename(filename: string): AcceptedDocumentType | null {
  const ext = filename.toLowerCase().split('.').pop() ?? '';
  return MIME_BY_EXTENSION[ext] ?? null;
}

/** The file's type from its first bytes (PDF, JPEG, PNG, WebP), or null. */
export function documentMimeFromBytes(bytes: Uint8Array): AcceptedDocumentType | null {
  const at = (i: number) => bytes[i];
  if (at(0) === 0x25 && at(1) === 0x50 && at(2) === 0x44 && at(3) === 0x46) return 'application/pdf';
  if (at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff) return 'image/jpeg';
  if (at(0) === 0x89 && at(1) === 0x50 && at(2) === 0x4e && at(3) === 0x47) return 'image/png';
  if (at(0) === 0x52 && at(1) === 0x49 && at(2) === 0x46 && at(3) === 0x46 && at(8) === 0x57 && at(9) === 0x45 && at(10) === 0x42 && at(11) === 0x50) {
    return 'image/webp';
  }
  return null;
}

const EXTENSION_BY_MIME: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

/** A storage-safe file name, with the extension the file's type needs. */
export function safeDocumentFilename(filename: string, mimeType: string): string {
  const base = filename
    .replace(/\.[^.]*$/, '')
    .replace(/[^\w\- ]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 80);
  return `${base || 'file'}.${EXTENSION_BY_MIME[mimeType] ?? 'bin'}`;
}

/** The person's own file name, any language kept, with the extension of the file's real type. */
export function documentDisplayFilename(filename: string, mimeType: string): string {
  const base = filename
    .split(/[\\/]/)
    .pop()!
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f]/g, '')
    // Direction and zero-width marks can make "bill\u202Efdp.exe" read as another type.
    .replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '')
    .replace(/\.[^.]*$/, '')
    .trim()
    .slice(0, 150);
  return `${base || 'file'}.${EXTENSION_BY_MIME[mimeType] ?? 'bin'}`;
}

/** One page of a long text: `limit` characters from `offset`, and where the next page starts. */
export function textPage(
  text: string,
  offset = 0,
  limit = DOCUMENT_TEXT_PAGE_CHARS,
): { text: string; offset: number; total_chars: number; next_offset: number | null } {
  const start = Math.max(0, Math.min(offset, text.length));
  const end = Math.min(text.length, start + Math.max(1, limit));
  return { text: text.slice(start, end), offset: start, total_chars: text.length, next_offset: end < text.length ? end : null };
}

/** Text from a PDF with its runs of spaces and blank lines squeezed. */
export function tidyExtractedText(text: string): string {
  return text
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
