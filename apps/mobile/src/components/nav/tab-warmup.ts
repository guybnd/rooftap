// Opens the pages you are likely to go to next in the background while the
// app sits idle after launch or an update (HOUP-716). A first visit used to
// mount its screen, open its data and only then draw, behind an empty page;
// a warmed page is already mounted, so the tap plays like a revisit.
// Which pages and when: core warm-tabs.ts.
//
// It runs once per JS load (a cold start or an update's reload), one page per
// step, and only while the app is in front, on a tab page (a prefetch from a
// detail screen would preload a second copy of the tabs), and not while a tab
// switch is moving: a preload re-renders the tab view, which restarts its
// slide and ends the old one early. RN's InteractionManager no longer waits
// for anything (0.86: it is setImmediate), so the step checks the last switch
// itself.
//
// Opening a page holds the JS thread for up to a couple of seconds, and a tap
// in that time waits for it. So a step runs only while nobody touches the
// screen (noteTouch, from the root view) and only once the last step's work
// is over: a timer that comes back late means the JS thread is still busy.
import * as React from 'react';
import { AppState, Keyboard } from 'react-native';
import { router, useNavigationContainerRef, type Href } from 'expo-router';
import { WARM_TABS, useNavShiftMs, warmTabOrder, type Section } from '@homeup/core';
import { perfMark } from '@/lib/perf-log';
import { isTabRoute, routeNamePath } from '@/lib/tab-routes';

/** Pages that are mounted already: warmed, or visited. */
const opened = new Set<string>();
let running = false;
/** When the tab on screen last changed. */
let switchedAt = 0;
/** When a finger last went down or up, and whether one is down now. */
let touchedAt = 0;
let touching = false;

/** The root view calls this on every touch start and end, so the warm-up keeps out of the way of a tap. */
export function noteTouch(down: boolean): void {
  touchedAt = Date.now();
  touching = down;
}

/** No finger on the screen for a while, no keyboard open and no tab switch moving: the app can do background work. */
export function appIdle(): boolean {
  const now = Date.now();
  // Typing: the keys are the keyboard's own touches, not the app's.
  if (Keyboard.isVisible()) return false;
  if (touching && now - touchedAt < WARM_TABS.touchHoldMaxMs) return false;
  return now - touchedAt >= WARM_TABS.idleMs && now - switchedAt >= WARM_TABS.idleMs;
}

/** Settings > About > Memory: the tab pages opened in this run (warmed or visited); each one stays mounted with its data. */
export function openPages(): string[] {
  return [...opened];
}

/** Tests only: forget what was opened. */
export function resetTabWarmup(): void {
  opened.clear();
  running = false;
  switchedAt = 0;
  touchedAt = 0;
  touching = false;
}

export function useTabWarmup({
  bar,
  recent,
  current,
  pathname,
  ready,
}: {
  bar: readonly Section[];
  recent: readonly Section[];
  current: Section;
  pathname: string;
  /** False until there is a household to show. */
  ready: boolean;
}): void {
  const shiftMs = useNavShiftMs();
  const navigation = useNavigationContainerRef();
  const latest = React.useRef({ bar, recent, current, pathname, shiftMs });
  React.useLayoutEffect(() => {
    // Only a section's own tab page is mounted by being on it; a detail screen over the tabs is not.
    if (pathname === current.basePath) opened.add(current.basePath);
    latest.current = { bar, recent, current, pathname, shiftMs };
  });
  // Any tab switch, also between two tab pages of one section (Home Search's Appointments).
  React.useLayoutEffect(() => {
    switchedAt = Date.now();
  }, [pathname]);
  // Signed out (the tab bar goes): a new sign-in starts over.
  React.useEffect(() => () => opened.clear(), []);

  React.useEffect(() => {
    if (!ready || running) return;
    running = true;
    let cancelled = false;
    let warmed = 0;
    let tries = 0;
    let busySteps = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let dueAt = 0;
    const schedule = (ms: number) => {
      dueAt = Date.now() + ms;
      timer = setTimeout(step, ms);
    };
    /** Where the app is now, read from the navigation container at the call, not from the last render. */
    const here = () => {
      const focused = navigation.isReady() ? (navigation.getCurrentRoute() as { name: string } | undefined) : undefined;
      return focused ? routeNamePath(focused.name) : latest.current.pathname;
    };
    const step = () => {
      if (cancelled) return;
      const now = latest.current;
      const next = warmTabOrder(now.bar, now.recent, now.current.id, opened, WARM_TABS.max - warmed)[0];
      if (!next) return;
      const at = Date.now();
      const still =
        at - switchedAt > now.shiftMs + WARM_TABS.afterSwitchMs &&
        !(touching && at - touchedAt < WARM_TABS.touchHoldMaxMs) &&
        at - touchedAt > WARM_TABS.idleMs;
      const busy = at - dueAt > WARM_TABS.lateMs;
      const away = AppState.currentState !== 'active' || !isTabRoute(here());
      if (!away && still && !busy) {
        opened.add(next);
        warmed++;
        tries = 0;
        busySteps = 0;
        perfMark('warm:tab', next);
        router.prefetch(next as Href);
      } else if (away && ++tries > WARM_TABS.maxTries) {
        // Away on a detail screen, or in the background, for long: this is no longer the idle after launch.
        return;
      } else if (busy && ++busySteps > WARM_TABS.maxBusy) {
        perfMark('warm:busy', next);
        return;
      }
      schedule(WARM_TABS.stepMs);
    };
    schedule(WARM_TABS.startAfterMs);
    return () => {
      cancelled = true;
      running = false;
      if (timer) clearTimeout(timer);
    };
  }, [ready, navigation]);
}
