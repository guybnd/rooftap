// The tab pages under a screen over the tabs, and those screens, told ahead when a route is about to take that screen away
// to a tab page (HOUP-1011). Kept apart from pop-page-sweep.tsx so the route helpers (lib/tab-routes.ts)
// can tell them without loading React Native.

/** A page's answer: it goes now if it is under a cover. `isTo` matches the route name of the page the route goes to. */
type Uncover = (isTo: (routeName: string) => boolean) => void;

const pages = new Set<Uncover>();

/** For PopPageSweep: listen while mounted under a page move. */
export function addCoverPage(uncover: Uncover): () => void {
  pages.add(uncover);
  return () => {
    pages.delete(uncover);
  };
}

/**
 * A route is about to take the app from a screen over the tabs (Settings, a detail page) to the tab page
 * whose route name `isTo` matches. The page under the screen goes now, while that screen still hides it,
 * and a page change starts its clock if none is under way, so the page it goes to lands with its move once
 * the screen has gone, the way a tap on the bar between pages does. Under a plain shift no page listens.
 */
export function leaveCover(isTo: (routeName: string) => boolean): void {
  pages.forEach((uncover) => uncover(isTo));
}

const screens = new Set<() => void>();

/** For CoverScreen (cover-screen.tsx): a screen over the tabs that can hide its content at once. */
export function addCoverScreen(hide: () => void): () => void {
  screens.add(hide);
  return () => {
    screens.delete(hide);
  };
}

/** Hides every mounted screen over the tabs, at once. Called just before a route takes them away. */
export function hideCoverScreens(): void {
  screens.forEach((hide) => hide());
}
