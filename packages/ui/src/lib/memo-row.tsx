import * as React from 'react';

/**
 * Two values are the same to a row: identical, or arrays and plain objects
 * whose entries are identical one level down (a feed item rebuilt around
 * the same task, a fresh list of the same assignees).
 */
function isPlainObject(x: unknown): x is Record<string, unknown> {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return false;
  const proto = Object.getPrototypeOf(x);
  // A Map, Set or Date has no own keys, so a key walk would call any two equal.
  return proto === Object.prototype || proto === null;
}

export function sameShallow(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
  if (!isPlainObject(a) || !isPlainObject(b)) return false;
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
 * Whether memoRow hands this function prop a stable stand-in. Callbacks
 * (`onX`, `save`, ...) run later, in a handler, so a stand-in that calls the
 * latest closure is safe. Three kinds run during render and must reach the
 * row as they are, compared by identity, or the row would draw stale output:
 * `children`, a render prop (`renderX`) and a component (`Icon`, any name
 * with a capital first letter).
 */
export function takesStandIn(key: string): boolean {
  return key !== 'children' && !/^render[A-Z]/.test(key) && !/^[A-Z]/.test(key);
}

/**
 * A list row that draws again only when what it shows changes, not each
 * time its screen does. Its callbacks (`onX` props) may be fresh closures
 * on every render of the screen: the row is handed stable stand-ins that
 * always call the latest ones, so it never runs an old closure (`takesStandIn`
 * names the function props that are passed as they are). Other props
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
      if (typeof v === 'function' && takesStandIn(k)) {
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
