import { describe, expect, it } from 'vitest';
import type { DocumentFolder } from '../../types';
import {
  addedViaMetadata,
  documentDisplayFilename,
  documentMimeFromBytes,
  documentMimeFromFilename,
  folderPathProblem,
  planFolderPath,
  safeDocumentFilename,
  splitFolderPath,
  textPage,
  tidyExtractedText,
} from './assistant-files';
import { documentFooter } from './documents';

const folder = (id: string, name: string, parent_id: string | null): DocumentFolder => ({
  id,
  name,
  parent_id,
  group_id: 'g1',
  created_by: 'u1',
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
});

describe('folder paths the Assistant names', () => {
  it('splits a path of names, root first, with spaces tidied', () => {
    expect(splitFolderPath(' Israel /  Insurance  / ')).toEqual(['Israel', 'Insurance']);
    expect(splitFolderPath('Israel/Tel Aviv   flat')).toEqual(['Israel', 'Tel Aviv flat']);
    expect(splitFolderPath(undefined)).toEqual([]);
  });

  it('refuses a path too deep or a name too long', () => {
    expect(folderPathProblem(['a', 'b'])).toBeNull();
    expect(folderPathProblem(Array(9).fill('a'))).toMatch(/8 folders deep/);
    expect(folderPathProblem(['x'.repeat(81)])).toMatch(/80 characters/);
  });

  it('walks existing folders without regard to case and lists the ones to make', () => {
    const folders = [folder('f1', 'Israel', null), folder('f2', 'Insurance', 'f1'), folder('f3', 'Insurance', null)];
    expect(planFolderPath(folders, ['israel', 'INSURANCE'])).toEqual({ parentId: 'f2', missing: [] });
    expect(planFolderPath(folders, ['Israel', 'Pension', 'Harel'])).toEqual({ parentId: 'f1', missing: ['Pension', 'Harel'] });
    expect(planFolderPath(folders, ['Australia'])).toEqual({ parentId: null, missing: ['Australia'] });
    expect(planFolderPath(folders, [])).toEqual({ parentId: null, missing: [] });
  });

  it('finds a folder whose own name has a slash, and what is under it', () => {
    const folders = [folder('t', 'Tax', null), folder('y', '2025/26', 't'), folder('r', 'Returns', 'y')];
    const plan = (path: string) => planFolderPath(folders, splitFolderPath(path));
    expect(plan('tax / 2025/26')).toEqual({ parentId: 'y', missing: [] });
    expect(plan('Tax / 2025/26 / Returns')).toEqual({ parentId: 'r', missing: [] });
    expect(plan('Tax / 2025/26 / Letters')).toEqual({ parentId: 'y', missing: ['Letters'] });
    expect(plan('Tax / 2024')).toEqual({ parentId: 't', missing: ['2024'] });
  });
});

describe('file types and names', () => {
  it('knows a PDF, JPEG, PNG and WebP by their first bytes, and nothing else', () => {
    expect(documentMimeFromBytes(new TextEncoder().encode('%PDF-1.7'))).toBe('application/pdf');
    expect(documentMimeFromBytes(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(documentMimeFromBytes(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d]))).toBe('image/png');
    expect(documentMimeFromBytes(new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8 '))).toBe('image/webp');
    expect(documentMimeFromBytes(new TextEncoder().encode('<html>'))).toBeNull();
    expect(documentMimeFromBytes(new TextEncoder().encode('PK\u0003\u0004'))).toBeNull();
  });

  it('reads a type from a file name', () => {
    expect(documentMimeFromFilename('Policy.PDF')).toBe('application/pdf');
    expect(documentMimeFromFilename('scan.jpeg')).toBe('image/jpeg');
    expect(documentMimeFromFilename('notes.docx')).toBeNull();
  });

  it('makes a storage-safe name with the extension of the real type', () => {
    expect(safeDocumentFilename('Migdal home policy 2027.pdf', 'application/pdf')).toBe('Migdal-home-policy-2027.pdf');
    expect(safeDocumentFilename('פוליסה.pdf', 'application/pdf')).toBe('file.pdf');
    expect(safeDocumentFilename('photo.pdf', 'image/png')).toBe('photo.png');
  });

  it("keeps the person's own file name, in any language, with the real type's extension", () => {
    expect(documentDisplayFilename('פוליסה.pdf', 'application/pdf')).toBe('פוליסה.pdf');
    expect(documentDisplayFilename('C:\\scans\\Migdal 2027.PDF', 'application/pdf')).toBe('Migdal 2027.pdf');
    expect(documentDisplayFilename('photo.pdf', 'image/png')).toBe('photo.png');
    expect(documentDisplayFilename('.pdf', 'application/pdf')).toBe('file.pdf');
    expect(documentDisplayFilename('bill\u202Egnp.exe.pdf', 'application/pdf')).toBe('billgnp.exe.pdf');
    expect(documentDisplayFilename('a\u200Bb\u2066c.pdf', 'application/pdf')).toBe('abc.pdf');
  });
});

describe('long text in parts', () => {
  it('gives one part and where the next starts', () => {
    expect(textPage('abcdefghij', 0, 4)).toEqual({ text: 'abcd', offset: 0, total_chars: 10, next_offset: 4 });
    expect(textPage('abcdefghij', 8, 4)).toEqual({ text: 'ij', offset: 8, total_chars: 10, next_offset: null });
    expect(textPage('abc', 99, 4)).toEqual({ text: '', offset: 3, total_chars: 3, next_offset: null });
  });

  it('squeezes the spaces and blank lines a PDF leaves', () => {
    expect(tidyExtractedText('  Policy   no.\t 4471 \n\n\n\n Excess  $500 ')).toBe('Policy no. 4471\n\nExcess $500');
  });
});

describe('document row footer', () => {
  const name = (id: string) => (id === 'u1' ? 'Guy' : null);
  it('says the Assistant filed a file it uploaded', () => {
    expect(documentFooter({ uploadedBy: 'u1', source: 'capture', metadata: { added_via: 'assistant' } }, name, {})).toBe('Guy · Assistant');
  });
  it('names the connected app that filed it, in its own cleaned words', () => {
    const footer = (app: string | null) => documentFooter({ uploadedBy: 'u1', source: 'capture', metadata: addedViaMetadata(app) }, name, {});
    expect(footer('Duet')).toBe('Guy · Duet');
    expect(footer(' Du\u202Eet\n app ')).toBe('Guy · Duet app');
    expect(footer('x'.repeat(200))).toBe(`Guy · ${'x'.repeat(40)}`);
    expect(footer('\u200B')).toBe('Guy · Assistant');
    expect(footer(null)).toBe('Guy · Assistant');
  });
  it('keeps the old footers', () => {
    expect(documentFooter({ uploadedBy: 'u1', source: 'capture', metadata: {} }, name, {})).toBe('Guy');
    expect(documentFooter({ uploadedBy: 'u1', source: 'warranty', metadata: {} }, name, {})).toBe('Guy · Warranties');
    expect(documentFooter({ uploadedBy: null, source: 'cost', metadata: {}, impliedEntity: { type: 'cost_item', id: 'c1' } }, name, { c1: 'Rent' })).toBe('Rent');
  });
});
