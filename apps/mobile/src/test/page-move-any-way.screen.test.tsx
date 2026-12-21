// HOUP-783: only a tap on the bar started the page move (Pop's sweep,
// Graphite's rise), so a page opened from More, a Home tile, search or Back
// snapped in. A page change now starts its own move as the old page leaves,
// the way the tab order goes. A screen that only comes over the tabs (a
// settings route) is not a page change: the page under it stays as it is.
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';

vi.mock('react-native-reanimated', async () => {
  const stub = (await import('./reanimated-stub')).reanimatedStub() as Record<string, unknown>;
  const { stubModule } = await import('./stub-module');
  return stubModule({ ...stub, useReducedMotion: () => false }, { capitalised: 'chain' });
});

afterEach(cleanup);

type Listener = () => void;
/** A tab navigator with two pages, as React Navigation tells each page about focus. */
function tabs() {
  const state = { index: 0, routes: [{ key: 'home' }, { key: 'costs' }] };
  const page = (key: string) => {
    const on: Record<string, Set<Listener>> = { focus: new Set(), blur: new Set(), transitionEnd: new Set(), state: new Set() };
    return {
      key,
      nav: {
        addListener: (type: 'focus' | 'blur' | 'transitionEnd' | 'state', fn: Listener) => {
          on[type].add(fn);
          return () => on[type].delete(fn);
        },
        isFocused: () => state.routes[state.index].key === key,
        getState: () => state,
      },
      emit: (type: 'focus' | 'blur') => on[type].forEach((fn) => fn()),
    };
  };
  return { state, home: page('home'), costs: page('costs') };
}

async function renderPages(themeId: 'pop-day' | 'graphite') {
  // Fresh modules: the sweep's clock is the app's, and must not carry over from another test.
  vi.resetModules();
  const { PopSweepContext, ThemeProvider } = await import('@homeup/ui');
  const { PopPageSweep, setSweepDirection } = await import('@/components/nav/pop-page-sweep');
  /** Reads, from inside the page, whether it is landing from a page change. */
  function Probe({ seen }: { seen: { landing: () => { dir: 1 | -1 } | null } }) {
    const sweep = React.useContext(PopSweepContext);
    seen.landing = () => sweep?.landing() ?? null;
    return null;
  }
  const t = tabs();
  const seen = { home: { landing: () => null }, costs: { landing: () => null } } as Record<'home' | 'costs', { landing: () => { dir: 1 | -1 } | null }>;
  render(
    <ThemeProvider themeId={themeId}>
      <PopPageSweep navigation={t.home.nav} routeKey="home">
        <Probe seen={seen.home} />
      </PopPageSweep>
      <PopPageSweep navigation={t.costs.nav} routeKey="costs">
        <Probe seen={seen.costs} />
      </PopPageSweep>
    </ThemeProvider>
  );
  return { t, seen, setSweepDirection };
}

const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 200))));

describe('a page opened without the bar still moves in (HOUP-783)', () => {
  for (const themeId of ['pop-day', 'graphite'] as const) {
    it(`lands Costs opened from More or a Home tile (${themeId})`, async () => {
      const { t, seen } = await renderPages(themeId);
      // The navigator changes page (no bar tap set a direction): blur, then focus, as React Navigation emits them.
      t.state.index = 1;
      act(() => {
        t.home.emit('blur');
        t.costs.emit('focus');
      });
      await settle();
      expect(seen.costs.landing()).toEqual(expect.objectContaining({ dir: 1 }));
    });
  }

  it('goes the other way when the page is back along the tab order', async () => {
    const { t, seen } = await renderPages('pop-day');
    t.state.index = 1;
    act(() => {
      t.home.emit('blur');
      t.costs.emit('focus');
    });
    await settle();
    t.state.index = 0;
    act(() => {
      t.costs.emit('blur');
      t.home.emit('focus');
    });
    await settle();
    expect(seen.home.landing()).toEqual(expect.objectContaining({ dir: -1 }));
  });

  it('does not move a page that a screen only came over', async () => {
    const { t, seen } = await renderPages('pop-day');
    // Settings opens over the tabs: Home blurs but stays the tab on screen.
    act(() => t.home.emit('blur'));
    act(() => t.home.emit('focus'));
    await settle();
    expect(seen.home.landing()).toBeNull();
  });

  it('moves a page back in that was covered when the tab changed under the cover', async () => {
    const { t, seen, setSweepDirection } = await renderPages('pop-day');
    // A task opens over the tabs: Home blurs, still the tab on screen.
    act(() => t.home.emit('blur'));
    await settle();
    // A bar tap to Costs closes it: the tabs change while covered, so Home hears no blur of its own.
    setSweepDirection(1);
    t.state.index = 1;
    act(() => t.costs.emit('focus'));
    await settle();
    // Back to Home from the bar.
    setSweepDirection(-1);
    t.state.index = 0;
    act(() => {
      t.costs.emit('blur');
      t.home.emit('focus');
    });
    await settle();
    expect(seen.home.landing()).toEqual(expect.objectContaining({ dir: -1 }));
  });
});
