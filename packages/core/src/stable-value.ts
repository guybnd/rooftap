// Keeps an object's identity while its content stays the same.
//
// A provider that stores freshly parsed server data (a fetch, a JSON read)
// gets a new object on every fetch, even when nothing changed. Its context
// value then changes, and every consumer below draws again for nothing.
// `keepIfEqual` hands back the old value when the new one holds the same
// data, so React sees no change. `useStableState` (hooks/use-stable-state.ts)
// is the useState that applies it to every set.

function isPlainObject(x: unknown): x is Record<string, unknown> {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return false;
  const proto = Object.getPrototypeOf(x);
  return proto === Object.prototype || proto === null;
}

/**
 * Deep equality for JSON-shaped data: primitives, arrays and plain objects.
 * Any other object (a Date, Map, class instance) is equal only to itself.
 */
export function jsonEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!jsonEqual(a[i], b[i])) return false;
    return true;
  }
  if (!isPlainObject(a) || !isPlainObject(b)) return false;
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  for (const k of ka) {
    if (!Object.prototype.hasOwnProperty.call(b, k)) return false;
    if (!jsonEqual(a[k], b[k])) return false;
  }
  return true;
}

/** `prev` when `next` holds the same data (jsonEqual), else `next`. */
export function keepIfEqual<T>(prev: T, next: T): T {
  return jsonEqual(prev, next) ? prev : next;
}
