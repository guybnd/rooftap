import * as React from 'react';

/**
 * Two values are the same to a row: identical, or arrays and plain objects
 * whose entries are identical one level down (a feed item rebuilt around
 * the same task, a fresh list of the same assignees).
 */
export function sameShallow(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) || Array.isArray(b)) return false;
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  for (const k of ka) {
    const va = (a as Record<string, unknown>)[k];
    const vb = (b as Record<string, unknown>)[k];
    if (Object.is(va, vb)) continue;
    if (Array.isArray(va) && Array.isArray(vb) && va.length === vb.length && va.every((v, i) => Object.is(v, vb[i]))) continue;
    return false;
  }
  return true;
}

/**
 * A list row that draws again only when what it shows changes, not each
 * time its screen does. Its callbacks (`onX` props) may be fresh closures
 * on every render of the screen: the row is handed stable stand-ins that
 * always call the latest ones, so it never runs an old closure. Other props
 * are compared with `sameShallow`, so a data object rebuilt around the same
 * rows counts as unchanged.
 *
 * Wrap the row once where it is defined; every screen that lists it gains.
 */
export function memoRow<P extends object>(Row: React.ComponentType<P>): React.ComponentType<P> {
  const Inner = React.memo(Row, (a, b) => {
    const keys = Object.keys(b) as (keyof P)[];
    if (keys.length !== Object.keys(a).length) return false;
    for (const k of keys) if (!sameShallow(a[k], b[k])) return false;
    return true;
  }) as unknown as React.ComponentType<P>;

  function MemoRow(props: P) {
    const latest = React.useRef(props);
    latest.current = props;
    const standIns = React.useRef(new Map<string, (...args: unknown[]) => unknown>());
    const passed = {} as Record<string, unknown>;
    for (const [k, v] of Object.entries(props)) {
      if (typeof v === 'function' && k !== 'children') {
        let fn = standIns.current.get(k);
        if (!fn) {
          fn = (...args: unknown[]) => (latest.current as Record<string, (...a: unknown[]) => unknown>)[k]?.(...args);
          standIns.current.set(k, fn);
        }
        passed[k] = fn;
      } else {
        passed[k] = v;
      }
    }
    return <Inner {...(passed as P)} />;
  }
  MemoRow.displayName = `memoRow(${Row.displayName ?? Row.name ?? 'Row'})`;
  return MemoRow;
}
