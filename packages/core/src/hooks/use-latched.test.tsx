// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useLatched } from './use-latched';

describe('useLatched', () => {
  it('is false until the flag first turns true, then stays true', () => {
    const { result, rerender } = renderHook(({ flag }) => useLatched(flag), { initialProps: { flag: false } });
    expect(result.current).toBe(false);
    rerender({ flag: true });
    expect(result.current).toBe(true);
    rerender({ flag: false });
    expect(result.current).toBe(true);
  });
});
