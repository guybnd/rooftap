import * as React from 'react';
import { DRAW_STEPS, nextDrawCount } from '@homeup/core';

/**
 * How many of a page's `total` rows to draw (core draw-steps.ts, HOUP-965).
 * When more than a step of rows is new (the first draw of a long list, or the
 * household's rows landing after a short first draw), it draws the first step,
 * then one more step each frame. A few new rows (one you just added) show at once.
 * Memo the rows: each step redraws the list, and rows that are not memo are all built again every frame.
 */
export function useDrawInSteps(total: number): number {
  // The rows on screen after the last commit: set in the effect, so a render React drops changes nothing.
  const drawn = React.useRef(0);
  const [, nextFrame] = React.useReducer((n: number) => n + 1, 0);
  const show = total - drawn.current > DRAW_STEPS.step ? nextDrawCount(drawn.current, total) : total;

  React.useEffect(() => {
    drawn.current = show;
    if (show >= total) return;
    const frame = requestAnimationFrame(nextFrame);
    return () => cancelAnimationFrame(frame);
  });

  return show;
}
