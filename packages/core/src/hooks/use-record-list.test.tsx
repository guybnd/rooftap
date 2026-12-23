// @vitest-environment jsdom

import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useRecordList } from './use-record-list';

const undoToast = vi.hoisted(() => vi.fn());
vi.mock('../undo-toast', () => ({ undoToast }));

const a = { id: 'a', name: 'Mazda' };
const b = { id: 'b', name: 'Vespa' };

function render(options?: { openAdded?: boolean }) {
  const undo = vi.fn();
  const source = { items: [a, b], add: vi.fn((_: { name: string }): string | null => 'b'), update: vi.fn(), remove: vi.fn(() => undo) };
  const hook = renderHook(({ items }) => useRecordList({ ...source, items }, options), { initialProps: { items: source.items } });
  return { source, undo, ...hook };
}

describe('useRecordList', () => {
  beforeEach(() => void vi.clearAllMocks());

  it('opens a linked record once its row is there, and again after it was closed', () => {
    const { result, rerender } = render();
    rerender({ items: [] });
    act(() => result.current.openId('a'));
    expect(result.current.sheet).toMatchObject({ item: null, open: false });
    rerender({ items: [a, b] });
    expect(result.current.sheet).toMatchObject({ item: a, open: true });
    act(() => result.current.sheet.close());
    expect(result.current.sheet.open).toBe(false);
    act(() => result.current.openId('a'));
    expect(result.current.sheet.open).toBe(true);
  });

  it('saves an edit to its record, and opens a new one only where the page asks', () => {
    const { result, source } = render({ openAdded: true });
    act(() => result.current.edit(a));
    act(() => result.current.form.save({ name: 'CX-5' }));
    expect(source.update).toHaveBeenCalledWith('a', { name: 'CX-5' });
    act(() => result.current.form.close());
    act(() => result.current.addNew());
    expect(result.current.form).toMatchObject({ item: null, open: true, remove: undefined });
    act(() => result.current.form.save({ name: 'Vespa' }));
    act(() => result.current.form.close());
    expect(result.current.sheet.item).toBe(b);

    const plain = render();
    act(() => plain.result.current.addNew());
    act(() => plain.result.current.form.save({ name: 'Vespa' }));
    act(() => plain.result.current.form.close());
    expect(plain.result.current.sheet.open).toBe(false);
  });

  it('deletes from the form with an Undo, and closes both sheets', () => {
    const { result, source, undo } = render();
    act(() => result.current.openItem(a));
    act(() => result.current.edit(a));
    expect(result.current.sheet.open).toBe(false);
    act(() => result.current.form.remove?.());
    expect(source.remove).toHaveBeenCalledWith('a');
    expect(undoToast).toHaveBeenCalledWith('Deleted Mazda', undo);
    expect(result.current.sheet.item).toBeNull();
    expect(result.current.form.open).toBe(false);
  });
});
