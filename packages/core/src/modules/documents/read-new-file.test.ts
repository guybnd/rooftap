import { beforeEach, describe, expect, it, vi } from 'vitest';
import { observable } from '@legendapp/state';
import { ApiError, type ApiClient } from '../../api-client';
import type { Document } from '../../types';
import type { FileReadResult } from './file-reading';

const store$ = observable<Record<string, Document>>({});
vi.mock('../../data/stores', () => ({ documents$: () => store$ }));
vi.mock('../../report', () => ({ reportError: vi.fn() }));

const { readNewFile } = await import('./read-new-file');

const doc = {
  id: 'd1',
  title: '99917',
  doc_type: 'other',
  folder_id: null,
  expiry_date: null,
  tags: [],
  metadata: {},
  deleted: false,
} as unknown as Document;
const uploaded = { title: '99917', docType: 'other' as const, folderId: null, expiryDate: null, tags: [] };
const read: FileReadResult = {
  fields: { title: 'AAMI home insurance policy', docType: 'insurance', folderId: 'f-ins', expiryDate: '2027-10-27', tags: ['aami'], reasons: {} },
  summary: 'Home insurance policy.',
  suggestions: [],
  by: 'model',
};
const api = (answer: () => Promise<unknown>): ApiClient => ({ fetch: vi.fn(), json: vi.fn(answer) as ApiClient['json'] });
const supabase = (serverRow: Record<string, unknown> | null = { ...doc }) => {
  const eqDeleted = vi.fn(async () => ({ error: null }));
  const update = vi.fn(() => ({ eq: vi.fn(() => ({ eq: eqDeleted })) }));
  const select = vi.fn(() => ({ eq: vi.fn(() => ({ maybeSingle: async () => ({ data: serverRow, error: null }) })) }));
  return { client: { from: vi.fn(() => ({ update, select })) } as never, update, eqDeleted };
};

beforeEach(() => store$.set({}));

describe('readNewFile', () => {
  it('files the row in the store by the answer', async () => {
    store$.set({ d1: { ...doc } });
    const s = supabase();
    await readNewFile({ api: api(async () => read), supabase: s.client, groupId: 'g1', doc, uploaded });
    expect(store$.d1.peek()).toMatchObject({ title: 'AAMI home insurance policy', doc_type: 'insurance', folder_id: 'f-ins', expiry_date: '2027-10-27' });
    expect(s.update).not.toHaveBeenCalled();
  });

  it('keeps a title the person typed while the file was read', async () => {
    store$.set({ d1: { ...doc, title: 'Our policy' } });
    await readNewFile({ api: api(async () => read), supabase: supabase().client, groupId: 'g1', doc, uploaded });
    expect(store$.d1.peek()).toMatchObject({ title: 'Our policy', doc_type: 'insurance' });
  });

  it('writes on the server when the store has not pulled the row yet', async () => {
    const s = supabase();
    await readNewFile({ api: api(async () => read), supabase: s.client, groupId: 'g1', doc, uploaded });
    expect(s.update).toHaveBeenCalledWith(expect.objectContaining({ title: 'AAMI home insurance policy', folder_id: 'f-ins' }));
  });

  it('never writes a row deleted on the server before the store pulled it', async () => {
    const s = supabase({ ...doc, deleted: true });
    await readNewFile({ api: api(async () => read), supabase: s.client, groupId: 'g1', doc, uploaded });
    expect(s.update).not.toHaveBeenCalled();
  });

  it('keeps an edit made on another device before the store pulled the row', async () => {
    const s = supabase({ ...doc, title: 'Renamed on the phone' });
    await readNewFile({ api: api(async () => read), supabase: s.client, groupId: 'g1', doc, uploaded });
    expect(s.update).toHaveBeenCalledWith(expect.not.objectContaining({ title: expect.anything() }));
    expect(s.eqDeleted).toHaveBeenCalledWith('deleted', false);
  });

  it('leaves a file alone when Undo came first', async () => {
    store$.set({ d1: { ...doc } });
    await readNewFile({ api: api(async () => read), supabase: supabase().client, groupId: 'g1', doc, uploaded, stillWanted: () => false });
    expect(store$.d1.peek()).toMatchObject({ title: '99917' });
  });

  it('a server without the route leaves the upload as it was', async () => {
    store$.set({ d1: { ...doc } });
    const out = await readNewFile({ api: api(async () => { throw new ApiError('Not found', 404); }), supabase: supabase().client, groupId: 'g1', doc, uploaded });
    expect(out).toBeNull();
    expect(store$.d1.peek()).toMatchObject({ title: '99917' });
  });

  it('never touches a file deleted while it was read', async () => {
    store$.set({ d1: { ...doc, deleted: true } });
    await readNewFile({ api: api(async () => read), supabase: supabase().client, groupId: 'g1', doc, uploaded });
    expect(store$.d1.peek()).toMatchObject({ title: '99917' });
  });
});
