// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { binDocuments, isBeingDeleted, isBinned, useBinnedDocuments, type BinnedFiles } from './document-bin';


describe('files in the bin (HOUP-1136)', () => {
  it('hides at once, and deletes only when it is emptied, once', async () => {
    const { result } = renderHook(useBinnedDocuments);
    let done = () => {};
    const remove = vi.fn(() => new Promise<void>((r) => (done = r)));
    let bin!: BinnedFiles;
    act(() => void (bin = binDocuments(['a', 'b'], remove)));
    expect([...result.current]).toEqual(['a', 'b']);
    expect(isBinned('a')).toBe(true);
    expect(remove).not.toHaveBeenCalled();
    expect(isBeingDeleted('a')).toBe(false);
    act(() => {
      bin.empty();
      bin.empty();
    });
    expect(remove).toHaveBeenCalledTimes(1);
    expect(isBeingDeleted('a')).toBe(true);
    // Still hidden while the server deletes them, so no row comes back for a moment.
    expect(result.current.size).toBe(2);
    expect(bin.takeBack()).toBe(false);
    await act(async () => done());
    expect(result.current.size).toBe(0);
    expect(isBeingDeleted('a')).toBe(false);
  });

  it('Undo brings back its own files and never deletes them', () => {
    const { result } = renderHook(useBinnedDocuments);
    const remove = vi.fn(async () => {});
    let bin!: BinnedFiles;
    act(() => void (bin = binDocuments(['a'], remove)));
    act(() => void binDocuments(['b'], async () => {}));
    act(() => void expect(bin.takeBack()).toBe(true));
    expect([...result.current]).toEqual(['b']);
    // The message closes right after its Undo was pressed.
    act(() => bin.empty());
    expect(remove).not.toHaveBeenCalled();
  });
});
