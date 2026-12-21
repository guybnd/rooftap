// HOUP-1011: from a screen over the tabs, a route to a tab page (the bar, search, a link) took the screen
// away on the stack's own exit, which on Android fades it over the tab page while that page runs its own
// move: two pages at once. The screen now hides its own content (CoverScreen, on the UI thread) before the
// stack is asked to take it away, and the tab group itself never hides.
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { Text } from 'react-native';

vi.mock('react-native-reanimated', async () => {
  const stub = (await import('./reanimated-stub')).reanimatedStub() as Record<string, unknown>;
  const { stubModule } = await import('./stub-module');
  return stubModule({ ...stub, useReducedMotion: () => false }, { capitalised: 'chain' });
});

type Layout = (p: { route: { name: string }; children: React.ReactElement }) => React.ReactElement;
const seen: { layout: Layout | null; dismissed: { href: string; settingsOpacity: string | null }[]; pushed: string[]; here: string } = {
  layout: null,
  dismissed: [],
  pushed: [],
  here: 'settings/index',
};
let readSettings: () => string | null = () => null;

vi.mock('expo-router', () => ({
  Stack: ({ screenLayout }: { screenLayout: Layout }) => {
    seen.layout = screenLayout;
    return null;
  },
  useRouter: () => ({
    dismissTo: (href: string) => seen.dismissed.push({ href, settingsOpacity: readSettings() }),
    navigate: (href: string) => seen.pushed.push(`navigate ${href}`),
    push: (href: string) => seen.pushed.push(`push ${href}`),
  }),
  useNavigationContainerRef: () => ({ isReady: () => true, getCurrentRoute: () => ({ name: seen.here }) }),
}));

afterEach(cleanup);

async function setup() {
  const { RootStack, TABS_ROUTE } = await import('@/components/nav/root-stack');
  const { useOpenRoute } = await import('@/lib/tab-routes');
  let open: (href: string) => void = () => {};
  function Opener() {
    open = useOpenRoute();
    return null;
  }
  render(<RootStack />);
  const Layout = seen.layout!;
  let n = 0;
  const tree = () => (
    <>
      <Layout route={{ name: TABS_ROUTE }}>
        <Text>{`tabs ${n}`}</Text>
      </Layout>
      <Layout route={{ name: 'settings/index' }}>
        <Text>{`settings ${n}`}</Text>
      </Layout>
      <Opener />
    </>
  );
  const view = render(tree());
  const opacity = (name: 'tabs' | 'settings'): string | null => {
    view.rerender(tree());
    for (let e: HTMLElement | null = view.getByText(`${name} ${n}`); e; e = e.parentElement) {
      if (e.style?.opacity !== '') return e.style.opacity;
    }
    return null;
  };
  readSettings = () => opacity('settings');
  const next = () => {
    n++;
  };
  return { open: (href: string) => open(href), opacity, next };
}

const frame = () => act(async () => void (await new Promise((r) => setTimeout(r, 50))));

describe('the root stack and a route that leaves a screen over the tabs', () => {
  it('hides the screen over the tabs before the stack takes it away, and never the tabs', async () => {
    const { open, opacity } = await setup();
    expect(opacity('settings')).toBe('1');
    act(() => open('/groceries'));
    // Hidden at once, while the pop waits a frame for the hide to be on screen.
    expect(opacity('settings')).toBe('0');
    expect(seen.dismissed).toEqual([]);
    await frame();
    expect(seen.dismissed).toEqual([{ href: '/groceries', settingsOpacity: '0' }]);
    expect(opacity('tabs')).toBe('1');
  });

  it('leaves routes inside the tabs and pushes alone', async () => {
    const { open, opacity } = await setup();
    seen.here = 'home/index';
    seen.pushed = [];
    act(() => open('/groceries'));
    act(() => open('/settings'));
    await frame();
    expect(seen.pushed).toEqual(['navigate /groceries', 'push /settings']);
    expect(opacity('settings')).toBe('1');
  });
});
