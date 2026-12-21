// HOUP-988: the one rule for when an icon may skip a redraw, shared by the
// phone icon module (@homeup/ui/src/icons) and the web one
// (apps/web/src/components/ui/icons.ts).
//
// An icon is pure: same props, same drawing. Callers often pass a fresh
// `style` object or array on every render (`style={{ marginTop: 2 }}`), so
// plain React.memo would never skip. Here `style` counts as unchanged when it
// holds the same values one level down (nested style arrays included). Every
// other prop must be identical.

function sameStyle(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((v, i) => sameStyle(v, b[i]));
  }
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  for (const k of ka) {
    if (!Object.prototype.hasOwnProperty.call(b, k)) return false;
    const va = (a as Record<string, unknown>)[k];
    const vb = (b as Record<string, unknown>)[k];
    // Transforms are arrays of one-key objects: compare them one more level.
    if (!Object.is(va, vb) && !sameStyle(va, vb)) return false;
  }
  return true;
}

/** True when an icon given `next` would draw exactly what it drew for `prev`. */
export function iconPropsEqual(prev: object, next: object): boolean {
  if (prev === next) return true;
  const kp = Object.keys(prev);
  if (kp.length !== Object.keys(next).length) return false;
  for (const k of kp) {
    if (!Object.prototype.hasOwnProperty.call(next, k)) return false;
    const a = (prev as Record<string, unknown>)[k];
    const b = (next as Record<string, unknown>)[k];
    if (Object.is(a, b)) continue;
    if (k === 'style' && sameStyle(a, b)) continue;
    return false;
  }
  return true;
}
