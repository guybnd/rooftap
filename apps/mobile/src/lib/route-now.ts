// Where the app is, for the parts that stay mounted over every page (the
// capture sheet, the chat pop-up, the comments sheet, the cook heads, the
// What's new and notification asks, the data cache).
//
// usePathname() re-renders its caller on every page change, in the same
// commit as the tap. These hosts are big (the capture sheet and the chat
// pop-up are 700 to 1,000 lines each), and most only need to know one thing:
// "did the page change" or "is this Home". So one leaf, <RouteNow />, reads
// the path once and keeps it here, and each host asks for only what it
// needs:
// - useRouteChange(fn): runs fn after a page change, with no render.
// - useRouteSelect(select): renders again only when select(path) changes.
// - currentPath(): the path at the call (redirects, crash reports).
import * as React from 'react';
import { usePathname } from 'expo-router';

let path: string | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Sets the path and tells every listener. RouteNow calls it; tests call it too. */
export function setRoutePath(next: string): void {
  if (next === path) return;
  path = next;
  listeners.forEach((l) => l());
}

/** The path as of the last page change, or null before the first one is known. */
export function currentPath(): string | null {
  return path;
}

/** Sets the first path, quietly: nobody has read the path yet. */
function seedRoutePath(first: string): void {
  if (path === null) path = first;
}

/** Tests only: forget the path. */
export function resetRoutePath(): void {
  path = null;
}

/**
 * The one usePathname() reader for the hosts above. Mount it once, high in
 * the root layout, ahead of them. It renders nothing.
 */
export function RouteNow(): null {
  const now = usePathname();
  // The first path is known before the hosts below render for the first time (they render after this leaf),
  // so a deep link into cook mode never shows the cook heads for a frame. Later changes tell listeners below.
  seedRoutePath(now);
  // Before paint, so a host that hides on a page (the cook heads in cook mode) never shows there for a frame.
  React.useLayoutEffect(() => setRoutePath(now), [now]);
  return null;
}

/**
 * Renders again only when `select(path)` changes. `select` must return a
 * value that compares with Object.is (a boolean, a string, an id).
 */
export function useRouteSelect<T>(select: (path: string | null) => T): T {
  const read = () => select(path);
  return React.useSyncExternalStore(subscribe, read, read);
}

/**
 * Runs `onChange(next, previous)` after each page change, with no render of
 * the caller. Not for the path the app opens on.
 *
 * It runs in RouteNow's layout effect, in the commit that changed the page,
 * before the caller's own effects of that commit: state the caller keeps in
 * refs may still be from its last render. Keep `onChange` safe to run on
 * that (closing what is already closed does nothing).
 */
export function useRouteChange(onChange: (next: string, previous: string | null) => void): void {
  const latest = React.useRef(onChange);
  React.useLayoutEffect(() => {
    latest.current = onChange;
  });
  React.useEffect(() => {
    let last = path;
    return subscribe(() => {
      if (path === null || path === last) return;
      const previous = last;
      last = path;
      latest.current(path, previous);
    });
  }, []);
}

/** Whether a path is Home. */
export function isHomePath(p: string | null): boolean {
  return p === '/home' || p === '/';
}
