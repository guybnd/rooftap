// Deleting a document: the stored file can't be brought back, so it goes only
// after the server has agreed to delete the row. It used to go first, so a
// refused delete left a document that could not be opened any more.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { observable } from '@legendapp/state';

const { steps, gate, rows } = vi.hoisted(() => ({
  steps: [] as string[],
  gate: { fails: false },
  rows: { current: null as unknown },
}));
vi.mock('../../data/stores', () => ({ documents$: () => rows.current }));

import { configureDocumentStorage } from './document-storage';
import { deleteDocument, deleteLegacyDocument, type UnifiedDocument } from './documents';

type Answer = { data: { id: string }[] | null; error: { message: string; code?: string } | null; status: number };
const ok: Answer = { data: [{ id: 'd1' }], error: null, status: 200 };

/** A database that answers every write with `answer`. */
function server(answer: Answer) {
  const write = (table: string, kind: string) => {
    const q = {
      eq: () => q,
      select: async () => {
        steps.push(`${kind} ${table}`);
        return answer;
      },
    };
    return q;
  };
  const read = { eq: () => read, maybeSingle: async () => ({ data: { id: 'c1', private: false }, error: null }) };
  return {
    from: (table: string) => ({ select: () => read, update: () => write(table, 'update'), delete: () => write(table, 'delete') }),
    storage: { from: () => ({ remove: async () => {
      throw new Error('storage down');
    } }) },
  } as never;
}

const doc = { id: 'd1', storage_path: 'g/d1/lease.pdf', source: 'capture' as const, group_id: 'g' };
let store$: { peek: () => Record<string, { deleted: boolean }> };

beforeEach(() => {
  steps.length = 0;
  gate.fails = false;
  configureDocumentStorage({
    postJson: async (_url: string, body: { path: string }) => {
      if (gate.fails) throw new Error('gate down');
      steps.push(`file ${body.path}`);
      return { ok: true };
    },
  } as never);
  store$ = observable<Record<string, { id: string; deleted: boolean }>>({ d1: { id: 'd1', deleted: false } }) as never;
  rows.current = store$;
});

describe('deleteDocument', () => {
  it('deletes the row first and the stored file after it', async () => {
    await deleteDocument(server(ok), doc);
    expect(steps).toEqual(['update documents', 'file g/d1/lease.pdf']);
    expect(store$.peek().d1).toBeUndefined();
  });

  it('a refused delete throws and leaves the file and the row alone', async () => {
    const refused: Answer = { data: null, error: { message: 'new row violates row-level security policy', code: '42501' }, status: 403 };
    await expect(deleteDocument(server(refused), doc)).rejects.toThrow('row-level security');
    await expect(deleteDocument(server({ data: [], error: null, status: 200 }), doc)).rejects.toThrow();
    expect(steps).toEqual(['update documents', 'update documents']);
    expect(store$.peek().d1.deleted).toBe(false);
  });

  it('offline the delete waits in the store and the file stays', async () => {
    await deleteDocument(server({ data: null, error: { message: 'TypeError: Failed to fetch' }, status: 0 }), doc);
    expect(steps).toEqual(['update documents']);
    expect(store$.peek().d1.deleted).toBe(true);
  });

  it('a file that could not be removed does not bring the document back', async () => {
    gate.fails = true;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await deleteDocument(server(ok), doc);
    expect(store$.peek().d1).toBeUndefined();
    warn.mockRestore();
  });

  it("leaves another table's file to that table", async () => {
    await deleteDocument(server(ok), { ...doc, source: 'cost' });
    expect(steps).toEqual(['update documents']);
  });
});

describe('deleteLegacyDocument', () => {
  const legacy = (key: string) => ({ key, bucket: 'cost-documents', storagePath: 'g/c1/bill.pdf' }) as UnifiedDocument;

  it('clears the row that names the file first, then removes the file', async () => {
    await deleteLegacyDocument(server(ok), legacy('cost_documents:c1'));
    await deleteLegacyDocument(server(ok), legacy('grocery_sessions:s1'));
    expect(steps).toEqual(['delete cost_documents', 'file g/c1/bill.pdf', 'update grocery_sessions', 'file g/c1/bill.pdf']);
  });

  it('a refused delete throws and leaves the file alone', async () => {
    await expect(deleteLegacyDocument(server({ data: [], error: null, status: 200 }), legacy('cost_documents:c1'))).rejects.toThrow();
    expect(steps).toEqual(['delete cost_documents']);
  });
});
