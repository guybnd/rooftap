// Home stays mounted behind the other tabs. A tab switch to Home or away from
// it flips Home's focus, and a focus read in Home's body re-rendered the whole
// page in the tap's commit (Guy's Page switches numbers, Dec 20: 280 to 634 ms
// stalls on Home, and 286 ms on Groceries right after leaving Home). The read
// now lives in a leaf, so a focus change redraws only that leaf.
import { describe, expect, it, vi } from 'vitest';
import { act } from '@testing-library/react';
import { renderScreen } from './render-screen';

const focus = vi.hoisted(() => {
  let on = true;
  const subs = new Set<() => void>();
  return {
    get: () => on,
    set(next: boolean) {
      on = next;
      subs.forEach((s) => s());
    },
    subscribe(fn: () => void) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
  };
});

const marks = vi.hoisted(() => ({ home: 0 }));

vi.mock('@/lib/perf-log', () => ({
  perfMark: (label: string) => {
    if (label === 'home:render') marks.home++;
  },
  perfWatchJs: () => {},
}));

vi.mock('expo-router', async () => {
  const { stubModule: stub } = await import('./stub-module');
  const React = await import('react');
  return stub({
    useLocalSearchParams: () => ({}),
    useGlobalSearchParams: () => ({}),
    usePathname: () => '/home',
    useSegments: () => [],
    useFocusEffect: () => {},
    useIsFocused: () => React.useSyncExternalStore(focus.subscribe, focus.get),
    useNavigation: () => ({ setOptions: () => {}, addListener: () => () => {} }),
  });
});

describe('Home on a tab switch', () => {
  it('does not redraw its body when it gains or loses focus', async () => {
    const { default: Screen } = await import('../app/(tabs)/home/index');
    const r = await renderScreen(Screen, { modules: ['household'] });
    const before = marks.home;
    expect(before).toBeGreaterThan(0);
    await act(async () => focus.set(false));
    await act(async () => focus.set(true));
    expect(marks.home - before).toBe(0);
    r.unmount();
  });
});
