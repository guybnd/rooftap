// HOUP-1128: which folder cards Documents shows, and what each one says.
import { describe, expect, it, vi } from 'vitest';
import type { DocumentFolder } from '../../types';
import { MY_FILES_VIEW } from './document-folders';
import { cappedFolderCards, folderCards, folderRowMenu } from './folder-cards';

const folder = (id: string, name: string, over: Partial<DocumentFolder> = {}) => ({ id, name, parent_id: null, ...over }) as DocumentFolder;

describe('folderCards', () => {
  const folders = [folder('car', 'Car'), folder('tax', 'Tax', { icon: 'gift', color: 'mint' }), folder('old', '2024', { parent_id: 'tax' })];
  const documents = [{ folderId: 'car' }, { folderId: 'old' }, { folderId: null }];

  it('gives each folder its face, its line and whether it holds anything', () => {
    const cards = folderCards({ shown: folders.slice(0, 2), folders, documents, myFiles: 0 });
    expect(cards).toEqual([
      expect.objectContaining({ id: 'car', name: 'Car', icon: 'car', filled: true }),
      expect.objectContaining({ id: 'tax', name: 'Tax', icon: 'gift', colour: 'mint', filled: true }),
    ]);
    expect(cards[1].line).toContain('1 folder');
    expect(folderCards({ shown: [folders[2]], folders, documents: [], myFiles: 0 })[0]).toMatchObject({ line: 'Empty', filled: false });
  });

  it('leads with My files while you have a Just me file', () => {
    const cards = folderCards({ shown: folders.slice(0, 1), folders, documents, myFiles: 2 });
    expect(cards.map((c) => c.id)).toEqual([MY_FILES_VIEW, 'car']);
    expect(cards[0]).toMatchObject({ icon: 'lock', label: expect.stringContaining('only you can see them') });
  });
});

describe('cappedFolderCards', () => {
  const some = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `f${i}` }));
  it('shows eight and offers the rest, but never hides a single card', () => {
    expect(cappedFolderCards(some(8), false, null)).toMatchObject({ total: 0 });
    expect(cappedFolderCards(some(9), false, null).cards).toHaveLength(9);
    expect(cappedFolderCards(some(14), false, null)).toEqual({ cards: some(8), total: 14 });
    expect(cappedFolderCards(some(14), true, null)).toEqual({ cards: some(14), total: 0 });
  });
  it('opens for a new folder that would sit behind the row', () => {
    expect(cappedFolderCards(some(10), false, 'f9')).toEqual({ cards: some(10), total: 0 });
    expect(cappedFolderCards(some(10), false, 'f2').total).toBe(10);
    expect(cappedFolderCards(some(10), false, 'in-another-folder').total).toBe(10);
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
