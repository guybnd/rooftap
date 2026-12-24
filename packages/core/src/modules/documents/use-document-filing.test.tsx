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
  /** The store: what a file's row says now. */
  rows: {} as Record<string, { folder_id: string | null }>,
  patchRow: vi.fn((id: string, patch: object) => void Object.assign((server.rows[id] ??= { folder_id: null }), patch)),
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
vi.mock('../../data/stores', () => ({ documents$: () => new Proxy({}, { get: (_t, id: string) => ({ peek: () => server.rows[id] }) }) }));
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
const { useBinnedDocuments } = await import('./document-bin');

const toasts: { text: string; undo?: () => void; close?: () => void }[] = [];
const say = (text: string, o?: AppToastOptions) => toasts.push({ text, undo: o?.action?.run, close: o?.onClosed });

const doc = (id: string, over: Partial<UnifiedDocument> = {}): UnifiedDocument =>
  ({ key: `store:${id}`, storeId: id, legacy: false, groupId: 'g', title: id, filename: `${id}.pdf`, folderId: null, source: 'capture', uploadedBy: 'me', private: false, ...over }) as UnifiedDocument;
const bill = { ...doc('bill'), key: 'bill', storeId: null, legacy: true, source: 'cost' } as UnifiedDocument;
const folder = (id: string, parent_id: string | null = null) => ({ id, name: `Folder ${id}`, parent_id }) as DocumentFolder;

const leaveFolder = vi.fn();
function open(start: { docs: UnifiedDocument[]; folders: DocumentFolder[]; folderId?: string | null; flight?: FolderFlight }) {
  const load = vi.fn(async () => {});
  server.rows = Object.fromEntries(start.docs.flatMap((d) => (d.storeId ? [[d.storeId, { folder_id: d.folderId ?? null }]] : [])));
  const r = renderHook(() => {
    const [allDocs, setDocs] = useState(start.docs);
    const binned = useBinnedDocuments();
    const docs = allDocs.filter((d) => !binned.has(d.key));
    const [folders, setFolders] = useState(start.folders);
    const folderId = start.folderId ?? null;
    const filing = useDocumentFiling({
      groupId: 'g',
      userId: 'me',
      getClient: () => ({}) as SupabaseClient,
      page: { docs, allDocs, setDocs, folders, setFolders, load } as never,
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
    return { filing, docs, allDocs, folders };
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
    let rests = () => {};
    const rest = vi.fn((): Promise<void> => Promise.resolve());
    /** From now a file is in the air, until the call. */
    const busy = () => {
      rest.mockImplementationOnce(() => new Promise<void>((ok) => (rests = ok)));
      return () => act(async () => rests());
    };
    return { out, rest, busy, back, land: () => act(async () => { land(); await vi.runAllTimersAsync(); }) };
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

  it('a tidied file waits for the one in the air, so every file gets its own flight', async () => {
    const f = flight();
    const { places, filing } = open({ docs: [doc('a')], folders: [folder('tax')], flight: f });
    const landed = f.busy();
    await act(async () => void filing().tidy.put('a', { folder_id: 'tax' }));
    expect(f.out).not.toHaveBeenCalled();
    expect(places()).toEqual({ 'store:a': null });
    await landed();
    expect(f.out).toHaveBeenCalledWith(['store:a'], 'tax');
    expect(places()).toEqual({ 'store:a': 'tax' });
  });

  it('a file filed by hand while a tidy waits stays where the hand put it', async () => {
    const f = flight();
    const { places, filing } = open({ docs: [doc('a')], folders: [folder('tax'), folder('car')], flight: f });
    const landed = f.busy();
    let wrote: boolean | undefined;
    await act(async () => void filing().tidy.put('a', { folder_id: 'tax' }, { still: () => server.rows.a.folder_id === null }).then((w) => (wrote = w)));
    act(() => filing().dropOnFolder('store:a', 'car', Promise.resolve()));
    await landed();
    expect(wrote).toBe(false);
    expect(places()).toEqual({ 'store:a': 'car' });
    expect(server.rows.a.folder_id).toBe('car');
  });

  it('the Undo of an older move leaves a file that moved again, and takes back the rest', async () => {
    const f = flight();
    const { places, filing } = open({ docs: [doc('a'), doc('b')], folders: [folder('tax'), folder('car')], flight: f });
    act(() => filing().dropOnFolder(['store:a', 'store:b'], 'tax', Promise.resolve()));
    await settle();
    act(() => filing().dropOnFolder('store:a', 'car', Promise.resolve()));
    await settle();
    act(() => toasts[0].undo!());
    expect(places()).toEqual({ 'store:a': 'car', 'store:b': null });
    expect(f.back).toHaveBeenCalledWith(['store:b'], 'tax');
    act(() => toasts[0].undo!());
    expect(toasts.at(-1)!.text).toBe('Moved again since then');
    expect(places()).toEqual({ 'store:a': 'car', 'store:b': null });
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

  it('a folder let go over a folder goes in it once, and never into its own', async () => {
    const f = flight();
    const { r, filing } = open({ docs: [], folders: [folder('home'), folder('kitchen', 'home'), folder('tax')], flight: f });
    act(() => {
      filing().dropFolder('home', 'kitchen', Promise.resolve());
      filing().dropFolder('home', 'home', Promise.resolve());
      filing().dropFolder('kitchen', 'home', Promise.resolve());
    });
    await settle();
    expect(server.moveDocumentFolder).not.toHaveBeenCalled();
    act(() => filing().dropFolder('tax', 'home', Promise.resolve()));
    await settle();
    expect(server.moveDocumentFolder).toHaveBeenCalledOnce();
    expect(r.result.current.folders.find((x) => x.id === 'tax')?.parent_id).toBe('home');
    expect(f.out).not.toHaveBeenCalled();
    expect(toasts.map((t) => t.text)).toEqual(['Moved to Folder home']);
  });

  it('a carried folder leaves the page once it is in, so the card it flies to stays where it is', async () => {
    const { r, filing } = open({ docs: [], folders: [folder('home'), folder('tax')], flight: flight() });
    const parent = () => r.result.current.folders.find((x) => x.id === 'tax')?.parent_id ?? null;
    let land = () => {};
    act(() => filing().dropFolder('tax', 'home', new Promise<void>((done) => (land = done))));
    await settle();
    expect(parent()).toBeNull();
    land();
    await settle();
    expect(parent()).toBe('home');
  });

  it('ticks set in one go start the selecting, and none ends it', () => {
    const { filing } = open({ docs: [doc('a'), doc('b')], folders: [] });
    act(() => filing().select.set(['store:a', 'store:b']));
    expect([filing().select.on, [...filing().select.keys]]).toEqual([true, ['store:a', 'store:b']]);
    act(() => filing().select.set([]));
    expect(filing().select.on).toBe(false);
  });

  it('a page that cannot show it plays the exit as before', async () => {
    const f = { out: vi.fn(() => null), rest: async () => {}, back: vi.fn() };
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
    act(() => filing().folderSheet.onSave({ colour: 'mint', showsExpiry: false }));
    expect(r.result.current.folders[0]).toMatchObject({ name: 'Folder car', color: 'mint', shows_expiry: false });
    expect(server.updateDocumentFolderLook).toHaveBeenCalledWith(expect.anything(), 'car', { colour: 'mint', showsExpiry: false });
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
    act(() => void filing().justMeSwitch(r.result.current.docs[0])!.onChange(true));
    expect(r.result.current.docs[0].private).toBe(true);
    await settle();
    expect(r.result.current.docs[0].private).toBe(false);
    expect(server.patchRow).not.toHaveBeenCalled();
    expect(getDialogs().at(-1)!.message).toBe('A cost line names this file.');
  });
});

describe('pinning a file', () => {
  afterEach(() => void (server.looks = true));
  it('marks its row with the time, and clears it again', () => {
    const { filing } = open({ docs: [doc('a')], folders: [] });
    const a = filing().pinOf(doc('a'))!;
    expect(a.pinned).toBe(false);
    act(() => a.toggle());
    expect(server.patchRow).toHaveBeenLastCalledWith('a', { pinned_at: expect.stringMatching(/^\d{4}-/) });
    const b = filing().pinOf(doc('b', { pinnedAt: '2026-12-01T00:00:00Z' }))!;
    expect(b.pinned).toBe(true);
    act(() => b.toggle());
    expect(server.patchRow).toHaveBeenLastCalledWith('b', { pinned_at: null });
  });
  it('is not offered for a file with no row of its own, or on an older server', () => {
    expect(open({ docs: [bill], folders: [] }).filing().pinOf(bill)).toBeNull();
    server.looks = false;
    expect(open({ docs: [doc('a')], folders: [] }).filing().pinOf(doc('a'))).toBeNull();
  });
});

describe('files let go over Bin (HOUP-1136)', () => {
  const inBin = () => renderHook(useBinnedDocuments).result.current;

  it('go at once with an Undo that keeps them', async () => {
    const { r, filing } = open({ docs: [doc('a')], folders: [] });
    act(() => filing().binWithUndo(r.result.current.docs, Promise.resolve()));
    expect(inBin().has('store:a')).toBe(true);
    await act(async () => { await vi.advanceTimersByTimeAsync(6000); });
    expect(toasts.map((t) => t.text)).toEqual(['Deleted']);
    act(() => toasts[0].undo!());
    expect(inBin().size).toBe(0);
    act(() => toasts[0].close!());
    await settle();
    expect(server.deleteDocument).not.toHaveBeenCalled();
  });

  it('are kept as long as the message with the Undo stays, however long a mouse holds it', async () => {
    const { r, filing } = open({ docs: [doc('a')], folders: [] });
    act(() => filing().binWithUndo(r.result.current.docs, Promise.resolve()));
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(server.deleteDocument).not.toHaveBeenCalled();
    act(() => toasts[0].undo!());
    expect(r.result.current.docs).toHaveLength(1);
  });

  it('come back at the top level when their folder was deleted meanwhile', async () => {
    const { r, places, filing } = open({ docs: [doc('a', { folderId: 'tax' })], folders: [folder('tax')] });
    act(() => filing().binWithUndo(r.result.current.docs, Promise.resolve()));
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    act(() => filing().askDeleteFolder('tax'));
    act(() => filing().deleteFolderSheet.onDelete(false));
    act(() => toasts.find((t) => t.text === 'Deleted')!.undo!());
    expect(server.rows.a.folder_id).toBeNull();
    expect(places()).toEqual({ 'store:a': null });
  });

  it('are not written again while the server deletes them, or the row could come back', async () => {
    let done = () => {};
    server.deleteDocument.mockImplementationOnce(() => new Promise<void>((ok) => (done = ok)));
    const { r, filing } = open({ docs: [doc('a', { folderId: 'tax' })], folders: [folder('tax')] });
    act(() => filing().binWithUndo(r.result.current.docs, Promise.resolve()));
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    act(() => toasts[0].close!());
    act(() => filing().askDeleteFolder('tax'));
    act(() => filing().deleteFolderSheet.onDelete(false));
    expect(server.patchRow).not.toHaveBeenCalled();
    await act(async () => done());
  });

  it('are deleted when the Undo has gone, and a late one says so', async () => {
    const { r, filing } = open({ docs: [doc('a'), bill], folders: [] });
    act(() => filing().binWithUndo(r.result.current.docs, Promise.resolve()));
    await settle();
    act(() => toasts[0].close!());
    await settle();
    expect(server.deleteDocument).toHaveBeenCalledTimes(1);
    expect(server.deleteLegacyDocument).toHaveBeenCalledTimes(1);
    expect(toasts[0].text).toBe('2 documents deleted');
    act(() => toasts[0].undo!());
    expect(toasts.at(-1)!.text).toBe('Too late, that is already deleted');
    expect(inBin().size).toBe(0);
  });
});
