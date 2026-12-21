// Screen-swap latency: the section roots live in the src/app/(tabs) group, a
// Tabs navigator that keeps each visited screen mounted (frozen while
// hidden), so going back to a section is a crossfade, not a fresh mount.
// Before this, every section was a root Stack screen and every tab tap
// mounted a brand new copy of the destination while leaving the previous
// ones alive underneath (expo-router's `navigate` only reuses a route when
// it is already the top one).
//
// The catch is the root Stack sits above the group: detail screens
// (checklists/[id], recipes/new, settings...) are pushed over it. A plain
// push/navigate to a section from one of those would stack a second copy of
// the whole tabs group, so `openRoute` pops back to the existing one instead.
import * as React from 'react';
import { useNavigationContainerRef, useRouter, type Href } from 'expo-router';
import { SECTION_TAB_ROUTES, type Section } from '@homeup/core';
import { hideCoverScreens, leaveCover } from '@/components/nav/cover-pages';

// Mirrors the route files under src/app/(tabs): each section's root plus the
// nav items that are tabs of their own, from the module manifests. Guarded by
// tab-routes.test.ts so the two can't drift.
export const TAB_ROUTES: readonly string[] = SECTION_TAB_ROUTES;

export function isTabRoute(href: string): boolean {
  const path = href.split(/[?#]/)[0];
  return TAB_ROUTES.includes(path);
}

/**
 * The (tabs) group's screen names in tab bar order: each section's own tab
 * routes (its root, then any nav item that is also a tab, like Home
 * Search's Appointments), section by section. The navigator ranks its
 * screens in this order, and the page slide on a tab switch follows that
 * rank, so the page travels the same way the bar's highlight does. Tab
 * routes of sections not passed (a switched-off module) rank after these.
 */
export function tabScreenOrder(sections: readonly Section[]): string[] {
  const names: string[] = [];
  for (const section of sections) {
    for (const href of [section.basePath, ...section.navItems.map((item) => item.href)]) {
      const name = href.slice(1);
      if (isTabRoute(href) && !names.includes(name)) names.push(name);
    }
  }
  return names;
}

/** How to get from `pathname` to `href` without stacking a duplicate screen. */
export function routeMethod(pathname: string, href: string): 'navigate' | 'dismissTo' | 'push' {
  if (!isTabRoute(href)) return 'push';
  // Already inside the tabs group: switch tabs in place.
  if (isTabRoute(pathname)) return 'navigate';
  // On a screen stacked over the tabs group: pop back down to it and switch
  // there. With no tabs group below (a cold deep link straight into a detail
  // screen), dismissTo replaces the current screen with it instead.
  return 'dismissTo';
}

/**
 * The path of a focused route's screen name: 'home/index' -> '/home',
 * 'checklists/[id]' -> '/checklists/[id]'. Enough for routeMethod, which
 * only asks whether it is a section root.
 */
export function routeNamePath(name: string | undefined): string {
  return name == null ? '' : `/${name.replace(/(^|\/)index$/, '')}`;
}

/**
 * Opens a route the way the tab bar does: section roots reuse their live
 * screen, everything else is pushed.
 *
 * Reads where it is at the call, from the navigation container, not from
 * usePathname(): that hook re-rendered every caller (Home, each Setup row,
 * the tab bar, the chat pop-up) on every tab switch, mid-slide, and a
 * frozen screen replayed it when it came back.
 */
export function useOpenRoute(): (href: string) => void {
  const router = useRouter();
  const navigation = useNavigationContainerRef();
  return React.useCallback(
    (href: string) => {
      const focused = navigation.isReady() ? (navigation.getCurrentRoute() as { name: string } | undefined) : undefined;
      const here = routeNamePath(focused?.name);
      const method = routeMethod(here, href);
      // A tab page by its name when the tabs are already up: no path to read (see tabSwitchActions).
      // This switch is dispatched at once; Expo Router queues its own calls to an effect, so a caller that mixes
      // router calls with openRoute on a tab page should not rely on their order.
      // From a screen over the tabs the router's dismissTo stays: on the Pixel the named pop measured no faster and had two slow runs.
      const actions = method !== 'navigate' || !navigation.isReady() ? null : tabSwitchActions(navigation.getRootState?.() as NavState | undefined, href);
      const go = actions ? () => actions.forEach((action) => navigation.dispatch(action as never)) : () => router[method](href as Href);
      if (method === 'dismissTo') {
        leaveCoverAtOnce(href.split(/[?#]/)[0], go);
        return;
      }
      go();
    },
    [router, navigation]
  );
}

/** The root route that holds the tab pages (src/app/(tabs)). */
export const TABS_ROUTE = '(tabs)';

/** What the navigation container holds, as far as a tab switch reads it. */
export type NavState = {
  key?: string;
  index?: number;
  routeNames?: readonly string[];
  routes: readonly { name: string; state?: NavState }[];
};
type NavAction = { type: string; payload: Record<string, unknown>; target: string };

/**
 * HOUP-1024: the actions that open the tab page at `href` by its route name, or null when that can't be
 * done (no tabs up yet, a query or hash, an unknown page); then the router reads the path.
 *
 * Expo Router reads a path by rebuilding its whole route table each time (its config cache is switched off
 * in getStateFromPath), up to ~570 ms on the Pixel for every page change from the bar, search or a link.
 * A tab page is already a named route in the tabs navigator, so a switch between tab pages goes there
 * directly (Pixel, a tap in the More sheet: the slide starts ~100 ms sooner).
 */
export function tabSwitchActions(root: NavState | undefined, href: string): NavAction[] | null {
  if (!root?.key || /[?#]/.test(href) || !isTabRoute(href)) return null;
  // The tabs group on screen (the top of the root stack), as the router would pick it.
  const top = root.routes[root.index ?? root.routes.length - 1];
  const tabs = top?.name === TABS_ROUTE ? top.state : undefined;
  if (!tabs?.key || !tabs.routeNames) return null;
  const name = tabs.routeNames.find((n) => routeNamePath(n) === href);
  if (!name) return null;
  return [{ type: 'NAVIGATE', payload: { name }, target: tabs.key }];
}

// HOUP-1011: from a screen over the tabs (Settings, a detail page), a route to a tab page took the screen
// away on the stack's own exit (Android: it fades over the tabs for up to 90 ms) while the tab page ran its
// own move (Pop's sweep, Graphite's rise) under it, so two pages showed at once. Now the page under the
// screen goes while the screen still hides it (cover-pages.ts), the screen hides its own content on the UI
// thread (cover-screen.tsx), and the tab page lands on its own move, the way a tap on the bar between pages
// looks. The pop waits one frame, so the hide is on screen before the stack starts its exit.
// Back (the button, the gesture) keeps the stack's own move.
function leaveCoverAtOnce(path: string, go: () => void): void {
  leaveCover((routeName) => routeNamePath(routeName) === path);
  hideCoverScreens();
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(go);
  else go();
}
