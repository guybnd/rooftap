import { describe, expect, it } from 'vitest';
import type { Document } from '../../types';
import { entityFileCandidates, entityFilesCount } from './use-entity-files';
import { documentLinkHref, serviceLabel, visibleDocumentLinks } from './documents';

const doc = (id: string, title: string): Document => ({ id, title, filename: `${id}.pdf` }) as Document;

describe('entityFileCandidates', () => {
  it('leaves out linked files and sorts A to Z', () => {
    const all = [doc('a', 'Zebra lease'), doc('b', 'Migdal policy'), doc('c', 'Ark form')];
    expect(entityFileCandidates(all, [{ id: 'b' }]).map((d) => d.id)).toEqual(['c', 'a']);
  });
  it('counts only when there are files', () => {
    expect(entityFilesCount([])).toBeNull();
    expect(entityFilesCount([1, 2])).toBe('2');
  });
});

describe('to-do and policy links', () => {
  it('name and open their section', () => {
    expect(serviceLabel('household_task', 't1', {})).toBe('To-do');
    expect(serviceLabel('insurance_policy', 'p1', {})).toBe('Policy');
    expect(documentLinkHref({ entity_type: 'household_task', entity_id: 't1' })).toBe('/tasks');
    expect(documentLinkHref({ entity_type: 'insurance_policy', entity_id: 'p1' })).toBe('/insurance');
  });
  it('drop when their module is off', () => {
    const links = [{ entity_type: 'household_task' as const }, { entity_type: 'insurance_policy' as const }];
    expect(visibleDocumentLinks(links, (f) => f === 'documents.tasks')).toEqual([{ entity_type: 'household_task' }]);
  });
});

describe('listDocumentsForEntity', () => {
  it('leaves out a deleted document that still has its link', async () => {
    const { listDocumentsForEntity } = await import('./documents');
    const rows = [{ documents: { id: 'a', deleted: false } }, { documents: { id: 'b', deleted: true } }, { documents: null }];
    const q = { select: () => q, eq: () => q, order: async () => ({ data: rows }) };
    const supabase = { from: () => q } as never;
    expect((await listDocumentsForEntity(supabase, 'household_task', 't1')).map((d) => d.id)).toEqual(['a']);
  });
});
