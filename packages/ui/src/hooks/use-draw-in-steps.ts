import * as React from 'react';
import { Dimensions, type View } from 'react-native';
import { runOnJS, useAnimatedReaction, type SharedValue } from 'react-native-reanimated';
import { DRAW_STEPS, nextDrawCount } from '@homeup/core';
import { useScreenReader } from './use-screen-reader';

/**
 * The page's scroll offset, given by a page that scrolls (Home's page) to the
 * lists in it, so a long list draws only what is near the screen (HOUP-1023).
 */
export const ScrollWindowContext = React.createContext<SharedValue<number> | null>(null);

/** How far below the screen's bottom a list keeps drawing, in screens. */
export const DRAW_AHEAD_SCREENS = 1.5;

/**
 * How many of a page's `total` rows to draw (core draw-steps.ts, HOUP-965).
 * When more than a step of rows is new (the first draw of a long list, or the
 * household's rows landing after a short first draw), it draws the first step,
 * then one more step each frame. A few new rows (one you just added) show at once.
 * Memo the rows: each step redraws the list, and rows that are not memo are all built again every frame.
 *
 * HOUP-1023: with `end` (a view right after the drawn rows) inside a page that
 * gives its scroll (ScrollWindowContext), the steps stop once that end is
 * DRAW_AHEAD_SCREENS below the screen, and go on as the page scrolls towards
 * it. Home drew all its rows, two thirds of its native views below the fold.
 * `atLeast` rows are always drawn (a place something lands on). A screen reader
 * draws every row, so swiping through the list never skips one.
 * Returns the count, and `recheck` for the end marker's onLayout: content above
 * it moved, so a list that waits looks again without a scroll.
 */
export function useDrawInSteps(total: number, end?: React.RefObject<View | null>, atLeast = 0): number {
  return useDrawNearScreen(total, end, atLeast).show;
}

export function useDrawNearScreen(
  total: number,
  end?: React.RefObject<View | null>,
  atLeast = 0,
): { show: number; recheck: () => void } {
  // The rows on screen after the last commit: set in the effect, so a render React drops changes nothing.
  const drawn = React.useRef(0);
  const [, nextFrame] = React.useReducer((n: number) => n + 1, 0);
  const scrollY = React.useContext(ScrollWindowContext);
  const reader = useScreenReader();
  const windowed = scrollY != null && end != null && !reader;
  // Set while the steps wait for the page to scroll: the offset they stopped at.
  const [pausedAt, setPausedAt] = React.useState<number | null>(null);
  const stepping = total - drawn.current > DRAW_STEPS.step;
  const stepped = !stepping ? total : pausedAt != null && windowed ? drawn.current : nextDrawCount(drawn.current, total);
  const show = Math.min(total, Math.max(stepped, atLeast));

  // After every commit on purpose: each step checks where the drawn rows ended. setPausedAt only flips a
  // flag, guarded by its own value, so it settles in one more render.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  React.useEffect(() => {
    drawn.current = show;
    if (show >= total) {
      if (pausedAt != null) setPausedAt(null);
      return;
    }
    if (pausedAt != null) {
      if (!windowed) setPausedAt(null);
      return;
    }
    if (windowed && scrollY && farBelow(end.current)) {
      setPausedAt(scrollY.value);
      return;
    }
    const frame = requestAnimationFrame(nextFrame);
    return () => cancelAnimationFrame(frame);
  });

  // The page moved a third of a screen down since the steps stopped: look again.
  const resumeAfter = Math.max(Dimensions.get('window').height / 3, 100);
  useAnimatedReaction(
    () => (scrollY && pausedAt != null && scrollY.value - pausedAt >= resumeAfter ? 1 : 0),
    (now, was) => {
      if (now === 1 && was !== 1) runOnJS(setPausedAt)(null);
    },
    [scrollY, pausedAt, resumeAfter],
  );

  const recheck = React.useCallback(() => setPausedAt(null), []);
  return { show, recheck };
}

/** True when the view's top sits more than DRAW_AHEAD_SCREENS below the screen's bottom. */
function farBelow(view: View | null): boolean {
  if (!view) return false;
  let top: number | null = null;
  // Synchronous on the new architecture: it reads the laid-out tree.
  view.measureInWindow((_x, y) => {
    top = y;
  });
  if (top == null) return false;
  const screen = Dimensions.get('window').height;
  return top > screen * (1 + DRAW_AHEAD_SCREENS);
}
