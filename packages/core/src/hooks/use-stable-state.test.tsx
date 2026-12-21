// @vitest-environment jsdom
// useStableState keeps the stored object when a set brings the same data, so a
// provider's memoised value (and every consumer below it) holds still.
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useStableState } from './use-stable-state';

describe('useStableState', () => {
  it('keeps identity for equal content and takes new content', () => {
    let renders = 0;
    const { result } = renderHook(() => {
      renders++;
      return useStableState<{ ids: string[] }>({ ids: ['a'] });
    });
    const first = result.current[0];
    const before = renders;
    act(() => result.current[1]({ ids: ['a'] }));
    expect(result.current[0]).toBe(first);
    expect(renders).toBe(before);

    act(() => result.current[1]((prev) => ({ ids: [...prev.ids, 'b'] })));
    expect(result.current[0]).toEqual({ ids: ['a', 'b'] });
    expect(result.current[0]).not.toBe(first);
  });
});
