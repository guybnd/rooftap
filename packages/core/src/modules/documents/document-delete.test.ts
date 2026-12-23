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
import { deleteCostDocument } from '../costs/cost-documents';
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
});

/** A household where one receipt has every row it can have: its document, the trip's receipt and two cost lines. */
function household(refuse?: string) {
  const path = 'g/c1/bill.pdf';
  type Row = Record<string, unknown>;
  const tables: Record<string, Row[]> = {
    documents: [{ id: 'd1', group_id: 'g', source: 'cost', storage_path: path, deleted: false }],
    cost_documents: [{ id: 'c1', storage_path: path }, { id: 'c2', storage_path: path }, { id: 'other', storage_path: 'g/c1/lease.pdf' }],
    grocery_sessions: [{ id: 's1', receipt_path: path, receipt_name: 'bill.pdf' }],
    household_tasks: [],
  };
  const from = (table: string) => {
    const tests: ((r: Row) => boolean)[] = [];
    let write: ((r: Row) => void) | null = null;
    let drops = false;
    const run = () => {
      const hit = refuse === table && (write || drops) ? [] : tables[table].filter((r) => tests.every((t) => t(r)));
      if (drops) tables[table] = tables[table].filter((r) => !hit.includes(r));
      if (write) hit.forEach(write);
      return { data: hit, error: null, status: 200 };
    };
    const q = {
      select: () => q,
      update: (patch: Row) => ((write = (r) => void Object.assign(r, patch)), q),
      delete: () => ((drops = true), q),
      eq: (k: string, v: unknown) => (tests.push((r) => r[k] === v), q),
      in: (k: string, v: unknown[]) => (tests.push((r) => v.includes(r[k])), q),
      like: () => q,
      order: () => q,
      limit: () => q,
      maybeSingle: async () => ({ data: run().data[0] ?? null, error: null }),
      then: (done: (v: unknown) => unknown) => Promise.resolve(run()).then(done),
    };
    return q;
  };
  const left = () => ({
    documents: tables.documents.filter((r) => !r.deleted).length,
    bills: tables.cost_documents.map((r) => r.id),
    trip: tables.grocery_sessions[0].receipt_path,
  });
  return { supabase: { from } as never, path, left };
}

describe('a bill or receipt', () => {
  const nothing = { documents: 0, bills: ['other'], trip: null };

  it.each([
    ['Documents', (h: ReturnType<typeof household>) => deleteDocument(h.supabase, { ...doc, source: 'cost', storage_path: h.path })],
    ['its Costs line', (h: ReturnType<typeof household>) => deleteCostDocument(h.supabase, { storage_path: h.path })],
    ['an old file in Documents', (h: ReturnType<typeof household>) => deleteLegacyDocument(h.supabase, { key: 'cost_documents:c1', storagePath: h.path } as UnifiedDocument)],
  ])('deleted from %s goes from every place that lists it, with its file', async (_from, remove) => {
    const home = household();
    await remove(home);
    expect(home.left()).toEqual(nothing);
    expect(steps).toContain(`file ${home.path}`);
    expect(store$.peek().d1).toBeUndefined();
  });

  it('a refused delete says so and leaves the file', async () => {
    const trip = household('grocery_sessions');
    await expect(deleteDocument(trip.supabase, { ...doc, source: 'grocery', storage_path: trip.path })).rejects.toThrow('did not delete');
    const bill = household('cost_documents');
    expect(await deleteCostDocument(bill.supabase, { storage_path: bill.path })).toBe(false);
    expect(steps).toEqual([]);
  });
});
