import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DocumentFolder } from '../../types';
import { MY_FILES_VIEW } from './document-folders';
import type { UnifiedDocument } from './documents';
import { createFolderPeekStore, FOLDER_PEEK, peekDocuments, peekFan, peekPose } from './folder-peek';

const picture = { x: 40, y: 500, w: 38, h: 31 };
const screen = { width: 390, top: 40 };

describe('the fan (HOUP-1135)', () => {
  it('stands over the folder, each card one step higher and kept on the screen', () => {
    const { from, to } = peekFan(picture, 4, screen);
    expect(from).toEqual({ x: 59, y: 515.5 });
    expect(to.map((c) => c.y)).toEqual([469, 417, 365, 313]);
    for (const { x } of to) expect(x - FOLDER_PEEK.card.width / 2).toBeGreaterThan(0);
    expect(to.map((c) => c.lean)).toEqual([-2.2, 1.6, -1.2, 2]);
  });

  it('goes under a folder that has no room above it', () => {
    const { to } = peekFan({ ...picture, y: 190 }, 4, screen);
    expect(to[0].y).toBe(190 + 31 + 18 + 23);
    // One card fits above the same folder.
    expect(peekFan({ ...picture, y: 190 }, 1, screen).to[0].y).toBeLessThan(190);
  });

  it('a card starts small in the folder and ends in its place', () => {
    const { from, to } = peekFan(picture, 1, screen);
    expect(peekPose(from, to[0], 0)).toEqual({ x: from.x, y: from.y, lean: expect.closeTo(0), scale: 0.2, opacity: 0 });
    expect(peekPose(from, to[0], 1)).toMatchObject({ y: to[0].y, lean: to[0].lean, scale: 1, opacity: 1 });
  });
});

it('shows the newest files of the folder and of the ones in it', () => {
  const doc = (id: string, folderId: string | null, createdAt: string) => ({ key: id, folderId, createdAt }) as UnifiedDocument;
  const folders = [{ id: 'car', parent_id: null }, { id: 'old', parent_id: 'car' }] as DocumentFolder[];
  const docs = [doc('a', 'car', '2026-01-01'), doc('b', 'old', '2026-03-01'), doc('c', null, '2026-04-01'), doc('d', 'car', '2026-02-01')];
  expect(peekDocuments(docs, folders, 'car', []).map((d) => d.key)).toEqual(['b', 'd', 'a']);
  expect(peekDocuments(docs, folders, MY_FILES_VIEW, [docs[2]]).map((d) => d.key)).toEqual(['c']);
});

describe('the store', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  it('folds back in before it goes, once', () => {
    const store = createFolderPeekStore();
    const open = () => store.open({ folder: { id: 'car', icon: 'car', colour: 'pink', filled: true }, picture, files: [], line: '1 document', fan: peekFan(picture, 1, screen) });
    expect(store.close()).toBe(false);
    open();
    expect(store.close()).toBe(true);
    expect(store.close()).toBe(false);
    expect(store.session()?.away).toBe('back');
    // Held again before the last one was gone: it stays.
    open();
    vi.advanceTimersByTime(FOLDER_PEEK.goneMs);
    expect(store.session()?.away).toBeNull();
    store.close('taken');
    expect(store.session()?.away).toBe('taken');
    vi.advanceTimersByTime(FOLDER_PEEK.goneMs);
    expect(store.session()).toBeNull();
  });
});
