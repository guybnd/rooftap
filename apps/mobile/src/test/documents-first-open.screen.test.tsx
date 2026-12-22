// HOUP-968: Documents drew nothing it already held until six server reads
// came back. The files in the phone's own store showed only after the merge
// with the legacy bill and receipt files landed, so a first open flashed
// "No documents yet" and "0 documents" before the list. Now the store's files
// draw the moment the store opens, and the reads only add the rest.
// HOUP-1042: those reads (core useDocumentsPage on useServerRead) start from
// their last answer, so a later open draws the folders at once and does not
// draw again when the same answer lands; they run once, not again for every
// store change.
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from '@testing-library/react';
import { ME } from './screen-state';

const reads = vi.hoisted(() => ({ count: 0, hold: true, held: [] as (() => void)[] }));

// Counts the page's reads (each one reads the folders) and holds them while
// `hold` is set, as a slow server does.
vi.mock('@/lib/supabase-client', async () => {
  const { screenState } = await import('./screen-state');
  const client = () => {
    const real = screenState.supabase as unknown as { from: (t: string) => unknown };
    return new Proxy(real, {
      get: (target, key) => {
        if (key !== 'from') return (target as unknown as Record<string | symbol, unknown>)[key];
        return (table: string) => {
          if (table !== 'document_folders') return real.from(table);
          reads.count++;
          if (!reads.hold) return real.from(table);
          // Held until the test lets it go (reads.held), then answers as the server would.
          const answer = real.from(table) as PromiseLike<unknown>;
          const gate = new Promise<void>((r) => reads.held.push(r));
          const chain: unknown = new Proxy(function () {}, {
            get: (_t, k) => (k === 'then' ? (ok: (v: unknown) => void, bad: (e: unknown) => void) => gate.then(() => answer).then(ok, bad) : () => chain),
          });
          return chain;
        };
      },
    });
  };
  return {
    getSupabaseClient: client,
    getCurrentSupabaseClient: client,
    getBoundSupabaseClient: client,
    onSupabaseClientChange: () => () => {},
    hasStoredSession: async () => true,
    resetSupabaseClient: () => {},
    performFullReset: async () => {},
    signOut: async () => {},
  };
});

const { renderScreen } = await import('./render-screen');

const lease = { id: 'doc-1', title: 'Lease agreement', filename: 'lease.pdf', doc_type: 'lease', source: 'upload', storage_path: 'g/lease.pdf', uploaded_by: ME, mime_type: 'application/pdf' };
const taxFolder = { id: 'folder-1', name: 'Tax papers', parent_id: null, created_by: ME };

afterEach(() => {
  reads.count = 0;
  reads.hold = true;
  reads.held = [];
});

describe('Documents on a first open', () => {
  it('draws the files it holds before the server answers', async () => {
    const { default: Screen } = await import('../app/(tabs)/documents/index');
    const r = await renderScreen(Screen, { tables: { documents: [lease] }, modules: ['household', 'documents'] });
    expect(r.text()).toContain('Lease agreement');
    expect(r.text()).not.toContain('No documents yet');
    expect(r.errors).toEqual([]);
    r.unmount();
  });

  it('does not claim the list is empty while the server read is out', async () => {
    const { default: Screen } = await import('../app/(tabs)/documents/index');
    const r = await renderScreen(Screen, { tables: { documents: [] }, modules: ['household', 'documents'] });
    expect(r.text()).not.toContain('No documents yet');
    r.unmount();
  });

  it('reads the server once, not again when the store opens or a row changes', async () => {
    reads.hold = false;
    const { default: Screen } = await import('../app/(tabs)/documents/index');
    const r = await renderScreen(Screen, { tables: { documents: [lease] }, modules: ['household', 'documents'] });
    expect(r.text()).toContain('Lease agreement');
    expect(reads.count).toBe(1);
    r.unmount();
  });
});

describe('Documents on a later open (HOUP-1042)', () => {
  it('draws the folders from the last answer before the server answers', async () => {
    reads.hold = false;
    const { default: Screen } = await import('../app/(tabs)/documents/index');
    const tables = { documents: [lease], document_folders: [taxFolder] };
    const first = await renderScreen(Screen, { tables, modules: ['household', 'documents'] });
    expect(first.text()).toContain('Tax papers');
    first.unmount();
    reads.hold = true;
    const again = await renderScreen(Screen, { tables, modules: ['household', 'documents'], sameHousehold: true });
    expect(again.text()).toContain('Tax papers');
    expect(again.text()).toContain('Lease agreement');
    again.unmount();
  });

  it('does not draw the page again when the same answer lands', async () => {
    reads.hold = false;
    const { default: Screen } = await import('../app/(tabs)/documents/index');
    const tables = { documents: [lease], document_folders: [taxFolder] };
    const first = await renderScreen(Screen, { tables, modules: ['household', 'documents'] });
    first.unmount();
    let commits = 0;
    let settled = false;
    function Counted() {
      return (
        <React.Profiler id="documents" onRender={() => { if (settled) commits++; }}>
          <Screen />
        </React.Profiler>
      );
    }
    reads.hold = true;
    const again = await renderScreen(Counted, { tables, modules: ['household', 'documents'], sameHousehold: true });
    for (let i = 0; i < 5; i++) await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(again.text()).toContain('Tax papers');
    expect(reads.held).toHaveLength(1);
    settled = true;
    // The server answers the same as last time: nothing draws.
    await act(async () => {
      reads.held.forEach((go) => go());
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(commits).toBe(0);
    again.unmount();
  });
});
