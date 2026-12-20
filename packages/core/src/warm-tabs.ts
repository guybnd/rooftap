// First visits (HOUP-716): a page you open for the first time after launch,
// after an update or after the app was closed showed an empty page until it
// animated in, because its screen and its data only started to load on the
// tap. While Home sits idle after launch, the phone opens the pages you are
// most likely to go to next in the background, one at a time, so a first
// visit finds its page drawn already, the way a revisit does.
//
// This module only decides which pages and when. The phone does the opening
// (apps/mobile tab-warmup.ts); web has no tab pages to keep mounted.

/** When warming starts after launch, the gap between two pages and how many it opens. */
export const WARM_TABS = {
  /** After the first page has drawn and its own data has come in. */
  startAfterMs: 4000,
  /**
   * How often a step looks. Opening one page holds the JS thread for 0.3 to
   * 1.7 s on the emulator, and a tap in that time waits, so a page opens only
   * when the person has not touched the screen for `idleMs` and the last
   * step's work is over (the timer came back no more than `lateMs` late).
   */
  stepMs: 1000,
  idleMs: 2500,
  lateMs: 120,
  /** A finger counts as down at most this long after its last touch event: an end event can go missing (its view unmounted, a cancel). */
  touchHoldMaxMs: 8000,
  /** No page opens until a tab switch has been still this long past its slide (a preload restarts a running slide). */
  afterSwitchMs: 300,
  /** Steps in a row that found the app away (a detail screen, the background) before warming gives up. */
  maxTries: 30,
  /** Busy steps in a row (timer late) before warming gives up: the app is never idle enough. */
  maxBusy: 60,
  /**
   * The bar's own pages first, then the most recent from More while there is room. Every warmed page
   * stays live with its data syncing and redraws on every store change, and each one opened holds the
   * JS thread: six kept a phone busy for 10 s after launch (Guy's Startup panel, Dec 20: Settle 10.3 s).
   */
  max: 3,
} as const;

/**
 * The pages to open in the background, in order: the tab bar's own first
 * (left to right), then the More sheet's most recent. Never the page you are
 * on, never one already open, never twice, at most `max`.
 */
export function warmTabOrder<T extends { id: string; basePath: string }>(
  bar: readonly T[],
  recent: readonly T[],
  currentId: string,
  opened: ReadonlySet<string>,
  max: number = WARM_TABS.max
): string[] {
  const out: string[] = [];
  for (const section of [...bar, ...recent]) {
    if (out.length >= max) break;
    if (section.id === currentId || opened.has(section.basePath) || out.includes(section.basePath)) continue;
    out.push(section.basePath);
  }
  return out;
}
