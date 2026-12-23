/**
 * When a drag on a row means its action (HOUP-1163). One set of numbers for every theme, on phone and
 * web: `SwipeActions` reads them, and no row or theme has its own.
 *
 * A row's swipe finishes or snoozes something, so it only runs on a drag that is clearly sideways,
 * long enough, and let go by the person. A slanted scroll, a short flick or a touch the system takes
 * away runs nothing.
 */
export const SWIPE_INTENT = {
  /** Sideways travel that starts a swipe... */
  startPx: 14,
  /** ...unless the finger has first moved this far up or down: then it is a scroll. */
  driftPx: 10,
  /** The pull that arms the action. Let go before it and nothing runs, however fast the finger moves. */
  armPx: 104,
} as const;

/** What a drag of (dx, dy) from where the finger landed is, or null while it is too short to tell. */
export function swipeIntent(dx: number, dy: number): 'swipe' | 'scroll' | null {
  const { startPx, driftPx } = SWIPE_INTENT;
  const x = Math.abs(dx);
  const y = Math.abs(dy);
  // One move event can cover both limits at once: the slant decides.
  if (x >= startPx && x * driftPx > y * startPx) return 'swipe';
  return y >= driftPx ? 'scroll' : null;
}
