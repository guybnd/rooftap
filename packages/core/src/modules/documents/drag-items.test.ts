import { describe, expect, it, vi } from 'vitest';
import type { DocumentFolder } from '../../types';
import { folderKey, MY_FILES_VIEW } from './document-folders';
import type { UnifiedDocument } from './documents';
import { dragItems } from './drag-items';

const doc = (key: string, folderId: string | null = null) => ({ key, title: key, docType: 'other', folderId, createdAt: '2026-01-01', tags: [], metadata: {} }) as unknown as UnifiedDocument;
const folders = [{ id: 'car', name: 'Car', parent_id: null }, { id: 'tax', name: 'Tax', parent_id: null }] as DocumentFolder[];
const icon = () => null;

function setup(ticked: string[] = []) {
  const filing = { select: { on: ticked.length > 0, keys: new Set(ticked), exit: vi.fn() }, dropOnFolder: vi.fn(), dropFolder: vi.fn() };
  const own = doc('own');
  return { filing, items: dragItems({ docs: [doc('a', 'car'), doc('b')], folders, myFiles: [own], filing: filing as never, iconOf: () => icon }) };
}

describe('what a drag on Documents holds', () => {
  it('is the pressed file, or every ticked one with it in front', () => {
    expect(setup().items.held('a')).toEqual(['a']);
    expect(setup(['a', 'b']).items.held('b')).toEqual(['b', 'a']);
    expect(setup(['a']).items.held('b')).toEqual(['b']);
  });

  it('shows a file with its icon and a folder with its picture', () => {
    const { items } = setup();
    expect(items.item('a')).toMatchObject({ key: 'a', title: 'a', Icon: icon });
    expect(items.item(folderKey('car'))).toMatchObject({ title: 'Car', folder: { filled: true } });
    expect(items.item('gone')).toBeNull();
  });

  it('looks inside a folder, an empty one and your own files', () => {
    const { items } = setup();
    expect(items.peek('car')).toMatchObject({ files: [{ key: 'a' }], folder: { filled: true } });
    expect(items.peek('tax')).toMatchObject({ files: [], line: 'Empty' });
    expect(items.peek(MY_FILES_VIEW)?.files.map((f) => f.key)).toEqual(['own']);
    expect(items.peek('gone')).toBeNull();
  });

  it('files the files, or moves the folder', () => {
    const { items, filing } = setup(['a', 'b']);
    const landed = Promise.resolve();
    items.onDrop([folderKey('car')], 'tax', landed);
    expect(filing.dropFolder).toHaveBeenCalledWith('car', 'tax', landed);
    expect(filing.select.exit).not.toHaveBeenCalled();
    items.onDrop(['a', 'b'], 'tax', landed);
    expect(filing.dropOnFolder).toHaveBeenCalledWith(['a', 'b'], 'tax', landed);
    expect(filing.select.exit).toHaveBeenCalled();
  });
});
