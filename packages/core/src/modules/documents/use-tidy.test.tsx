// @vitest-environment jsdom
// HOUP-1133 and HOUP-1134: a Tidy run over many files with its list and Undo,
// and the sheet that tidies one file.
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { setAppToast } from '../../app-toast';
import type { ApiClient } from '../../api-client';
import type { Document, DocumentFolder } from '../../types';
import type { TidySuggestion } from './tidy';
import type { DocumentFiling } from './use-document-filing';

const world = vi.hoisted(() => ({ rows: {} as Record<string, unknown>, server: true, reminder: vi.fn(async (..._args: unknown[]) => {}) }));
vi.mock('../../data/stores', () => ({ documents$: () => new Proxy({}, { get: (_t, id: string) => ({ peek: () => world.rows[id] }) }) }));
vi.mock('../../modules-store', async (real) => ({ ...(await real<object>()), useModules: () => ({ server: () => world.server }) }));
vi.mock('../../reminders', async (real) => ({ ...(await real<object>()), syncDocumentReminder: world.reminder }));
vi.mock('./documents', async (real) => ({ ...(await real<object>()), signedDocumentUrl: async (_c: unknown, path: string) => `https://files/${path}` }));
const { binDocuments } = await import('./document-bin');
const { resetTidy, tidiedWords, useTidy, useTidyFile } = await import('./use-tidy');

const row = (id: string, over: Partial<Document> = {}): Document =>
  ({ id, group_id: 'g', title: null, filename: `${id}.pdf`, storage_path: id, source: 'capture', mime_type: 'application/pdf', doc_type: 'other', folder_id: null, tags: [], expiry_date: null, created_at: id, deleted: false, ...over }) as Document;
const car = { id: 'f-car', name: 'Car', parent_id: null } as DocumentFolder;
const says = (over: Partial<TidySuggestion> = {}): TidySuggestion => ({ title: 'Mazda rego', docType: 'other', folderId: 'f-car', newFolder: null, expiryDate: null, tags: [], by: 'model', ...over });

const toasts: string[] = [];
const calls: string[] = [];
let folders: DocumentFolder[];
let answers: Record<string, TidySuggestion | Error>;
const json = vi.fn(async (_url: string, init: { body: string }) => {
  const { id } = JSON.parse(init.body) as { id: string };
  const a = answers[id];
  if (a instanceof Error) throw a;
  return a;
});
const api = { json } as unknown as ApiClient;
/** What happens while a file waits for the one in the air. */
let arrives = async () => {};
const tidy = {
  put: vi.fn(async (id: string, patch: Partial<Document>, how: { still?: () => boolean } = {}) => {
    if (how.still) await arrives();
    if (how.still && !how.still()) return false;
    calls.push(`${id}: ${Object.keys(patch).join(' ')}`);
    // In place, as the store's assign() does.
    Object.assign(world.rows[id] as Document, patch);
    return true;
  }),
  makeFolder: vi.fn(async (name: string) => {
    calls.push(`make ${name}`);
    const made = { id: `new-${name}`, name, parent_id: null } as DocumentFolder;
    folders = [...folders, made];
    return made;
  }),
  dropEmptyFolder: vi.fn(),
};
const filing = { tidy } as unknown as DocumentFiling;
const settle = () => act(async () => { await vi.runAllTimersAsync(); });

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  resetTidy();
  toasts.length = calls.length = 0;
  world.rows = {};
  world.server = true;
  folders = [car];
  answers = {};
  arrives = async () => {};
  const say = (text: string) => toasts.push(text);
  setAppToast({ message: say, success: say, error: say });
});
afterEach(() => {
  setAppToast(null);
  vi.useRealTimers();
});

describe('many files', () => {
  const getClient = () => ({}) as SupabaseClient;
  function open(rows: Document[], folderId: string | null = null) {
    for (const r of rows) world.rows[r.id] = r;
    return renderHook(({ groupId }) => useTidy({ api, getClient, groupId, rows: Object.values(world.rows) as Document[], folders, folderId, filing }), { initialProps: { groupId: 'g' } });
  }

  it('names a file first and then files it, and lists what it did', async () => {
    answers = { a: says({ tags: ['rego'] }) };
    const { result } = open([row('a')]);
    expect(result.current.chip).toMatchObject({ label: 'Tidy', running: false });
    await act(async () => { result.current.chip!.press(); await vi.advanceTimersByTimeAsync(0); });
    expect(result.current.renamingId).toBe('a');
    expect(calls).toEqual([]);
    await act(() => vi.advanceTimersByTimeAsync(100));
    expect(result.current.chip).toMatchObject({ label: 'Tidying 1 of 1', running: true });
    expect(calls).toEqual(['a: title tags']);
    await settle();
    expect(calls).toEqual(['a: title tags', 'a: folder_id']);
    expect(result.current.renamingId).toBeNull();
    expect(result.current.list).toMatchObject({ open: true, title: '1 file tidied' });
    expect(tidiedWords(result.current.list.files[0])).toBe('was a.pdf, now in Car');
  });

  it('two files for one new folder make it once, and Undo of each offers the folder back', async () => {
    answers = { a: says({ folderId: null, newFolder: 'boat' }), b: says({ title: 'Boat papers', folderId: null, newFolder: 'Boat' }) };
    const { result } = open([row('a'), row('b')]);
    act(() => result.current.chip!.press());
    await settle();
    expect(tidy.makeFolder).toHaveBeenCalledTimes(1);
    expect(result.current.list.files).toHaveLength(2);
    act(() => result.current.list.undo('a'));
    expect(world.rows.a).toMatchObject({ title: null, folder_id: null });
    expect(tidy.put).toHaveBeenLastCalledWith('a', { title: null, folder_id: null }, { quiet: true });
    expect(tidy.dropEmptyFolder).toHaveBeenCalledWith('new-Boat', 'a');
    expect(result.current.list.files.find((f) => f.docId === 'a')!.undone).toBe(true);
  });

  it('never offers up a folder the household had, even when the run made another', async () => {
    answers = { a: says({ folderId: null, newFolder: 'Boat' }), b: says({ title: 'Oil', folderId: null, newFolder: 'car' }) };
    const { result } = open([row('a'), row('b')]);
    act(() => result.current.chip!.press());
    await settle();
    act(() => result.current.list.undo('b'));
    expect(tidy.dropEmptyFolder).not.toHaveBeenCalled();
  });

  it('Undo leaves what someone changed since', async () => {
    answers = { a: says() };
    const { result } = open([row('a')]);
    act(() => result.current.chip!.press());
    await settle();
    world.rows.a = { ...(world.rows.a as Document), title: 'My own name' };
    act(() => result.current.list.undo('a'));
    expect(world.rows.a).toMatchObject({ title: 'My own name', folder_id: null });
  });

  it('a tap stops it: the file on its way finishes, the rest stay as they are', async () => {
    answers = { a: says(), b: says({ title: 'B' }), c: says({ title: 'C' }) };
    const { result } = open([row('a'), row('b'), row('c')]);
    await act(async () => { result.current.chip!.press(); await vi.advanceTimersByTimeAsync(0); });
    act(() => result.current.chip!.press());
    await settle();
    expect(result.current.list.files).toHaveLength(1);
    expect(result.current.list.open).toBe(true);
  });

  it('a tap stops it at once, also while the server still reads', async () => {
    json.mockImplementationOnce(() => new Promise(() => {}));
    const { result } = open([row('a')]);
    await act(async () => { result.current.chip!.press(); await vi.advanceTimersByTimeAsync(1000); });
    await act(async () => { result.current.chip!.press(); await vi.advanceTimersByTimeAsync(0); });
    expect(result.current.chip).toMatchObject({ label: 'Tidy', running: false });
    expect(toasts).toEqual([]);
  });

  it('a folder chosen by hand while a file waits stands, and the list does not claim it', async () => {
    answers = { a: says() };
    const { result } = open([row('a')]);
    act(() => result.current.chip!.press());
    await act(() => vi.advanceTimersByTimeAsync(200));
    arrives = async () => void ((world.rows.a as Document).folder_id = 'f-mine');
    await settle();
    expect(world.rows.a).toMatchObject({ title: 'Mazda rego', folder_id: 'f-mine' });
    expect(result.current.list.files[0]).toMatchObject({ folder: null, wrote: { title: 'Mazda rego' } });
    act(() => result.current.list.undo('a'));
    expect(world.rows.a).toMatchObject({ title: null, folder_id: 'f-mine' });
  });

  it('stops when another household opens, and writes nothing there', async () => {
    answers = { a: says({ folderId: null, newFolder: 'Boat' }) };
    json.mockImplementationOnce(() => new Promise((ok) => setTimeout(() => ok(answers.a as TidySuggestion), 5000)));
    const { result, rerender } = open([row('a')]);
    act(() => result.current.chip!.press());
    await act(() => vi.advanceTimersByTimeAsync(1000));
    rerender({ groupId: 'other' });
    await settle();
    expect(calls).toEqual([]);
  });

  it('stopped while it makes a folder, it still puts its file in, so no empty folder stays', async () => {
    answers = { b: says({ folderId: null, newFolder: 'Boat' }), a: says() };
    const { result } = open([row('a'), row('b')]);
    act(() => result.current.chip!.press());
    await act(() => vi.advanceTimersByTimeAsync(100));
    expect(calls).toEqual(['make Boat']);
    act(() => result.current.chip!.press());
    await settle();
    expect(calls).toEqual(['make Boat', 'b: title', 'b: folder_id']);
    expect(result.current.list).toMatchObject({ open: true, title: '1 file tidied' });
  });

  it('takes a new folder away again when its file was filed by hand meanwhile', async () => {
    answers = { a: says({ folderId: null, newFolder: 'Boat' }) };
    const { result } = open([row('a')]);
    act(() => result.current.chip!.press());
    await act(() => vi.advanceTimersByTimeAsync(100));
    (world.rows.a as Document).folder_id = 'f-car';
    await settle();
    expect(calls).toEqual(['make Boat', 'a: title']);
    expect(tidy.dropEmptyFolder).toHaveBeenCalledWith('new-Boat', 'a');
  });

  it('a file dropped on Bin while it waits stays where it was', async () => {
    answers = { a: says() };
    const { result } = open([row('a')]);
    act(() => result.current.chip!.press());
    await act(() => vi.advanceTimersByTimeAsync(200));
    let bin: ReturnType<typeof binDocuments> | undefined;
    arrives = async () => void (bin = binDocuments(['store:a'], async () => {}));
    await settle();
    expect(world.rows.a).toMatchObject({ folder_id: null });
    act(() => void bin!.takeBack());
  });

  it('leaves a file in the bin alone', async () => {
    answers = { a: says(), b: says() };
    const { result } = open([row('a'), row('b')]);
    let bins: ReturnType<typeof binDocuments>[] = [];
    act(() => void bins.push(binDocuments(['store:a'], async () => {})));
    expect(result.current.chip!.hint).toBe('Tidy one file');
    act(() => result.current.chip!.press());
    act(() => void bins.push(binDocuments(['store:b'], async () => {})));
    await settle();
    expect(calls).toEqual([]);
    act(() => bins.forEach((bin) => bin.takeBack()));
  });

  it('the reminder a file has follows its new name, and its old one again on Undo; none is made', async () => {
    // b had no date: a to-do someone made for it is not the run's to date, or to take away on Undo.
    answers = { a: says(), b: says({ title: 'Boat papers', expiryDate: '2028-01-01' }) };
    const { result } = open([row('a', { expiry_date: '2027-03-01' }), row('b')]);
    act(() => result.current.chip!.press());
    await settle();
    const of = (name: string, was: string) => ({ id: 'a', groupId: 'g', name, expiryDate: '2027-03-01', was: { name: was, expiryDate: '2027-03-01' }, follow: true });
    expect(world.reminder.mock.calls.map((c) => c[1])).toEqual([of('Mazda rego', 'a.pdf')]);
    act(() => result.current.list.undo('a'));
    act(() => result.current.list.undo('b'));
    expect(world.reminder).toHaveBeenCalledTimes(2);
    expect(world.reminder).toHaveBeenLastCalledWith(expect.anything(), of('a.pdf', 'Mazda rego'));
  });

  it('says so when it could read nothing, and opens no list', async () => {
    answers = { a: new Error('down') };
    const { result } = open([row('a')]);
    act(() => result.current.chip!.press());
    await settle();
    expect(result.current.list.open).toBe(false);
    expect(toasts).toEqual(["Couldn't read your files. Try again."]);
    expect(result.current.chip).toMatchObject({ label: 'Tidy' });
  });

  it('has no chip when all is tidy, or on a server without it', () => {
    expect(open([row('a', { title: 'Rego', folder_id: 'f-car' })]).result.current.chip).toBeNull();
    world.server = false;
    expect(open([row('b')]).result.current.chip).toBeNull();
  });
});

describe('one file', () => {
  const onClose = vi.fn();
  const open = (doc: Document) => {
    world.rows[doc.id] = { ...doc };
    return renderHook(() => useTidyFile({ api, getClient: () => ({}) as SupabaseClient, doc, folders, filing, onClose }));
  };
  const doc = row('a', { title: 'Paper', doc_type: 'warranty', folder_id: null, tags: ['old'] });

  it('shows every line with what it was, and writes nothing until Save', async () => {
    answers = { a: says({ tags: ['rego'], expiryDate: '2027-03-01' }) };
    const { result } = open(doc);
    expect(result.current.reading).toBe(true);
    await settle();
    expect(result.current.draft).toMatchObject({ title: 'Mazda rego', docType: 'warranty', tags: ['old', 'rego'], expiryDate: '2027-03-01' });
    expect(result.current.lines.map((l) => [l.label, l.value, l.was])).toEqual([
      ['Name', 'Mazda rego', 'Paper'],
      ['Type', 'Warranty', null],
      ['Folder', 'Car', 'Not in a folder'],
      ['Tags', 'old, rego', 'old'],
      ['Expires', expect.stringContaining('2027'), null],
    ]);
    expect(calls).toEqual([]);
    act(() => result.current.save());
    expect(onClose).toHaveBeenCalled();
    await settle();
    expect(calls).toEqual(['a: title tags expiry_date', 'a: folder_id']);
    expect(world.reminder).toHaveBeenCalledWith(expect.anything(), { id: 'a', groupId: 'g', name: 'Mazda rego', expiryDate: '2027-03-01', was: { name: 'Paper', expiryDate: null }, follow: false });
  });

  it('a line set by hand holds when the file is read again', async () => {
    answers = { a: says() };
    const { result } = open(doc);
    await settle();
    act(() => result.current.set('title', 'My name'));
    answers = { a: says({ title: 'Another', tags: ['car'] }) };
    act(() => result.current.tell('put it with the car things'));
    await settle();
    expect(JSON.parse(json.mock.lastCall![1].body)).toMatchObject({ tell: 'put it with the car things' });
    expect(result.current.draft).toMatchObject({ title: 'My name', tags: ['old', 'car'] });
  });

  it('switches a line back to what the file holds, and to the change again', async () => {
    answers = { a: says() };
    const { result } = open(doc);
    await settle();
    const name = () => result.current.lines[0];
    expect([name().switch, result.current.lines[1].switch]).toEqual(['back', null]);
    act(() => result.current.switchLine('title'));
    expect(name()).toMatchObject({ value: 'Paper', was: null, switch: 'again' });
    // It stays back when the file is read again.
    answers = { a: says({ title: 'Another' }) };
    act(() => result.current.tell('put it with the car things'));
    await settle();
    expect(name()).toMatchObject({ value: 'Paper', switch: 'again' });
    act(() => result.current.switchLine('title'));
    expect(name()).toMatchObject({ value: 'Mazda rego', was: 'Paper', switch: 'back' });
    // The change was the Assistant's, so its next answer may name the file again.
    act(() => result.current.tell('put it with the car things'));
    await settle();
    expect(name()).toMatchObject({ value: 'Another', switch: 'back' });
  });

  it('shows a photo from its own link, and any other file as a paper with what is known of it', async () => {
    answers = { a: says() };
    const { result, unmount } = open(row('a', { title: 'Paper', filename: 'rego.JPG' }));
    await settle();
    expect(result.current.picture).toEqual({ url: 'https://files/a' });
    unmount();
    const paper = open(row('b', { doc_type: 'vehicle', filename: 'scan.pdf', metadata: { rego: 'ABC 123' } }));
    answers = { b: says() };
    await settle();
    expect(paper.result.current.picture).toBeNull();
    expect(paper.result.current.paper).toEqual({ heading: 'Vehicle', rows: [{ label: 'Rego / plate', value: 'ABC 123' }] });
  });

  it('"call it ..." names it at once, with no server', async () => {
    answers = { a: says() };
    const { result } = open(doc);
    await settle();
    json.mockClear();
    act(() => result.current.tell('call it mazda papers'));
    expect(result.current.draft!.title).toBe('Mazda papers');
    expect(json).not.toHaveBeenCalled();
  });

  it('makes a new folder only on Save', async () => {
    answers = { a: says({ folderId: null, newFolder: 'Boat' }) };
    const { result } = open(doc);
    await settle();
    expect(result.current).toMatchObject({ canSave: true });
    expect(result.current.lines[2]).toEqual({ field: 'folder', label: 'Folder', value: 'New: Boat', was: 'Not in a folder', switch: 'back' });
    expect(tidy.makeFolder).not.toHaveBeenCalled();
    // A second tap lands on the sheet as it slides away.
    act(() => result.current.save());
    act(() => result.current.save());
    await settle();
    expect(world.rows.a).toMatchObject({ folder_id: 'new-Boat' });
    expect(tidy.makeFolder).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('can still be changed by hand when the server is down', async () => {
    answers = { a: new Error('down') };
    const { result } = open(doc);
    await settle();
    expect(result.current).toMatchObject({ failed: true, canSave: false });
    act(() => result.current.set('title', 'Rego'));
    expect(result.current.canSave).toBe(true);
  });
});
