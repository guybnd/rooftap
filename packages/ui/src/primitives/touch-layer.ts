// Extra layers mount on touch, never at rest (HOUP-1031, speed rule 4). A
// swipe tray, a press shadow or a hidden card under a row is
// a native view (often several) on every row of every list, though only the
// row under the finger ever shows it. Such a layer mounts when a finger lands
// and drops when it lifts (or, like the Pop press shadow, stays once that row
// has been touched; never on rows nobody touched).
//
// Each layer calls useTouchLayer(name) as it mounts, so a test can see what is
// mounted: apps/mobile/src/test/screen-budget.screen.test.tsx renders every
// tab page at rest and fails when a layer is mounted beyond the page's budget
// (which only shrinks). A new layer calls it too.
import * as React from 'react';

const mounted = new Map<string, number>();

/** Marks the part that calls it as a touch layer while it is mounted. */
export function useTouchLayer(name: string): void {
  React.useEffect(() => {
    mounted.set(name, (mounted.get(name) ?? 0) + 1);
    return () => {
      const n = (mounted.get(name) ?? 1) - 1;
      if (n > 0) mounted.set(name, n);
      else mounted.delete(name);
    };
  }, [name]);
}

/** How many touch layers are mounted now, in all. */
export function touchLayersMounted(): number {
  let n = 0;
  for (const count of mounted.values()) n += count;
  return n;
}

/** How many touch layers of each kind are mounted now. */
export function touchLayersByName(): Record<string, number> {
  return Object.fromEntries(mounted);
}
