// A stored file goes only after its row is deleted (removeStoredFile): the
// other way round, a refused delete leaves a row whose file is gone for good.
// A Just me receipt is the exception (deleteCostReceipt): the storage rules
// read from its row that the file is one person's.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { steps } = vi.hoisted(() => ({ steps: [] as string[] }));

import { deleteCostDocument } from '../modules/costs/cost-documents';
import { deleteApartmentPhoto } from '../modules/search/photos';

function server(rows: { id: string }[], { justMe = false, storageDown = false } = {}) {
  const q = { eq: () => q, select: async () => (steps.push('row'), { data: rows, error: null }) };
  const read = { eq: () => read, maybeSingle: async () => ({ data: { id: 'a', private: justMe }, error: null }) };
  const remove = async () => (steps.push('file'), { data: [], error: storageDown ? new Error('storage down') : null });
  return { from: () => ({ delete: () => q, select: () => read }), storage: { from: () => ({ remove }) } } as never;
}

beforeEach(() => void (steps.length = 0));

describe.each([
  ['deleteCostDocument', (s: never) => deleteCostDocument(s, { id: 'a', storage_path: 'g/c/a.pdf' })],
  ['deleteApartmentPhoto', (s: never) => deleteApartmentPhoto(s, { id: 'a', storage_path: 'g/h/a.jpg' } as never)],
])('%s', (_name, remove) => {
  it('removes the row, then the file', async () => {
    expect(await remove(server([{ id: 'a' }]))).toBe(true);
    expect(steps).toEqual(['row', 'file']);
  });
  it('keeps the file of a row the server did not delete', async () => {
    expect(await remove(server([]))).toBe(false);
    expect(steps).toEqual(['row']);
  });
});

describe('a Just me receipt', () => {
  const receipt = { id: 'a', storage_path: 'g/c/a.pdf' };
  it('keeps its row until the file is gone, so the household never gets to open it', async () => {
    expect(await deleteCostDocument(server([{ id: 'a' }], { justMe: true }), receipt)).toBe(true);
    expect(steps).toEqual(['file', 'row']);
  });
  it('keeps its row when the file could not be deleted', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await deleteCostDocument(server([{ id: 'a' }], { justMe: true, storageDown: true }), receipt)).toBe(false);
    expect(steps).toEqual(['file']);
    warn.mockRestore();
  });
});
