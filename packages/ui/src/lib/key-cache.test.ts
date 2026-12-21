import { describe, expect, it, vi } from 'vitest';
import { cacheByKey } from './key-cache';

describe('cacheByKey', () => {
  it('works each key out once', () => {
    const fn = vi.fn((key: string) => ({ key }));
    const cached = cacheByKey(fn);
    expect(cached('a')).toBe(cached('a'));
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('keeps a falsy answer too', () => {
    const fn = vi.fn(() => null);
    const cached = cacheByKey(fn);
    cached('a');
    cached('a');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('starts over once it holds max keys, so it stays small', () => {
    const fn = vi.fn((key: string) => key.length);
    const cached = cacheByKey(fn, 2);
    cached('a');
    cached('bb');
    cached('ccc');
    cached('a');
    expect(fn).toHaveBeenCalledTimes(4);
  });
});
