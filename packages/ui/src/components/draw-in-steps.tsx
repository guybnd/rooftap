import * as React from 'react';
import { View } from 'react-native';
import { takeRows } from '@homeup/core';
import { useDrawNearScreen } from '../hooks/use-draw-in-steps';

/**
 * Draws grouped rows top first (core draw-steps.ts, HOUP-965): the first rows
 * on mount, then a few more each frame. `children` draws one group with the
 * rows to draw for now; give each group's element a key.
 */
export function DrawInSteps<G, T>({
  groups,
  items,
  children,
  drawThrough,
  gap = 0,
}: {
  groups: readonly G[];
  items: (group: G) => readonly T[];
  children: (group: G, drawn: readonly T[]) => React.ReactNode;
  /** Groups drawn whole however far down they are: a place something lands on (Home's Tomorrow, for a carried row). */
  drawThrough?: (group: G) => boolean;
  /** The gap of the container the groups sit in, so the end marker below them takes no room. */
  gap?: number;
}) {
  const total = groups.reduce((n, g) => n + Math.max(1, items(g).length), 0);
  let atLeast = 0;
  if (drawThrough) {
    let n = 0;
    for (const g of groups) {
      n += Math.max(1, items(g).length);
      if (drawThrough(g)) atLeast = n;
    }
  }
  // Right after the drawn rows: inside a page that gives its scroll, the steps wait while it is far below the screen (HOUP-1023).
  const end = React.useRef<View>(null);
  const { show: limit, recheck } = useDrawNearScreen(total, end, atLeast);
  const marker = React.useMemo(() => ({ height: 0, marginTop: -gap }), [gap]);
  return (
    <>
      {takeRows(groups, items, limit).map(({ group, items: drawn }) => children(group, drawn))}
      {limit < total ? <View ref={end} collapsable={false} pointerEvents="none" style={marker} onLayout={recheck} /> : null}
    </>
  );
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
