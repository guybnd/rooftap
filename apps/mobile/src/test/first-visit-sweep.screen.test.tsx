// Under Pop's sweep and Graphite's rise the navigator's slide is never seen,
// but a first visit still waited for it (300 or 550 ms) before it mounted its
// page. Now the page mounts as soon as the page you left has set its stickers
// moving off, and its own stickers land once those are gone (DeferredScene,
// pop-page-sweep.tsx pageLeaving).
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
function page(key: string, state: { index: number; routes: { key: string }[] }) {
  const on: Record<string, Set<Listener>> = { focus: new Set(), blur: new Set(), transitionEnd: new Set(), state: new Set() };
  return {
    nav: {
      addListener: (type: 'focus' | 'blur' | 'transitionEnd' | 'state', fn: Listener) => {
        on[type].add(fn);
        return () => on[type].delete(fn);
      },
      isFocused: () => state.routes[state.index].key === key,
      getState: () => state,
    },
    emit: (type: 'focus' | 'blur' | 'transitionEnd') => on[type].forEach((fn) => fn()),
  };
}

const wait = (ms: number) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));

async function firstVisit(themeId: 'pop-day' | 'graphite' | 'ember-day', fromBar = true) {
  // Fresh modules: the sweep's clock and the app's opening are the app's, not the test file's.
  vi.resetModules();
  const { ThemeProvider } = await import('@homeup/ui');
  const { PopPageSweep, setSweepDirection } = await import('@/components/nav/pop-page-sweep');
  const { DeferredScene } = await import('@/components/nav/deferred-scene');
  const state = { index: 0, routes: [{ key: 'home' }, { key: 'costs' }] };
  const home = page('home', state);
  const costs = page('costs', state);
  const scene = (p: typeof home, key: string, label: string) => (
    <DeferredScene navigation={p.nav}>
      <PopPageSweep navigation={p.nav} routeKey={key}>
        <Text>{label}</Text>
      </PopPageSweep>
    </DeferredScene>
  );
  const view = render(<ThemeProvider themeId={themeId}>{scene(home, 'home', 'home page')}</ThemeProvider>);
  // The bar's tap starts the sweep's clock; any other way (More, a Home tile) gets one from the old page's leave.
  if (fromBar) setSweepDirection(1);
  state.index = 1;
  view.rerender(
    <ThemeProvider themeId={themeId}>
      {scene(home, 'home', 'home page')}
      {scene(costs, 'costs', 'costs page')}
    </ThemeProvider>
  );
  act(() => {
    home.emit('blur');
    costs.emit('focus');
  });
  return { view, costs };
}

describe('a first visit under a theme page move', () => {
  for (const themeId of ['pop-day', 'graphite'] as const) {
    it(`mounts once the old page has left, before the slide ends (${themeId})`, async () => {
      const { view } = await firstVisit(themeId);
      expect(view.queryByText('costs page')).toBeNull();
      // The old page's leave answers within a few frames (it measures its stickers); the slide is 300 ms or more.
      await wait(200);
      expect(view.queryByText('costs page')).not.toBeNull();
    });
  }

  it('mounts early when the page was opened from More, not the bar (pop-day)', async () => {
    const { view } = await firstVisit('pop-day', false);
    await wait(200);
    expect(view.queryByText('costs page')).not.toBeNull();
  });

  it('still waits for the slide under a plain shift, where the slide is the move', async () => {
    const { view, costs } = await firstVisit('ember-day');
    await wait(200);
    expect(view.queryByText('costs page')).toBeNull();
    act(() => costs.emit('transitionEnd'));
    expect(view.queryByText('costs page')).not.toBeNull();
  });
});
