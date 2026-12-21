// HOUP-968: Documents drew nothing it already held until six server reads
// came back. The files in the phone's own store showed only after the merge
// with the legacy bill and receipt files landed, so a first open flashed
// "No documents yet" and "0 documents" before the list. Now the store's files
// draw the moment the store opens, and the merge only adds the legacy ones.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ME } from './screen-state';

const fetches = vi.hoisted(() => ({ count: 0, hold: true }));

vi.mock('@homeup/core', async (orig) => {
  const core = await orig<typeof import('@homeup/core')>();
  return {
    ...core,
    // The server is slow: the merged list has not come back yet.
    listUnifiedDocuments: (...args: Parameters<typeof core.listUnifiedDocuments>) => {
      fetches.count++;
      return fetches.hold ? new Promise(() => {}) : core.listUnifiedDocuments(...args);
    },
  };
});

const { renderScreen } = await import('./render-screen');

const lease = { id: 'doc-1', title: 'Lease agreement', filename: 'lease.pdf', doc_type: 'lease', source: 'upload', storage_path: 'g/lease.pdf', uploaded_by: ME, mime_type: 'application/pdf' };

afterEach(() => {
  fetches.count = 0;
  fetches.hold = true;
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

  it('reads the server once, after the store opens, not once before it too', async () => {
    fetches.hold = false;
    const { default: Screen } = await import('../app/(tabs)/documents/index');
    const r = await renderScreen(Screen, { tables: { documents: [lease] }, modules: ['household', 'documents'] });
    expect(r.text()).toContain('Lease agreement');
    expect(fetches.count).toBe(1);
    r.unmount();
  });
});
