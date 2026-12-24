// @vitest-environment jsdom
// HOUP-1111: what the Documents page changes (core useDocumentFiling), once
// for the phone and the web page.
import { act, renderHook } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { setAppToast, type AppToastOptions } from '../../app-toast';
import { getDialogs, resolveDialog } from '../../dialog-store';
import type { DocumentFolder } from '../../types';
import type { UnifiedDocument } from './documents';

const server = vi.hoisted(() => ({
  patchRow: vi.fn(),
  seedRow: vi.fn(),
  createDocumentFolder: vi.fn(async () => undefined as unknown),
  moveDocumentFolder: vi.fn(async () => {}),
  deleteDocumentFolder: vi.fn(async () => {}),
  updateDocumentFolderLook: vi.fn(async () => {}),
  looks: true,
  deleteDocument: vi.fn(async () => {}),
  deleteLegacyDocument: vi.fn(async () => {}),
  adoptLegacyDocument: vi.fn(async (_c: unknown, d: { key: string }) => ({ id: `row-of-${d.key}` })),
  setDocumentJustMe: vi.fn(async (): Promise<string | null> => null),
}));
vi.mock('../../data/create-group-store', () => ({ useStoreHelpers: () => ({ patchRow: server.patchRow, seedRow: server.seedRow }) }));
vi.mock('../../modules-store', async (real) => ({ ...(await real<object>()), useModules: () => ({ feature: () => true, server: () => server.looks }) }));
vi.mock('../../data/stores', () => ({ documents$: () => ({}) }));
vi.mock('../../auth/gateway', () => ({ authGateway: { getSession: async () => ({ data: { session: { user: { id: 'me' } } } }) } }));
vi.mock('../../reminders', async (real) => ({ ...(await real<object>()), deleteDocumentReminder: async () => {} }));
vi.mock('./document-folders', async (real) => ({
  ...(await real<object>()),
  createDocumentFolder: server.createDocumentFolder,
  moveDocumentFolder: server.moveDocumentFolder,
  deleteDocumentFolder: server.deleteDocumentFolder,
  updateDocumentFolderLook: server.updateDocumentFolderLook,
}));
vi.mock('./documents', async (real) => ({
  ...(await real<object>()),
  deleteDocument: server.deleteDocument,
  deleteLegacyDocument: server.deleteLegacyDocument,
  adoptLegacyDocument: server.adoptLegacyDocument,
  setDocumentJustMe: server.setDocumentJustMe,
}));

type FolderFlight = import('./use-document-filing').FolderFlight;
const { useDocumentFiling } = await import('./use-document-filing');

const toasts: { text: string; undo?: () => void }[] = [];
const say = (text: string, o?: AppToastOptions) => toasts.push({ text, undo: o?.action?.run });

const doc = (id: string, over: Partial<UnifiedDocument> = {}): UnifiedDocument =>
  ({ key: `store:${id}`, storeId: id, legacy: false, groupId: 'g', title: id, filename: `${id}.pdf`, folderId: null, source: 'capture', uploadedBy: 'me', private: false, ...over }) as UnifiedDocument;
const bill = { ...doc('bill'), key: 'bill', storeId: null, legacy: true, source: 'cost' } as UnifiedDocument;
const folder = (id: string, parent_id: string | null = null) => ({ id, name: `Folder ${id}`, parent_id }) as DocumentFolder;

const leaveFolder = vi.fn();
function open(start: { docs: UnifiedDocument[]; folders: DocumentFolder[]; folderId?: string | null; flight?: FolderFlight }) {
  const load = vi.fn(async () => {});
  const r = renderHook(() => {
    const [docs, setDocs] = useState(start.docs);
    const [folders, setFolders] = useState(start.folders);
    const folderId = start.folderId ?? null;
    const filing = useDocumentFiling({
      groupId: 'g',
      userId: 'me',
      getClient: () => ({}) as SupabaseClient,
      page: { docs, setDocs, folders, setFolders, load } as never,
      view: {
        browsing: true,
        inMyFiles: false,
        childFolders: folders.filter((f) => (f.parent_id ?? null) === folderId),
        sections: [{ key: 'files', label: 'Files', docs: docs.filter((d) => (d.folderId ?? null) === folderId) }] as never,
      },
      folderId,
      leaveFolder,
      justMe: true,
      feel: { commit: () => {}, warn: () => {} },
      receiveMs: 450,
      flight: start.flight,
    });
    return { filing, docs, folders };
  });
  const places = () => Object.fromEntries(r.result.current.docs.map((d) => [d.key, d.folderId ?? null]));
  return { r, load, places, filing: () => r.result.current.filing };
}
const settle = () => act(async () => { await vi.runAllTimersAsync(); });

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  toasts.length = 0;
  setAppToast({ message: say, success: say, error: say });
});
afterEach(() => {
  setAppToast(null);
  vi.useRealTimers();
});

describe('moves', () => {
  it('a file plays its exit, moves through the store, and Undo puts it back', async () => {
    const { r, places, filing } = open({ docs: [doc('a')], folders: [folder('tax')] });
    await act(() => filing().startMoveDocument(r.result.current.docs[0]));
    expect(filing().moveSheet).toMatchObject({ open: true, title: 'Move document to', itemName: 'a', currentFolderId: null });
    act(() => filing().moveSheet.onSelect('tax'));
    expect(filing().leavingKey).toBe('store:a');
    expect(server.patchRow).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(240));
    expect(server.patchRow).toHaveBeenLastCalledWith('a', { folder_id: 'tax' });
    expect(places()).toEqual({ 'store:a': 'tax' });
    expect(filing().receivingFolderId).toBe('tax');
    expect(toasts.at(-1)!.text).toBe('Moved to Folder tax');
    act(() => toasts.at(-1)!.undo!());
    expect(places()).toEqual({ 'store:a': null });
    expect(server.patchRow).toHaveBeenLastCalledWith('a', { folder_id: null });
  });

  it('a folder that the server refuses to move says so and reads again', async () => {
    server.moveDocumentFolder.mockRejectedValueOnce(new Error('no'));
    const { load, filing, r } = open({ docs: [], folders: [folder('a'), folder('b')] });
    act(() => filing().startMoveFolder(r.result.current.folders[0]));
    expect(filing().moveSheet.movingFolderId).toBe('a');
    act(() => filing().moveSheet.onSelect('b'));
    await settle();
    expect(toasts.map((t) => t.text)).toContain("Couldn't move that folder");
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('files every ticked document, an old bill file too, and one Undo puts each back where it was', async () => {
    const { places, filing, r } = open({ docs: [doc('a'), doc('b', { folderId: 'old' }), bill], folders: [folder('tax'), folder('old')] });
    for (const d of r.result.current.docs) act(() => (filing().select.on ? filing().select.toggle(d) : filing().select.start(d)));
    act(() => filing().select.openMove());
    // The ticked files sit in different places, so no row is current.
    expect(filing().bulkMoveSheet).toMatchObject({ title: 'Move 3 documents to', currentFolderId: undefined });
    act(() => filing().bulkMoveSheet.onSelect('tax'));
    await settle();
    expect(filing().select.on).toBe(false);
    expect(server.seedRow).toHaveBeenCalledWith({ id: 'row-of-bill' });
    expect(server.patchRow.mock.calls).toEqual([['a', { folder_id: 'tax' }], ['b', { folder_id: 'tax' }], ['row-of-bill', { folder_id: 'tax' }]]);
    expect(toasts.map((t) => t.text)).toEqual(['Moved 3 documents to Folder tax']);
    act(() => toasts[0].undo!());
    expect(places()).toMatchObject({ 'store:a': null, 'store:b': 'old' });
  });
});

describe('files that fly into a folder in view (HOUP-1130)', () => {
  function flight() {
    let land = () => {};
    const out = vi.fn((): Promise<void> | null => new Promise<void>((ok) => (land = ok)));
    const back = vi.fn();
    return { out, back, land: () => act(async () => { land(); await vi.runAllTimersAsync(); }) };
  }

  it('the data moves as the file sets off, and the message waits until it is in', async () => {
    const f = flight();
    const { r, places, filing } = open({ docs: [doc('a')], folders: [folder('tax')], flight: f });
    await act(() => filing().startMoveDocument(r.result.current.docs[0]));
    act(() => filing().moveSheet.onSelect('tax'));
    expect(f.out).toHaveBeenCalledWith(['store:a'], 'tax');
    expect(filing().leavingKey).toBeNull();
    expect(places()).toEqual({ 'store:a': 'tax' });
    expect(toasts).toEqual([]);
    await f.land();
    expect(toasts.map((t) => t.text)).toEqual(['Moved to Folder tax']);
    act(() => toasts[0].undo!());
    expect(f.back).toHaveBeenCalledWith(['store:a'], 'tax');
    expect(places()).toEqual({ 'store:a': null });
  });

  it('files let go over a folder by hand use the flight that already runs', async () => {
    const f = flight();
    const { places, filing } = open({ docs: [doc('a'), doc('b'), doc('c', { folderId: 'tax' })], folders: [folder('tax')], flight: f });
    act(() => filing().dropOnFolder(['store:a', 'store:b', 'store:c'], 'tax', Promise.resolve()));
    expect(places()).toEqual({ 'store:a': 'tax', 'store:b': 'tax', 'store:c': 'tax' });
    await settle();
    expect(f.out).not.toHaveBeenCalled();
    expect(toasts.map((t) => t.text)).toEqual(['Moved 2 documents to Folder tax']);
  });

  it('a page that cannot show it plays the exit as before', async () => {
    const f = { out: vi.fn(() => null), back: vi.fn() };
    const { r, filing } = open({ docs: [doc('a')], folders: [folder('tax')], flight: f });
    await act(() => filing().startMoveDocument(r.result.current.docs[0]));
    act(() => filing().moveSheet.onSelect('tax'));
    expect(filing().leavingKey).toBe('store:a');
    await settle();
    act(() => toasts[0].undo!());
    expect(f.back).not.toHaveBeenCalled();
  });
});

describe('folders', () => {
  it('a new folder shows at once and goes when the server refuses it', async () => {
    let refuse!: (e: Error) => void;
    server.createDocumentFolder.mockReturnValueOnce(new Promise((_ok, no) => (refuse = no)));
    const { filing, r } = open({ docs: [], folders: [] });
    let made: Promise<unknown>;
    await act(async () => {
      made = filing().createFolder('Tax');
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(r.result.current.folders.map((f) => f.name)).toEqual(['Tax']);
    await act(async () => {
      refuse(new Error('no'));
      await made;
    });
    expect(r.result.current.folders).toEqual([]);
    expect(toasts.at(-1)!.text).toBe("Couldn't create that folder");
  });

  it('the New folder button brings its folder into view, a folder made while filing does not (HOUP-1128)', async () => {
    const { filing, r } = open({ docs: [], folders: [] });
    await act(async () => void (await filing().createFolder('Tax')));
    expect(filing().newFolderId).toBe(r.result.current.folders[0].id);
    expect(filing().folderToShow.current).toBeNull();
    act(() => filing().newFolder());
    act(() => filing().folderSheet.onSave({ name: 'Car', icon: null, colour: null }));
    await settle();
    expect(filing().folderToShow.current).toBe(r.result.current.folders[1].id);
  });

  it('a new folder keeps the picture picked in the sheet, and sends none when none was picked (HOUP-1127)', async () => {
    const { filing, r } = open({ docs: [], folders: [] });
    act(() => filing().newFolder());
    expect(filing().folderSheet).toMatchObject({ open: true, folder: null, looks: true });
    act(() => filing().folderSheet.onSave({ name: 'Tax', icon: 'gift', colour: null }));
    await settle();
    expect(r.result.current.folders[0]).toMatchObject({ name: 'Tax', icon: 'gift' });
    expect(server.createDocumentFolder).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ look: { icon: 'gift', colour: null } }));
    act(() => filing().folderSheet.onSave({ name: 'Car', icon: null, colour: null }));
    await settle();
    expect(server.createDocumentFolder).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ name: 'Car', look: undefined }));
  });

  it('an edited folder shows at once, and only what changed is sent (HOUP-1127)', async () => {
    const { filing, r, load } = open({ docs: [], folders: [folder('car')] });
    act(() => filing().editFolder(r.result.current.folders[0]));
    act(() => filing().folderSheet.onSave({ colour: 'mint' }));
    expect(r.result.current.folders[0]).toMatchObject({ name: 'Folder car', color: 'mint' });
    expect(server.updateDocumentFolderLook).toHaveBeenCalledWith(expect.anything(), 'car', { colour: 'mint' });
    server.updateDocumentFolderLook.mockRejectedValueOnce(new Error('no'));
    act(() => filing().folderSheet.onSave({ name: 'Cars' }));
    await settle();
    expect(toasts.at(-1)!.text).toBe("Couldn't change that folder");
    expect(load).toHaveBeenCalled();
  });

  it('deleting a folder takes its subfolders, keeps the documents, and leaves the folder first', async () => {
    const { filing, r, places } = open({ docs: [doc('a', { folderId: 'sub' }), doc('b')], folders: [folder('top'), folder('sub', 'top')], folderId: 'sub' });
    act(() => filing().askDeleteFolder('top'));
    expect(filing().deleteFolderSheet).toMatchObject({ open: true, folderName: 'Folder top', documentCount: 1 });
    act(() => filing().deleteFolderSheet.onDelete(false));
    await settle();
    expect(leaveFolder).toHaveBeenCalledTimes(1);
    expect(r.result.current.folders).toEqual([]);
    expect(places()).toEqual({ 'store:a': null, 'store:b': null });
    // Through the store too, or the next whole-row write puts the file back into the folder that went.
    expect(server.patchRow.mock.calls).toEqual([['a', { folder_id: null }]]);
    expect(server.deleteDocument).not.toHaveBeenCalled();
  });

  it('deleting it with its documents deletes only the ones inside', async () => {
    const { filing, places } = open({ docs: [doc('a', { folderId: 'top' }), doc('b')], folders: [folder('top')] });
    act(() => filing().askDeleteFolder('top'));
    act(() => filing().deleteFolderSheet.onDelete(true));
    await settle();
    expect(places()).toEqual({ 'store:b': null });
    expect(server.deleteDocument).toHaveBeenCalledTimes(1);
  });
});

describe('deletes and Just me', () => {
  it('a ticked batch asks once, leaves the list at once, and says how many failed', async () => {
    server.deleteDocument.mockRejectedValueOnce(new Error('no'));
    const { filing, places, load, r } = open({ docs: [doc('a'), doc('b'), bill], folders: [] });
    act(() => filing().select.start(r.result.current.docs[0]));
    act(() => filing().select.toggle(r.result.current.docs[2]));
    await act(async () => {
      const asked = filing().select.removeAll();
      const [ask] = getDialogs();
      expect(ask.title).toBe('Delete 2 documents?');
      expect(ask.message).toContain('Files from bills and receipts');
      resolveDialog(ask.id, 1);
      await asked;
    });
    expect(places()).toEqual({ 'store:b': null });
    await settle();
    expect(server.deleteLegacyDocument).toHaveBeenCalledTimes(1);
    expect(toasts.at(-1)!.text).toBe("Couldn't delete one document");
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('Just me shows only to the person who added the file, and flips back when the server refuses', async () => {
    server.setDocumentJustMe.mockResolvedValueOnce('A cost line names this file.');
    const { filing, r } = open({ docs: [doc('a'), doc('b', { uploadedBy: 'other' })], folders: [] });
    expect(filing().justMeSwitch(r.result.current.docs[1])).toBeNull();
    act(() => filing().justMeSwitch(r.result.current.docs[0])!.onChange(true));
    expect(r.result.current.docs[0].private).toBe(true);
    await settle();
    expect(r.result.current.docs[0].private).toBe(false);
    expect(server.patchRow).not.toHaveBeenCalled();
    expect(getDialogs().at(-1)!.message).toBe('A cost line names this file.');
  });
});
