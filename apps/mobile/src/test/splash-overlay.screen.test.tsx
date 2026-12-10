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

const { AnimatedSplashOverlay } = await import('@/components/animated-icon');

beforeEach(() => {
  vi.useFakeTimers();
  hideAsync.mockClear();
  shown.onDisplay = undefined;
  shown.mounts = 0;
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
    await act(async () => void vi.advanceTimersByTime(2000));
    expect(view.container.innerHTML).toBe('');
  });
});
