// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { createFolderDragStore } from './folder-drag-store';

describe('the folder drag store', () => {
  it('draws again only the row and the folder that changed', () => {
    const store = createFolderDragStore<string, string>();
    const draws = { a: 0, b: 0, tax: 0, car: 0 };
    const row = (id: 'a' | 'b') => renderHook(() => ((draws[id] += 1), store.useRowState(id)));
    const folder = (id: 'tax' | 'car') => renderHook(() => ((draws[id] += 1), store.useFolderState(id)));
    const [a, , tax] = [row('a'), row('b'), folder('tax'), folder('car')];
    act(() => {
      store.setRowStates(['a'], 'carried' as never);
      store.setFolderStates(['tax'], 'open' as never);
    });
    expect([a.result.current, tax.result.current]).toEqual(['carried', 'open']);
    expect(draws).toEqual({ a: 2, b: 1, tax: 2, car: 1 });
    act(() => store.clearStates());
    expect(draws).toEqual({ a: 3, b: 1, tax: 3, car: 1 });
  });

  it('says when the next files may fly: once the last carry is over, and not when another begins at once', async () => {
    const store = createFolderDragStore<string>();
    const carry = (id: number) => ({ id, files: [], dock: null, page: [], sectionId: undefined }) as never;
    let rest = 0;
    await store.untilRest().then(() => (rest += 1));
    expect(rest).toBe(1);
    store.setSession(carry(1));
    void store.untilRest().then(() => (rest += 1));
    store.setSession(null);
    store.setSession(carry(2));
    await new Promise((r) => setTimeout(r));
    expect(rest).toBe(1);
    store.setSession(null);
    await new Promise((r) => setTimeout(r));
    expect(rest).toBe(2);
  });
});
