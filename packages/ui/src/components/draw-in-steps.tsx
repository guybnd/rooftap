import * as React from 'react';
import { takeRows } from '@homeup/core';
import { useDrawInSteps } from '../hooks/use-draw-in-steps';

/**
 * Draws grouped rows top first (core draw-steps.ts, HOUP-965): the first rows
 * on mount, then a few more each frame. `children` draws one group with the
 * rows to draw for now; give each group's element a key.
 */
export function DrawInSteps<G, T>({
  groups,
  items,
  children,
}: {
  groups: readonly G[];
  items: (group: G) => readonly T[];
  children: (group: G, drawn: readonly T[]) => React.ReactNode;
}) {
  const total = groups.reduce((n, g) => n + Math.max(1, items(g).length), 0);
  const limit = useDrawInSteps(total);
  return <>{takeRows(groups, items, limit).map(({ group, items: drawn }) => children(group, drawn))}</>;
}

/** Draws its children one frame after mount: for a part below the fold that need not hold up the first frame. */
export function DrawLater({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = React.useState(false);
  React.useEffect(() => {
    if (ready) return;
    const frame = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(frame);
  }, [ready]);
  return ready ? <>{children}</> : null;
}
