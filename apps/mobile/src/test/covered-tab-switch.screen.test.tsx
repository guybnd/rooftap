// HOUP-1011: a tap on the bar while a screen covers the tabs (Settings, a
// detail page) switches the tab under the cover. The page that was under the
// cover heard its blur when the screen came over it, so it heard nothing when
// the tab changed: it stayed shown through the switch and was drawn on top of,
// or under, the page that landed (Settings to Groceries on a Pixel, Dec 21
// 2026). Every tab page sits in PopPageSweep ((tabs)/_layout.tsx Scene), so
// the page now hides itself when its navigator moves to another tab while it
// is covered, whichever screen covered it and whichever way the switch came.
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { Text } from 'react-native';

vi.mock('react-native-reanimated', async () => {
  const stub = (await import('./reanimated-stub')).reanimatedStub() as Record<string, unknown>;
  const { stubModule } = await import('./stub-module');
  return stubModule({ ...stub, useReducedMotion: () => false }, { capitalised: 'chain' });
});

afterEach(cleanup);

type Listener = () => void;
type Event = 'focus' | 'blur' | 'transitionEnd' | 'state';

/** A tab navigator with two pages, telling each page what React Navigation tells it. */
function tabs() {
  const state = { index: 0, routes: [{ key: 'home' }, { key: 'groceries' }] };
  const page = (key: string) => {
    const on: Record<Event, Set<Listener>> = { focus: new Set(), blur: new Set(), transitionEnd: new Set(), state: new Set() };
    return {
      nav: {
        addListener: (type: Event, fn: Listener) => {
          on[type].add(fn);
          return () => on[type].delete(fn);
        },
        isFocused: () => state.routes[state.index].key === key,
        getState: () => state,
      },
      emit: (type: Event) => on[type].forEach((fn) => fn()),
    };
  };
  return { state, home: page('home'), groceries: page('groceries') };
}

async function renderPages() {
  // Fresh modules: the sweep's clock is the app's, and must not carry over from another test.
  vi.resetModules();
  const { ThemeProvider } = await import('@homeup/ui');
  const { PopPageSweep, setSweepDirection } = await import('@/components/nav/pop-page-sweep');
  const t = tabs();
  const tree = (n: number) => (
    <ThemeProvider themeId="pop-day">
      <PopPageSweep navigation={t.home.nav} routeKey="home">
        <Text>{`home ${n}`}</Text>
      </PopPageSweep>
      <PopPageSweep navigation={t.groceries.nav} routeKey="groceries">
        <Text>{`groceries ${n}`}</Text>
      </PopPageSweep>
    </ThemeProvider>
  );
  let n = 0;
  const view = render(tree(n));
  /** Draws the pages again and reads the opacity each one is drawn with. */
  const look = (page: 'home' | 'groceries'): string | null => {
    view.rerender(tree(++n));
    for (let e: HTMLElement | null = view.getByText(`${page} ${n}`); e; e = e.parentElement) {
      if (e.style?.opacity !== '') return e.style.opacity;
    }
    return null;
  };
  return { t, look, setSweepDirection };
}

const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 200))));

/** The tab navigator switches: focus and blur first, then every page hears the new state (useNavigationBuilder's order). */
function switchTo(t: ReturnType<typeof tabs>, index: number, events: Partial<Record<'home' | 'groceries', 'focus' | 'blur'>>) {
  t.state.index = index;
  act(() => {
    if (events.home) t.home.emit(events.home);
    if (events.groceries) t.groceries.emit(events.groceries);
    t.home.emit('state');
    t.groceries.emit('state');
  });
}

describe('a bar tap while a screen covers the tabs (HOUP-1011)', () => {
  it('hides the page that was under the cover, so two pages never show at once', async () => {
    const { t, look, setSweepDirection } = await renderPages();
    // Settings opens over the tabs: Home blurs while it is still the tab.
    act(() => t.home.emit('blur'));
    await settle();
    expect(look('home')).toBe('1');
    // A tap on Groceries in the bar: Settings goes, the tab under it changes. Home hears no blur of its own.
    setSweepDirection(1);
    switchTo(t, 1, { groceries: 'focus' });
    expect(look('home')).toBe('0');
    await settle();
    expect(look('home')).toBe('0');
    expect(look('groceries')).toBe('1');
  });

  it('keeps the page under a screen that only came over it', async () => {
    const { t, look } = await renderPages();
    act(() => t.home.emit('blur'));
    // Some state change in the tabs that leaves Home the tab (a param, a warm-up).
    switchTo(t, 0, {});
    expect(look('home')).toBe('1');
    // Back from Settings: Home is just there.
    act(() => t.home.emit('focus'));
    await settle();
    expect(look('home')).toBe('1');
  });

  it('brings the hidden page back with a move when the bar goes back to it', async () => {
    const { t, look, setSweepDirection } = await renderPages();
    act(() => t.home.emit('blur'));
    await settle();
    setSweepDirection(1);
    switchTo(t, 1, { groceries: 'focus' });
    await settle();
    setSweepDirection(-1);
    switchTo(t, 0, { groceries: 'blur', home: 'focus' });
    await settle();
    expect(look('home')).toBe('1');
  });
});

describe('a route that takes the cover away, told ahead (HOUP-1011)', () => {
  it('hides the page under the cover before the cover goes, and starts a page change', async () => {
    const { t, look } = await renderPages();
    const { leaveCover } = await import('@/components/nav/cover-pages');
    const sweep = await import('@/components/nav/pop-page-sweep');
    act(() => t.home.emit('blur'));
    await settle();
    // No page change was under way (the bar sets none from Settings).
    expect(sweep.pageLeaving()).toBeNull();
    act(() => leaveCover((name) => name === 'groceries'));
    expect(look('home')).toBe('0');
    expect(sweep.pageLeaving()).not.toBeNull();
    // Then the cover goes and the tab changes: Groceries lands, Home stays gone.
    switchTo(t, 1, { groceries: 'focus' });
    await settle();
    expect(look('home')).toBe('0');
    expect(look('groceries')).toBe('1');
  });

  it('lands the page under the cover with a move when the route goes to that same page', async () => {
    const { t, look } = await renderPages();
    const { leaveCover } = await import('@/components/nav/cover-pages');
    act(() => t.home.emit('blur'));
    await settle();
    act(() => leaveCover((name) => name === 'home'));
    expect(look('home')).toBe('0');
    // The cover goes: Home is the tab again and lands on the clock leaveCover started.
    act(() => t.home.emit('focus'));
    await settle();
    expect(look('home')).toBe('1');
  });
});
