// @vitest-environment jsdom
// HOUP-1042: the Documents page's reads (core useDocumentsPage) keep every
// unchanged file's object, so its row never draws again, and drop the page's
// own edits once the server answers.
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Document } from '../../types';
import { clearServerReadsForTests } from '../../data/use-server-read';
import { useDocumentsPage } from './use-documents-page';

const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

function storeRow(id: string, created: string): Document {
  return {
    id, group_id: 'g1', title: id, filename: `${id}.pdf`, doc_type: 'other', source: 'capture', created_at: created,
    storage_path: `g1/${id}.pdf`, expiry_date: null, tags: [], metadata: {}, uploaded_by: 'u1', folder_id: null, deleted: false,
  } as unknown as Document;
}

/** A client whose cost_documents read gives `bills` and every other read gives nothing. */
function client(tables: { cost_documents?: unknown[]; document_folders?: unknown[] }): SupabaseClient {
  const query = (rows: unknown[]) => {
    const q: Record<string, unknown> = { then: (ok: (v: unknown) => unknown, bad: (e: unknown) => unknown) => Promise.resolve({ data: rows, error: null }).then(ok, bad) };
    for (const m of ['select', 'eq', 'neq', 'in', 'not', 'is', 'like', 'order', 'limit']) q[m] = () => q;
    return q;
  };
  return { from: (t: string) => query((tables as Record<string, unknown[]>)[t] ?? []) } as unknown as SupabaseClient;
}

afterEach(() => clearServerReadsForTests());

describe('useDocumentsPage', () => {
  it('keeps each store file object when the legacy files land', async () => {
    const rows = [storeRow('a', '2026-03-01'), storeRow('b', '2026-02-01')];
    const bill = { id: 'c1', storage_path: 'old/bill.pdf', filename: 'bill.pdf', doc_type: 'bill', created_at: '2026-01-01', cost_item_id: 'cost-1' };
    const supabase = client({ cost_documents: [bill] });
    const { result } = renderHook(() =>
      useDocumentsPage({ groupId: 'g1', userId: 'u1', storeRows: rows, storeReady: true, getClient: () => supabase, costs: true, groceries: false })
    );
    const [a, b] = result.current.docs;
    expect(result.current.docs.map((d) => d.key)).toEqual(['store:a', 'store:b']);
    await flush();
    expect(result.current.docs.map((d) => d.key)).toEqual(['store:a', 'store:b', 'cost_documents:c1']);
    expect(result.current.docs[0]).toBe(a);
    expect(result.current.docs[1]).toBe(b);
  });

  it('plays the page edits over the list until the next answer lands', async () => {
    const rows = [storeRow('a', '2026-03-01'), storeRow('b', '2026-02-01')];
    const supabase = client({});
    const { result } = renderHook(() =>
      useDocumentsPage({ groupId: 'g1', userId: 'u1', storeRows: rows, storeReady: true, getClient: () => supabase, costs: false, groceries: false })
    );
    await flush();
    act(() => result.current.setDocs((list) => list.filter((d) => d.key !== 'store:a')));
    expect(result.current.docs.map((d) => d.key)).toEqual(['store:b']);
    // The server answered (the delete failed and the store still holds the file): the edit goes.
    await act(() => result.current.load());
    expect(result.current.docs.map((d) => d.key)).toEqual(['store:a', 'store:b']);
  });

  it('a folder edit shows at once', async () => {
    const supabase = client({ document_folders: [{ id: 'f1', name: 'Tax', parent_id: null }] });
    const { result } = renderHook(() =>
      useDocumentsPage({ groupId: 'g1', userId: 'u1', storeRows: [], storeReady: true, getClient: () => supabase, costs: false, groceries: false })
    );
    await flush();
    expect(result.current.folders.map((f) => f.name)).toEqual(['Tax']);
    act(() => result.current.setFolders((list) => list.map((f) => ({ ...f, name: 'Taxes' }))));
    expect(result.current.folders.map((f) => f.name)).toEqual(['Taxes']);
  });
});

describe('a file someone else moved into a folder this page has not read', () => {
  const page = (tables: Parameters<typeof client>[0]) => {
    const supabase = client(tables);
    const rows = [storeRow('a', '2026-03-01')];
    return renderHook(({ rows }) =>
      useDocumentsPage({ groupId: 'g1', userId: 'u1', storeRows: rows, storeReady: true, getClient: () => supabase, costs: false, groceries: false }),
      { initialProps: { rows } }
    );
  };
  const moved = [{ ...storeRow('a', '2026-03-01'), folder_id: 'f9' } as Document];

  it('stays on the page, and the folder is read', async () => {
    const tables = { document_folders: [] as unknown[] };
    const { result, rerender } = page(tables);
    await flush();
    tables.document_folders = [{ id: 'f9', name: 'Tax', parent_id: null }];
    rerender({ rows: moved });
    expect(result.current.docs.map((d) => d.folderId)).toEqual([null]);
    await flush();
    expect(result.current.folders.map((f) => f.name)).toEqual(['Tax']);
    expect(result.current.docs.map((d) => d.folderId)).toEqual(['f9']);
  });

  it('is asked about once when the server does not know the folder either', async () => {
    let reads = 0;
    const tables = { get document_folders() { reads++; return []; } };
    const { result, rerender } = page(tables);
    await flush();
    expect(reads).toBe(1);
    rerender({ rows: moved });
    await flush();
    rerender({ rows: [...moved] });
    await flush();
    expect(reads).toBe(2);
    expect(result.current.docs.map((d) => d.folderId)).toEqual([null]);
  });
});

describe('store rows read in place', () => {
  it('a row object changed in place gets a fresh document, an unchanged one keeps its own', async () => {
    const { unifiedStoreDocuments } = await import('./documents');
    const row = storeRow('a', '2026-03-01');
    const first = unifiedStoreDocuments([row])[0];
    expect(unifiedStoreDocuments([row])[0]).toBe(first);
    (row as { title: string }).title = 'Renamed';
    expect(unifiedStoreDocuments([row])[0].title).toBe('Renamed');
  });

  it('a store change drops the page edits the store already holds, and keeps the others', async () => {
    const supabase = client({ document_folders: [{ id: 'f1', name: 'Tax', parent_id: null }, { id: 'f2', name: 'Car', parent_id: null }] });
    const rows1 = [storeRow('a', '2026-03-01'), storeRow('b', '2026-02-01')];
    const { result, rerender } = renderHook(({ rows }) =>
      useDocumentsPage({ groupId: 'g1', userId: 'u1', storeRows: rows, storeReady: true, getClient: () => supabase, costs: false, groceries: false }),
      { initialProps: { rows: rows1 } }
    );
    await flush();
    act(() => result.current.setDocs((list) => list.map((d) => (d.key === 'store:a' ? { ...d, folderId: 'f1' } : d)), { inStore: true }));
    act(() => result.current.setDocs((list) => list.filter((d) => d.key !== 'store:b')));
    expect(result.current.docs.map((d) => [d.key, d.folderId])).toEqual([['store:a', 'f1']]);
    // Another device moved a; the delete of b is still on its way.
    rerender({ rows: [{ ...rows1[0], folder_id: 'f2' } as Document, rows1[1]] });
    expect(result.current.docs.map((d) => [d.key, d.folderId])).toEqual([['store:a', 'f2']]);
  });
});
