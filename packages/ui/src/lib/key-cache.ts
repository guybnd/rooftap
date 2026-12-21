// A small cache for a pure function of one string: the same answer for the
// same key, worked out once. Rows call such helpers on every draw (a class
// list, a title's keyword), so the work is done once per distinct key. The
// cache forgets everything when it grows past `max`, so it stays small.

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
