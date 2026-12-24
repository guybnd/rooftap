// HOUP-1128: which folder cards Documents shows, and what each one says.
import { describe, expect, it, vi } from 'vitest';
import type { DocumentFolder } from '../../types';
import { MY_FILES_VIEW } from './document-folders';
import { addDaysISO, todayISO } from '../../date-utils';
import { FOLDER_EXPIRY_DAYS, cappedCards, folderBellTilt, folderCardLine, folderCardLineParts, folderCards, folderRowMenu, ringsFolderBell } from './folder-cards';

const folder = (id: string, name: string, over: Partial<DocumentFolder> = {}) => ({ id, name, parent_id: null, ...over }) as DocumentFolder;

describe('folderCards', () => {
  const folders = [folder('car', 'Car'), folder('tax', 'Tax', { icon: 'gift', color: 'mint' }), folder('old', '2024', { parent_id: 'tax' })];
  const documents = [{ folderId: 'car', title: 'Rego', filename: 'a.pdf', expiryDate: null }, { folderId: 'old', title: 'Return', filename: 'b.pdf', expiryDate: null }, { folderId: null, title: null, filename: 'c.pdf', expiryDate: null }];

  it('gives each folder its face, its line and whether it holds anything', () => {
    const cards = folderCards({ shown: folders.slice(0, 2), folders, documents, myFiles: 0, today: todayISO() });
    expect(cards).toEqual([
      expect.objectContaining({ id: 'car', name: 'Car', icon: 'car', filled: true }),
      expect.objectContaining({ id: 'tax', name: 'Tax', icon: 'gift', colour: 'mint', filled: true }),
    ]);
    expect(cards[1].line).toContain('1 folder');
    expect(folderCards({ shown: [folders[2]], folders, documents: [], myFiles: 0, today: todayISO() })[0]).toMatchObject({ line: 'Empty', filled: false });
  });

  it('leads with My files while you have a Just me file', () => {
    const cards = folderCards({ shown: folders.slice(0, 1), folders, documents, myFiles: 2, today: todayISO() });
    expect(cards.map((c) => c.id)).toEqual([MY_FILES_VIEW, 'car']);
    expect(cards[0]).toMatchObject({ icon: 'lock', label: expect.stringContaining('only you can see them') });
  });
});

describe('what expires next in a folder', () => {
  const inDays = (n: number) => addDaysISO(todayISO(), n);
  const folders = [folder('car', 'Car'), folder('old', 'Old papers', { parent_id: 'car' }), folder('tax', 'Tax')];
  const file = (folderId: string, title: string, days: number | null) => ({ folderId, title, filename: 'scan.pdf', expiryDate: days === null ? null : inDays(days) });
  const cardsFor = (documents: ReturnType<typeof file>[], shown = folders.filter((f) => !f.parent_id), all = folders) => folderCards({ shown, folders: all, documents, myFiles: 0, today: todayISO() });

  it('names the soonest file in it or under it, with its day, and keeps the count for a screen reader', () => {
    const [car, tax] = cardsFor([file('car', 'Insurance', 40), file('old', 'Rego', 1), file('car', 'Service book', null), file('tax', 'Return', null)]);
    expect(car).toMatchObject({ line: 'Rego', expires: 'Tomorrow', filled: true, label: 'Car, folder, 3 documents · 1 folder, Rego expires Tomorrow' });
    expect(tax).toMatchObject({ line: '1 document' });
    expect(tax.expires).toBeUndefined();
  });

  it('goes by the day it is given, so a page left open turns at midnight', () => {
    const on = (today: string) => folderCards({ shown: [folders[0]], folders, documents: [{ folderId: 'car', title: 'Rego', filename: 'a.pdf', expiryDate: '2027-03-02' }], myFiles: 0, today })[0].expires;
    expect(['2027-03-01', '2027-03-02', '2027-03-03'].map(on)).toEqual(['Tomorrow', 'Today', undefined]);
  });

  it('says nothing about a file that has expired or is more than 60 days off', () => {
    const lines = (days: number) => cardsFor([file('car', 'Rego', days)])[0].expires;
    expect([lines(-1), lines(FOLDER_EXPIRY_DAYS + 1)]).toEqual([undefined, undefined]);
    expect(lines(0)).toBe('Today');
    expect(lines(FOLDER_EXPIRY_DAYS)).toBeTruthy();
  });

  it('shows the count again once its switch is off, and only on that folder', () => {
    const off = folders.map((f) => (f.id === 'car' ? { ...f, shows_expiry: false } : f));
    expect(cardsFor([file('old', 'Rego', 3)], off, off).map((c) => c.expires)).toEqual([undefined, expect.any(String), undefined]);
  });

  it('survives folders that hold each other', () => {
    const loop = [folder('a', 'A', { parent_id: 'b' }), folder('b', 'B', { parent_id: 'a' })];
    expect(cardsFor([file('a', 'Rego', 3)], loop, loop).every((c) => c.line === 'Rego')).toBe(true);
  });

  it('draws the day apart from the name, so only the name is cut short', () => {
    expect(folderCardLineParts(folderCardLine({ line: 'Rego', expires: '14 Jan' }))).toEqual({ words: 'Rego', day: ' · 14 Jan' });
    expect(folderCardLineParts(folderCardLine({ line: '4 documents' }))).toEqual({ words: '4 documents', day: null });
  });

  it('rings a bell once for each date', () => {
    expect([ringsFolderBell('car', '14 Jan'), ringsFolderBell('car', '14 Jan'), ringsFolderBell('car', '15 Jan')]).toEqual([true, false, true]);
    expect(folderBellTilt(0)).toBe(0);
    expect(Math.abs(folderBellTilt(1))).toBe(0);
  });
});

describe('cappedCards', () => {
  const some = (n: number) => Array.from({ length: n }, (_, i) => i);
  it('shows eight and offers the rest, but never hides a single card', () => {
    expect(cappedCards(some(8), false)).toMatchObject({ total: 0 });
    expect(cappedCards(some(9), false).cards).toHaveLength(9);
    expect(cappedCards(some(14), false)).toEqual({ cards: some(8), total: 14 });
    expect(cappedCards(some(14), true)).toEqual({ cards: some(14), total: 0 });
  });
  it('opens for a card to keep, like a new folder, that would sit behind the row', () => {
    const keep = (n: number) => ({ keep: (card: number) => card === n });
    expect(cappedCards(some(10), false, keep(9))).toEqual({ cards: some(10), total: 0 });
    expect(cappedCards(some(10), false, keep(2)).total).toBe(10);
    expect(cappedCards(some(10), false, keep(99)).total).toBe(10);
  });
});

describe('folderRowMenu', () => {
  it('runs each move, and keeps Delete apart', () => {
    const run = { open: vi.fn(), edit: vi.fn(), move: vi.fn(), remove: vi.fn() };
    const menu = folderRowMenu({ name: 'Car' }, run);
    expect(menu.title).toBe('Car');
    for (const a of menu.actions) if (a && 'run' in a) a.run?.();
    for (const f of Object.values(run)) expect(f).toHaveBeenCalledTimes(1);
    expect(menu.actions.at(-1)).toMatchObject({ id: 'delete', group: 'danger' });
  });
});
