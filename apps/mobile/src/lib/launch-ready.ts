// The launch logo stays up until the first page has drawn (Guy, Dec 20 2026:
// "hold the splash screen for longer? while it loads the base screen?"), so a
// cold start never shows a half-built page. Home says when it has drawn with
// the household (lib/boot-timeline.ts BootMark homeDrawn). Any other first page
// (sign-in, the server picker, a deep link) needs no wait: the overlay lets go
// once it is on that page (components/animated-icon.tsx).

let ready = false;
const waiting = new Set<() => void>();

/** The first page has drawn: the launch logo may go. */
export function markLaunchReady(): void {
  if (ready) return;
  ready = true;
  for (const cb of [...waiting]) cb();
  waiting.clear();
}

/** Calls `cb` once the first page has drawn (at once if it has). Returns an unsubscribe. */
export function onLaunchReady(cb: () => void): () => void {
  if (ready) {
    cb();
    return () => {};
  }
  waiting.add(cb);
  return () => waiting.delete(cb);
}

/** Tests only. */
export function resetLaunchReady(): void {
  ready = false;
  waiting.clear();
}
