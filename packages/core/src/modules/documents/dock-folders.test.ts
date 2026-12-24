// HOUP-1129: which folders a file picked up in an open folder can go to from the dock.
import { describe, expect, it } from 'vitest';
import type { DocumentFolder } from '../../types';
import { dockFolders } from './document-folders';

describe('which folders the dock holds', () => {
  const folder = (id: string, parent_id: string | null = null) => ({ id, name: id, parent_id }) as DocumentFolder;
  const all = [folder('car'), folder('home'), folder('tax'), folder('kitchen', 'home'), folder('garden', 'home'), folder('oven', 'kitchen')];
  const names = (open: string | null, best: string | null = null) => dockFolders(all, open, best).map((f) => f.id);

  it('holds the top folders at the top, the likely one first', () => {
    expect(names(null)).toEqual(['car', 'home', 'tax']);
    expect(names(null, 'tax')).toEqual(['tax', 'car', 'home']);
  });
  it('holds what is inside an open folder, then its neighbours, then the folder around it', () => {
    expect(names('home')).toEqual(['garden', 'kitchen', 'car', 'tax']);
    expect(names('kitchen')).toEqual(['oven', 'garden', 'home']);
  });
});
