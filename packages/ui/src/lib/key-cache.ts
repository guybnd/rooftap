// A small cache for a pure function of one string: the same answer for the
// same key, worked out once. Rows call such helpers on every draw (a class
// list, a title's keyword), so the work is done once per distinct key. The
// cache forgets everything when it grows past `max`, so it stays small.
import type { PopLook } from '@homeup/core';

/** `fn` with its answers kept by key. `fn` must be pure: its answer depends on the key alone. */
export function cacheByKey<T>(fn: (key: string) => T, max = 500): (key: string) => T {
  const cache = new Map<string, T>();
  return (key) => {
    if (cache.has(key)) return cache.get(key) as T;
    if (cache.size >= max) cache.clear();
    const value = fn(key);
    cache.set(key, value);
    return value;
  };
}

/** `cacheByKey` for a pure function of a Pop look and one string: one cache per look. */
export function cacheByLook<T>(fn: (look: PopLook, key: string) => T, max = 500): (look: PopLook, key?: string) => T {
  const caches = new WeakMap<PopLook, (key: string) => T>();
  return (look, key = '') => {
    let cache = caches.get(look);
    if (!cache) caches.set(look, (cache = cacheByKey((k) => fn(look, k), max)));
    return cache(key);
  };
}
