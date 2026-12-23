// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useItemForm } from './use-item-form';

describe('useItemForm', () => {
  it('starts every opening again, in the first frame of it', () => {
    let name = 'Milk';
    const frames: string[] = [];
    const { result, rerender } = renderHook(
      ({ open }) => {
        const f = useItemForm(open, () => ({ name, qty: 1 }));
        if (open) frames.push(f.form.name);
        return f;
      },
      { initialProps: { open: true } },
    );
    act(() => result.current.set({ name: 'Bread' }));
    act(() => result.current.refuse());
    expect(result.current).toMatchObject({ form: { name: 'Bread', qty: 1 }, start: { name: 'Milk' }, changed: true, tried: true, nudge: 1 });
    // Closing keeps what it shows while it slides away.
    rerender({ open: false });
    expect(result.current.form.name).toBe('Bread');
    name = '';
    frames.length = 0;
    rerender({ open: true });
    expect(new Set(frames)).toEqual(new Set(['']));
    // The nudge count stays: going back to 0 would shake the sheet as it opens.
    expect(result.current).toMatchObject({ form: { name: '', qty: 1 }, changed: false, tried: false, nudge: 1 });
  });

  it('keeps both of two changes in one press', () => {
    const { result } = renderHook(() => useItemForm(true, () => ({ n: 0 })));
    act(() => {
      result.current.update((f) => ({ n: f.n + 1 }));
      result.current.update((f) => ({ n: f.n + 1 }));
    });
    expect(result.current.form.n).toBe(2);
  });
});
