// HOUP-719, Guy's picks "skel" A and "swap" A: a page with nothing saved
// shows the shared loading shape (a ghost Hero and list card) only after
// SKELETON.showAfterMs, and the content that replaces it lands the way a
// page arrives, also on a page whose own arrival is long over.
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { Text } from 'react-native';
import { SKELETON, isLightTheme, THEME_IDS } from '@homeup/core';
import { ArriveScope, ArriveView, SkeletonPage, ThemeProvider } from '@homeup/ui';

// Motion on: under reduced motion (the stub's default) the content never moves.
vi.mock('react-native-reanimated', async () => {
  const stub = (await import('./reanimated-stub')).reanimatedStub() as Record<string | symbol, unknown>;
  return new Proxy(stub, { get: (target, key) => (key === 'useReducedMotion' ? () => false : target[key]) });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function Page({ loading }: { loading: boolean }) {
  return (
    <ThemeProvider>
      <ArriveScope closed>
        {loading ? (
          <SkeletonPage />
        ) : (
          <ArriveView testID="block">
            <Text>Milk 2L</Text>
          </ArriveView>
        )}
      </ArriveScope>
    </ThemeProvider>
  );
}

describe('SkeletonPage', () => {
  it.each(THEME_IDS)('draws its bars in the words of %s, light on a dark theme', async (themeId) => {
    vi.useFakeTimers();
    const view = render(
      <ThemeProvider themeId={themeId}>
        <SkeletonPage />
      </ThemeProvider>,
    );
    await act(async () => vi.advanceTimersByTime(SKELETON.showAfterMs));
    const bars = [...view.getByLabelText('Loading').querySelectorAll<HTMLElement>('div')].map((el) => el.style.backgroundColor).filter((c) => c.startsWith('rgba('));
    expect(bars.length).toBeGreaterThan(0);
    const light = bars.every((c) => Number(c.match(/\d+/)![0]) > 128);
    expect(light).toBe(!isLightTheme(themeId));
  });

  it('shows nothing before the delay, then the ghost Hero and list', async () => {
    vi.useFakeTimers();
    const view = render(<Page loading />);
    expect(view.queryByLabelText('Loading')).toBeNull();
    await act(async () => vi.advanceTimersByTime(SKELETON.showAfterMs));
    expect(view.queryByLabelText('Loading')).not.toBeNull();
  });

  it('lands the content that replaces it on a page that is done arriving', async () => {
    // Without a loading shape, a block on a closed page just appears.
    const plain = render(<Page loading={false} />);
    expect(plain.getByTestId('block').style.opacity).toBe('');
    cleanup();
    vi.useFakeTimers();
    const view = render(<Page loading />);
    await act(async () => vi.advanceTimersByTime(SKELETON.showAfterMs));
    view.rerender(<Page loading={false} />);
    // It arrives: it starts clear and rises into place.
    expect(view.getByTestId('block').style.opacity).toBe('0');
  });

  it('does not move content that came before the shape showed', async () => {
    vi.useFakeTimers();
    const view = render(<Page loading />);
    await act(async () => vi.advanceTimersByTime(SKELETON.showAfterMs - 50));
    view.rerender(<Page loading={false} />);
    expect(view.getByTestId('block').style.opacity).toBe('');
  });

  it('closes again when an empty page replaced it, so a later row just appears', async () => {
    vi.useFakeTimers();
    function Later({ step }: { step: 0 | 1 | 2 }) {
      return (
        <ThemeProvider>
          <ArriveScope closed>
            {step === 0 ? <SkeletonPage /> : step === 1 ? <Text>Nothing here yet</Text> : (
              <ArriveView testID="block">
                <Text>Milk 2L</Text>
              </ArriveView>
            )}
          </ArriveScope>
        </ThemeProvider>
      );
    }
    const view = render(<Later step={0} />);
    await act(async () => vi.advanceTimersByTime(SKELETON.showAfterMs));
    view.rerender(<Later step={1} />);
    await act(async () => vi.advanceTimersByTime(60_000));
    view.rerender(<Later step={2} />);
    expect(view.getByTestId('block').style.opacity).toBe('');
  });
});
