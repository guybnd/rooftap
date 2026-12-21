// A theme change made on a screen over the tabs (Settings > Appearance) must
// not lose that Home was only covered: back on Home, it shows as it was. The
// page move's state was kept per theme, so Home came back hidden and waited for
// a landing that never came (Pixel tap test, Dec 20 2026: blank for seconds
// after Graphite back to Pop).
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

describe('a live theme change while Home is covered', () => {
  it('shows Home as it was when the screen over it closes', async () => {
    vi.resetModules();
    const { ThemeProvider } = await import('@homeup/ui');
    const { PopPageSweep, setSweepDirection } = await import('@/components/nav/pop-page-sweep');
    const state = { index: 0, routes: [{ key: 'home' }, { key: 'costs' }] };
    const on: Record<string, Set<Listener>> = { focus: new Set(), blur: new Set(), transitionEnd: new Set(), state: new Set() };
    const nav = {
      addListener: (type: 'focus' | 'blur' | 'transitionEnd' | 'state', fn: Listener) => {
        on[type].add(fn);
        return () => on[type].delete(fn);
      },
      isFocused: () => true,
      getState: () => state,
    };
    const emit = (type: 'focus' | 'blur') => act(() => on[type].forEach((fn) => fn()));
    const tree = (themeId: string, n: number) => (
      <ThemeProvider themeId={themeId as never}>
        <PopPageSweep navigation={nav} routeKey="home">
          <Text>{`home page ${n}`}</Text>
        </PopPageSweep>
      </ThemeProvider>
    );
    // An earlier bar tap left a clock behind.
    setSweepDirection(1);
    const view = render(tree('graphite', 0));
    // Settings opens over the tabs: Home hears a blur while it is still the tab on screen.
    emit('blur');
    view.rerender(tree('pop-day', 1));
    // Settings closes.
    emit('focus');
    view.rerender(tree('pop-day', 2));
    const opacity = (el: HTMLElement | null): string | null => {
      for (let e = el; e; e = e.parentElement) if (e.style?.opacity !== '') return e.style.opacity;
      return null;
    };
    expect(opacity(view.getByText('home page 2'))).toBe('1');
  });
});
