import { describe, expect, it } from 'vitest';
import { cleanFileReading, mergeFileReading, readingPatch, type FileReadResult } from './file-reading';
import { guessFileFields } from './file-guess';

const folders = [
  { id: 'f-ins', name: 'Insurance' },
  { id: 'f-home', name: 'Home' },
];
const today = '2026-12-22';

describe('cleanFileReading', () => {
  it('keeps only known types, real folders and real days', () => {
    const r = cleanFileReading(
      {
        title: '  AAMI home   insurance policy ',
        doc_type: 'insurance',
        folder_id: 'f-ins',
        expiry_date: '2027-10-27',
        tags: ['AAMI', 'aami', 'Home'],
        summary: 'Home insurance policy for 12 Rose St.',
        suggestions: [
          { kind: 'reminder', label: 'Remind me a month before it renews', date: '2027-09-27', amount: null, target: null },
          { kind: 'spam', label: 'x' },
          { kind: 'cost', label: '', amount: 5 },
        ],
      },
      { folders }
    );
    expect(r.title).toBe('AAMI home insurance policy');
    expect(r.docType).toBe('insurance');
    expect(r.folderId).toBe('f-ins');
    expect(r.expiryDate).toBe('2027-10-27');
    expect(r.tags).toEqual(['aami', 'home']);
    expect(r.suggestions).toHaveLength(1);
  });

  it('drops a made-up folder, an unknown type and an impossible day', () => {
    const r = cleanFileReading({ doc_type: 'spaceship', folder_id: 'other-household', expiry_date: '2027-02-30' }, { folders });
    expect(r.docType).toBeNull();
    expect(r.folderId).toBeNull();
    expect(r.expiryDate).toBeNull();
  });

  it('drops a type the table refuses, and prototype keys', () => {
    expect(cleanFileReading({ doc_type: 'bill' }, { folders }).docType).toBeNull();
    expect(cleanFileReading({ doc_type: 'constructor' }, { folders }).docType).toBeNull();
    expect(cleanFileReading({ doc_type: '__proto__' }, { folders }).docType).toBeNull();
  });

  it('survives junk', () => {
    expect(cleanFileReading(null, { folders }).tags).toEqual([]);
    expect(cleanFileReading('nope', { folders }).title).toBeNull();
  });
});

describe('mergeFileReading', () => {
  const read = cleanFileReading(
    { title: 'AAMI home insurance policy', doc_type: 'insurance', folder_id: 'f-ins', expiry_date: '2027-10-27', tags: ['aami'] },
    { folders }
  );

  it('the model names and types a file the rules could not', () => {
    const guess = guessFileFields({ filename: '99917.pdf', mimeType: 'application/pdf', folders, today });
    const out = mergeFileReading(guess, read);
    expect(out.by).toBe('model');
    expect(out.fields).toMatchObject({ title: 'AAMI home insurance policy', docType: 'insurance', folderId: 'f-ins', expiryDate: '2027-10-27' });
    expect(out.fields.reasons).toMatchObject({ docType: 'read', folderId: 'read', expiryDate: 'read' });
  });

  it('a dropped folder wins over the model', () => {
    const guess = guessFileFields({ filename: '99917.pdf', mimeType: 'application/pdf', folders, folderId: 'f-home', today });
    expect(mergeFileReading(guess, read, { droppedFolderId: 'f-home' }).fields.folderId).toBe('f-home');
  });

  it("the household's own habit wins over the model's folder, unless a person said where", () => {
    const guess = guessFileFields({
      filename: 'AAMI renewal.pdf',
      mimeType: 'application/pdf',
      folders,
      history: [{ filename: 'AAMI car.pdf', docType: 'insurance', folderId: 'f-home', tags: [] }],
      today,
    });
    expect(mergeFileReading(guess, read).fields.folderId).toBe('f-home');
    expect(mergeFileReading(guess, read, { told: true }).fields.folderId).toBe(read.folderId);
  });

  it("a type-named folder follows the model's type, not the rules'", () => {
    const named = [
      { id: 'f-inv', name: 'Invoices' },
      { id: 'f-ins', name: 'Insurance' },
    ];
    const reread = cleanFileReading({ doc_type: 'insurance', folder_id: null }, { folders: named });
    const asInvoice = guessFileFields({ filename: 'Invoice 42.pdf', mimeType: 'application/pdf', folders: named, today });
    expect(asInvoice.folderId).toBe('f-inv');
    expect(mergeFileReading(asInvoice, reread, { folders: named }).fields.folderId).toBe('f-ins');
    const unnamed = guessFileFields({ filename: '99917.pdf', mimeType: 'application/pdf', folders: named, today });
    expect(mergeFileReading(unnamed, reread, { folders: named }).fields.folderId).toBe('f-ins');
  });

  it('with no reading, the rules guess stands', () => {
    const guess = guessFileFields({ filename: 'Invoice 42.pdf', mimeType: 'application/pdf', today });
    const out = mergeFileReading(guess, null);
    expect(out.by).toBe('rules');
    expect(out.fields.docType).toBe('invoice');
  });
});

describe('readingPatch', () => {
  const uploaded = { title: '99917', docType: 'other' as const, folderId: null, expiryDate: null, tags: [] };
  const read: FileReadResult = {
    fields: { title: 'AAMI home insurance policy', docType: 'insurance', folderId: 'f-ins', expiryDate: '2027-10-27', tags: ['aami'], reasons: {} },
    summary: 'Home insurance.',
    suggestions: [],
    by: 'model',
  };

  it('fills every field the person has not touched', () => {
    const p = readingPatch(uploaded, { title: '99917', doc_type: 'other', folder_id: null, expiry_date: null, tags: [], metadata: {} }, read);
    expect(p).toMatchObject({ title: 'AAMI home insurance policy', doc_type: 'insurance', folder_id: 'f-ins', expiry_date: '2027-10-27', tags: ['aami'] });
    expect(p.metadata).toMatchObject({ read: { summary: 'Home insurance.', by: 'model' } });
  });

  it('never undoes an edit made while the file was read', () => {
    const p = readingPatch(uploaded, { title: 'My policy', doc_type: 'contract', folder_id: 'f-home', expiry_date: null, tags: ['mine'], metadata: { a: 1 } }, read);
    expect(p.title).toBeUndefined();
    expect(p.doc_type).toBeUndefined();
    expect(p.folder_id).toBeUndefined();
    expect(p.tags).toBeUndefined();
    expect(p.expiry_date).toBe('2027-10-27');
    expect(p.metadata).toMatchObject({ a: 1 });
  });
});
