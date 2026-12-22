import { describe, expect, it } from 'vitest';
import { datesInText, expiryFromText, fileNameWords, guessFileFields } from './file-guess';

const today = '2026-12-23';
const folders = [
  { id: 'f-ins', name: 'Insurance' },
  { id: 'f-id', name: 'ID personal' },
];

describe('guessFileFields', () => {
  it('files the AAMI policy PDF as insurance from its name and its text', () => {
    const g = guessFileFields({
      filename: 'AAMI Home New Policy Details HPA000.pdf',
      mimeType: 'application/pdf',
      folders,
      text: 'Home Insurance Policy Schedule. Period of insurance: 27/10/2026 to 27/10/2027. Premium $1,284.00',
      today,
    });
    expect(g.docType).toBe('insurance');
    expect(g.folderId).toBe('f-ins');
    expect(g.expiryDate).toBe('2027-10-27');
    expect(g.tags).toEqual(['insurance']);
    expect(g.title).toBe('AAMI Home New Policy Details HPA000');
    expect(g.reasons).toMatchObject({ docType: 'name', folderId: 'folder', expiryDate: 'text' });
  });

  it('follows what the household did with a similar file before', () => {
    const g = guessFileFields({
      filename: 'AAMI_Car_Renewal.pdf',
      mimeType: 'application/pdf',
      history: [
        { filename: 'Woolworths receipt.pdf', docType: 'receipt', folderId: null },
        { filename: 'AAMI Home New Policy Account.pdf', docType: 'other', folderId: 'f-ins', tags: ['insurance'] },
      ],
      today,
    });
    expect(g.folderId).toBe('f-ins');
    expect(g.reasons.folderId).toBe('history');
    expect(g.tags).toContain('insurance');
  });

  it('keeps a phone photo a photo and never links it by its number', () => {
    const g = guessFileFields({
      filename: '99917.jpg',
      mimeType: 'image/jpeg',
      history: [{ filename: '99916.jpg', docType: 'id_personal', folderId: 'f-id' }],
      today,
    });
    expect(g).toMatchObject({ docType: 'photo', folderId: null, expiryDate: null, title: '99917' });
  });

  it('puts the file in the folder it was dropped into, whatever else it guesses', () => {
    const g = guessFileFields({ filename: 'Dishwasher warranty.pdf', mimeType: 'application/pdf', folderId: 'f-kitchen', folders, today });
    expect(g).toMatchObject({ docType: 'warranty', folderId: 'f-kitchen' });
    expect(g.reasons.folderId).toBe('folder');
  });

  it('falls back to today\'s quick fields when nothing matches', () => {
    const g = guessFileFields({ filename: 'scan_0001.pdf', mimeType: 'application/pdf', today });
    expect(g).toMatchObject({ docType: 'other', folderId: null, expiryDate: null, tags: [], title: 'scan 0001' });
  });
});

describe('expiryFromText', () => {
  it('reads dates after the usual words, day first, and skips past ones', () => {
    expect(expiryFromText('Licence expires 28 Aug 2036', today)).toBe('2036-08-28');
    expect(expiryFromText('Valid until: 14.07.2027', today)).toBe('2027-07-14');
    expect(expiryFromText('Renewal date 2027-03-01', today)).toBe('2027-03-01');
    expect(expiryFromText('Expiry 01/01/2020', today)).toBeNull();
    expect(expiryFromText('Issued 3 March 2026', today)).toBeNull();
  });
});

describe('helpers', () => {
  it('splits file names into words', () => {
    expect(fileNameWords('IMMI_BridgingVisa-Grant.pdf')).toBe('immi bridging visa grant');
  });
  it('rejects impossible dates', () => {
    expect(datesInText('31/02/2027 and 30/04/2027')).toEqual(['2027-04-30']);
  });
});

describe('fileGuessHistory', () => {
  it('keeps real rows only, newest first', async () => {
    const { fileGuessHistory } = await import('./file-guess');
    const base = { docType: 'other', folderId: null, tags: [] };
    const h = fileGuessHistory([
      { ...base, filename: 'old.pdf', createdAt: '2026-01-01', legacy: false },
      { ...base, filename: 'legacy.pdf', createdAt: '2026-12-01', legacy: true },
      { ...base, filename: 'new.pdf', createdAt: '2026-06-01', legacy: false },
    ]);
    expect(h.map((p) => p.filename)).toEqual(['new.pdf', 'old.pdf']);
  });
});

describe('review findings (HOUP-1053)', () => {
  it('never lends a Just me file\'s tags or folder to a shared upload', async () => {
    const { newFileFields } = await import('./file-guess');
    const docs = [{ filename: 'Smith lawyer letter.pdf', docType: 'legal', folderId: 'f-private', tags: ['private-tag'], createdAt: '2026-12-01', legacy: false, private: true }];
    expect(newFileFields({ filename: 'Smith quote.pdf', mimeType: 'application/pdf' }, { docs })).toMatchObject({ folderId: null, tags: [] });
    expect(newFileFields({ filename: 'Smith quote.pdf', mimeType: 'application/pdf' }, { docs, justMe: true })).toMatchObject({ folderId: 'f-private' });
  });

  it('lets the file name beat a word deep in the text', () => {
    const g = guessFileFields({ filename: 'Dishwasher warranty.pdf', mimeType: 'application/pdf', text: 'See our returns policy for details', today });
    expect(g.docType).toBe('warranty');
  });

  it('takes the expiry from the same sentence only', () => {
    expect(expiryFromText('Period of insurance: 27/10/2026 to 27/10/2027. Renewal premium due 15/10/2027', today)).toBe('2027-10-27');
    expect(expiryFromText('Valid to 30/06/2027 \u2014 issued 01/07/2026 \u2014 next review 01/01/2030', today)).toBe('2027-06-30');
    expect(expiryFromText('Expiry date: see page 2. Invoice dated 05/05/2027', today)).toBeNull();
    expect(expiryFromText('exp 01/02/99, expires 01/02/99', today)).toBeNull();
  });

  it('keeps photos photos and does not link app prefixes', () => {
    expect(guessFileFields({ filename: 'Super bowl party.jpg', mimeType: 'image/jpeg', today }).docType).toBe('photo');
    const g = guessFileFields({
      filename: 'WhatsApp Image 2026-12-01 at 10.00.00.jpeg',
      mimeType: 'image/jpeg',
      history: [{ filename: 'WhatsApp Image 2026-11-01.jpeg', docType: 'id_personal', folderId: 'f-id' }],
      today,
    });
    expect(g).toMatchObject({ docType: 'photo', folderId: null });
    expect(guessFileFields({ filename: 'Passport scan.jpg', mimeType: 'image/jpeg', today }).docType).toBe('id_personal');
  });

  it('keeps the type the name says over history', () => {
    const g = guessFileFields({ filename: 'Bunnings receipt.pdf', mimeType: 'application/pdf', history: [{ filename: 'Bunnings drill.pdf', docType: 'warranty', folderId: 'f-w' }], today });
    expect(g).toMatchObject({ docType: 'receipt', folderId: 'f-w' });
  });
});

describe('second review (HOUP-1053)', () => {
  it('keeps spaced dash ranges and dotted months', () => {
    expect(expiryFromText('Period of insurance: 27/10/2026 - 27/10/2027', today)).toBe('2027-10-27');
    expect(expiryFromText('Period of insurance: 27/10/2026 \u2013 27/10/2027', today)).toBe('2027-10-27');
    expect(expiryFromText('Expires 14 Jul. 2027', today)).toBe('2027-07-14');
    expect(expiryFromText('Expires: Dec. 15, 2027', today)).toBe('2027-12-15');
  });
  it('reads a range only from a word between two dates', () => {
    expect(expiryFromText('Valid until 30/06/2027 subject to conditions, review 01/07/2028', today)).toBe('2027-06-30');
  });
  it('knows common bills and statements', () => {
    const t = (filename: string) => guessFileFields({ filename, mimeType: 'application/pdf', today }).docType;
    expect(t('Origin electricity bill.pdf')).toBe('invoice');
    expect(t('Water bill March.pdf')).toBe('invoice');
    expect(t('Bill Gates biography.pdf')).toBe('other');
    expect(t('Registration renewal.pdf')).toBe('vehicle');
    expect(t('Super statement.pdf')).toBe('tax_financial');
  });
});
