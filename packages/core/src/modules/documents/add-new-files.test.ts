import { beforeEach, describe, expect, it, vi } from 'vitest';

const uploadDocument = vi.fn(async (a: { input: { filename: string }; title: string; folderId: string | null }) => ({
  id: `d-${a.input.filename}`,
  filename: a.input.filename,
  mime_type: 'application/pdf',
  title: a.title,
  folder_id: a.folderId,
}));
vi.mock('./documents', async (orig) => ({ ...(await orig<object>()), uploadDocument }));
const readNewFile = vi.fn(async () => null);
vi.mock('./read-new-file', () => ({ readNewFile }));
vi.mock('./document-folders', async (orig) => ({ ...(await orig<object>()), listDocumentFolders: vi.fn(async () => [{ id: 'f-ins', name: 'Insurance' }]) }));

const store$ = { peek: () => ({}) };
vi.mock('../../data/stores', () => ({ documents$: () => store$ }));

const { addNewFiles } = await import('./add-new-files');
const { closeFiled, filedBatch$ } = await import('./filed-card');

const input = (filename: string) => ({ body: new Blob(), filename, mimeType: 'application/pdf', sizeBytes: 10 });

beforeEach(() => {
  closeFiled();
  vi.clearAllMocks();
});

describe('addNewFiles', () => {
  it('saves every file at once with guessed fields, opens the Filed card and starts the read', async () => {
    const out = await addNewFiles({ api: {} as never, supabase: {} as never, groupId: 'g1', files: [input('AAMI Home New Policy Details.pdf'), input('99917.jpg')] });
    expect(out.added.map((d) => d.id)).toEqual(['d-AAMI Home New Policy Details.pdf', 'd-99917.jpg']);
    expect(uploadDocument).toHaveBeenCalledTimes(2);
    expect(uploadDocument.mock.calls[0][0].title).toBe('AAMI Home New Policy Details');
    expect(filedBatch$.peek()?.files.map((f) => f.docId)).toEqual(['d-AAMI Home New Policy Details.pdf', 'd-99917.jpg']);
    expect(readNewFile).toHaveBeenCalledTimes(2);
  });

  it('a file that fails is reported back and the rest are still added', async () => {
    uploadDocument.mockRejectedValueOnce(new Error('Too big'));
    const out = await addNewFiles({ api: {} as never, supabase: {} as never, groupId: 'g1', files: [input('a.pdf'), input('b.pdf')] });
    expect(out.failed).toEqual([{ filename: 'a.pdf', error: 'Too big' }]);
    expect(out.added.map((d) => d.id)).toEqual(['d-b.pdf']);
  });

  it('counts each file as it is saved', async () => {
    const seen: boolean[] = [];
    uploadDocument.mockRejectedValueOnce(new Error('x'));
    await addNewFiles({ api: {} as never, supabase: {} as never, groupId: 'g1', files: [input('a.pdf'), input('b.pdf')], onEach: (ok) => seen.push(ok) });
    expect(seen).toEqual([false, true]);
  });

  it('keeps a file in the folder it was dropped into', async () => {
    await addNewFiles({ api: {} as never, supabase: {} as never, groupId: 'g1', folderId: 'f-ins', files: [input('scan.pdf')] });
    expect(uploadDocument.mock.calls[0][0].folderId).toBe('f-ins');
    expect(readNewFile).toHaveBeenCalledWith(expect.objectContaining({ droppedFolderId: 'f-ins' }));
  });
});
