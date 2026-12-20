// The launch logo overlay (HOUP-763): the native splash hands over only once
// the overlay's logo is drawn, and the one overlay then goes. Before, the
// splash went on the overlay's first layout while its logo was still loading
// (seconds of black on a slow start), and a second overlay brought the logo
// back over the app.
import * as React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';

const hideAsync = vi.hoisted(() => vi.fn(() => Promise.resolve()));
const shown = vi.hoisted(() => ({ onDisplay: undefined as undefined | (() => void), mounts: 0 }));
vi.mock('expo-splash-screen', () => ({ hideAsync, preventAutoHideAsync: vi.fn() }));
vi.mock('expo-image', () => ({
  Image: (props: { onDisplay?: () => void }) => {
    React.useEffect(() => {
      shown.mounts += 1;
    }, []);
    shown.onDisplay = props.onDisplay;
    return null;
  },
}));
vi.mock('react-native-reanimated', async () => {
  const stub = (await import('./reanimated-stub')).reanimatedStub() as Record<string, unknown>;
  const { stubModule } = await import('./stub-module');
  return stubModule(stub, { capitalised: 'chain' });
});

vi.mock('@/components/splash-icon', () => ({ SPLASH_ICON: 1 }));
const route = vi.hoisted(() => ({ path: '/home' }));
vi.mock('@/lib/route-now', () => ({
  isHomePath: (p: string | null) => p === '/home' || p === '/',
  useRouteSelect: <T,>(select: (p: string | null) => T) => select(route.path),
}));

const { AnimatedSplashOverlay } = await import('@/components/animated-icon');
const { markLaunchReady, resetLaunchReady } = await import('@/lib/launch-ready');

beforeEach(() => {
  vi.useFakeTimers();
  hideAsync.mockClear();
  shown.onDisplay = undefined;
  shown.mounts = 0;
  route.path = '/home';
  resetLaunchReady();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('AnimatedSplashOverlay (HOUP-763)', () => {
  it('keeps the native splash until the logo is drawn, with one overlay throughout', async () => {
    render(<AnimatedSplashOverlay />);
    act(() => void vi.advanceTimersByTime(1000));
    expect(hideAsync).not.toHaveBeenCalled();
    await act(async () => shown.onDisplay?.());
    expect(hideAsync).toHaveBeenCalledTimes(1);
    await act(async () => shown.onDisplay?.());
    expect(hideAsync).toHaveBeenCalledTimes(1);
    expect(shown.mounts).toBe(1);
  });

  it('hands over anyway if the logo never reports it is drawn, and the overlay goes', async () => {
    const view = render(<AnimatedSplashOverlay />);
    await act(async () => void vi.advanceTimersByTime(4000));
    expect(hideAsync).toHaveBeenCalledTimes(1);
    // Home never said it drew either: the overlay still goes after its wait for the page.
    await act(async () => void vi.advanceTimersByTime(5000));
    expect(view.container.innerHTML).toBe('');
  });

  it('keeps the logo up until Home has drawn, then lets go', async () => {
    const view = render(<AnimatedSplashOverlay />);
    await act(async () => shown.onDisplay?.());
    expect(hideAsync).toHaveBeenCalledTimes(1);
    await act(async () => void vi.advanceTimersByTime(2000));
    expect(view.container.innerHTML).not.toBe('');
    await act(async () => markLaunchReady());
    await act(async () => void vi.advanceTimersByTime(2000));
    expect(view.container.innerHTML).toBe('');
  });

  it('does not wait on a first page other than Home', async () => {
    route.path = '/login';
    const view = render(<AnimatedSplashOverlay />);
    await act(async () => shown.onDisplay?.());
    await act(async () => void vi.advanceTimersByTime(1000));
    expect(view.container.innerHTML).toBe('');
  });

  it('lets go anyway when Home never draws', async () => {
    const view = render(<AnimatedSplashOverlay />);
    await act(async () => shown.onDisplay?.());
    await act(async () => void vi.advanceTimersByTime(2500));
    expect(view.container.innerHTML).not.toBe('');
    await act(async () => void vi.advanceTimersByTime(2000));
    expect(view.container.innerHTML).toBe('');
  });
});
