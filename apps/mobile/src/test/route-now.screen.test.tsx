// The hosts that stay mounted over every page (capture sheet, chat pop-up,
// comments sheet, cook heads, What's new, the notification ask, the data
// cache) hear about a page change from one RouteNow leaf, and render again
// only when what they asked for changes, not on every tap (lib/route-now.ts).
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';

let pathname = '/home';
vi.mock('expo-router', () => ({ usePathname: () => pathname }));

const { RouteNow, currentPath, isHomePath, resetRoutePath, setRoutePath, useRouteChange, useRouteSelect } = await import('../lib/route-now');

afterEach(() => {
  cleanup();
  resetRoutePath();
  pathname = '/home';
});

const rendered = vi.fn();
function OnHome() {
  const onHome = useRouteSelect(isHomePath);
  rendered();
  return <span data-testid="home">{String(onHome)}</span>;
}

function Changes({ seen }: { seen: [string, string | null][] }) {
  useRouteChange((next, previous) => seen.push([next, previous]));
  return null;
}

describe('route-now', () => {
  it('RouteNow keeps the path, and a select renders again only when its value changes', () => {
    const view = render(
      <>
        <RouteNow />
        <OnHome />
      </>
    );
    expect(currentPath()).toBe('/home');
    expect(view.getByTestId('home').textContent).toBe('true');
    const afterOpen = rendered.mock.calls.length;

    act(() => setRoutePath('/tasks'));
    expect(view.getByTestId('home').textContent).toBe('false');
    expect(rendered.mock.calls.length).toBe(afterOpen + 1);

    // Tasks to Groceries: still not Home, so no render.
    act(() => setRoutePath('/groceries'));
    act(() => setRoutePath('/costs'));
    expect(rendered.mock.calls.length).toBe(afterOpen + 1);
    expect(currentPath()).toBe('/costs');

    act(() => setRoutePath('/home'));
    expect(view.getByTestId('home').textContent).toBe('true');
    expect(rendered.mock.calls.length).toBe(afterOpen + 2);
  });

  it('a change listener hears each page change after the first path, with the one before', () => {
    const seen: [string, string | null][] = [];
    render(
      <>
        <RouteNow />
        <Changes seen={seen} />
      </>
    );
    expect(seen).toEqual([]);
    act(() => setRoutePath('/tasks'));
    act(() => setRoutePath('/tasks'));
    act(() => setRoutePath('/costs'));
    expect(seen).toEqual([
      ['/tasks', '/home'],
      ['/costs', '/tasks'],
    ]);
  });

  it('a host below RouteNow reads the first path on its first render (no frame with no path)', () => {
    pathname = '/recipes/cook/1';
    const first: (string | null)[] = [];
    function Reader() {
      const p = useRouteSelect((x) => x);
      first.push(p);
      return null;
    }
    render(
      <>
        <RouteNow />
        <Reader />
      </>
    );
    expect(first[0]).toBe('/recipes/cook/1');
  });

  it('RouteNow follows usePathname', () => {
    const view = render(<RouteNow />);
    pathname = '/recipes';
    view.rerender(<RouteNow />);
    expect(currentPath()).toBe('/recipes');
  });
});
