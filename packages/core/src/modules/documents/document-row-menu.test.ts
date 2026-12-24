import { describe, expect, it, vi } from 'vitest';
import type { DocumentFolder } from '../../types';
import { documentRowMenu, likelyFolder } from './document-row-menu';

const folder = (id: string, name: string) => ({ id, name, parent_id: null }) as DocumentFolder;

describe("a file's menu", () => {
  it('has only what the page can do', () => {
    const menu = documentRowMenu({ title: null, filename: 'lease.pdf' }, { preview: vi.fn(), edit: vi.fn(), remove: vi.fn() });
    expect(menu.title).toBe('lease.pdf');
    expect(menu.actions.filter(Boolean).map((a) => a && a.id)).toEqual(['preview', 'edit', 'delete']);
  });
  it('pins a file, and says so when it is pinned', () => {
    const label = (pinned: boolean) => {
      const menu = documentRowMenu({ title: 'Lease', filename: 'l.pdf' }, { preview: vi.fn(), edit: vi.fn(), remove: vi.fn(), pin: { pinned, toggle: vi.fn() } });
      const action = menu.actions.find((a) => a && a.id === 'pin');
      return action && action.label;
    };
    expect(label(false)).toBe('Pin to the top');
    expect(label(true)).toBe('Unpin');
  });
  it('offers the likely folder by name', () => {
    const move = vi.fn();
    const menu = documentRowMenu({ title: 'Lease', filename: 'l.pdf' }, { preview: vi.fn(), edit: vi.fn(), remove: vi.fn(), likely: { name: 'Home', move } });
    const action = menu.actions.find((a) => a && a.id === 'move-likely');
    expect(action && action.label).toBe('Move to Home');
  });
});

describe('the likely folder of a file', () => {
  const folders = [folder('t', 'Tax'), folder('i', 'Cover'), folder('c', 'Rego and car'), folder('m', 'Misc')];
  it('is the one named after its type', () => {
    expect(likelyFolder({ docType: 'warranty', folderId: null }, [...folders, folder('w', 'Warranties'), folder('w2', 'Warranty')], [])).toBe('w2');
  });
  it('is the one whose picture suits it', () => {
    expect(likelyFolder({ docType: 'vehicle', folderId: null }, folders, [])).toBe('c');
    expect(likelyFolder({ docType: 'tax_financial', folderId: null }, folders, [])).toBe('t');
  });
  it('is the one that already holds the most of its type', () => {
    const documents = [{ docType: 'medical', folderId: 'm' }, { docType: 'medical', folderId: 'm' }, { docType: 'medical', folderId: 'i' }];
    expect(likelyFolder({ docType: 'medical', folderId: null }, folders, documents)).toBe('m');
  });
  it('is never the folder it is in, and nothing when nothing says', () => {
    expect(likelyFolder({ docType: 'vehicle', folderId: 'c' }, folders, [{ docType: 'vehicle', folderId: 'c' }])).toBeNull();
    expect(likelyFolder({ docType: 'other', folderId: null }, folders, [{ docType: 'other', folderId: 'm' }])).toBeNull();
  });
});
