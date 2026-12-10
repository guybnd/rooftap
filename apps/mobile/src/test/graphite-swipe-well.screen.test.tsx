// Graphite's swipe (HOUP-731, round 3 pick "lit well"). Springs jump to their
// end here, so these tests check what a let-go means under the mock's rules:
// past 96 px (or a quick flick past 40% of it) a finish flies the row out and
// then runs its move once; short of it nothing runs; a move that keeps the
// row runs and the row comes back. How it moves is filmed against the mock.
import * as React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { GRAPHITE_SWIPE } from '@homeup/core';
import { stubModule } from './stub-module';

const pans: Record<string, (event: unknown, success?: boolean) => void>[] = [];
vi.mock('react-native-gesture-handler', async () => {
  const { View } = await import('react-native');
  const build = (seen?: typeof pans) => {
    const made: Record<string, (event: unknown, success?: boolean) => void> = {};
    const proxy: Record<string, unknown> = new Proxy(
      {},
      {
        get(_t, key: string) {
          return (...args: unknown[]) => {
            if (key.startsWith('on') && typeof args[0] === 'function') {
              made[key] = args[0] as (event: unknown, success?: boolean) => void;
              if (seen && !seen.includes(made)) seen.push(made);
            }
            return proxy;
          };
        },
      }
    );
    return proxy;
  };
  return stubModule(
    {
      GestureHandlerRootView: View,
      GestureDetector: ({ children }: { children: React.ReactNode }) => <>{children}</>,
      Gesture: { Pan: () => build(pans), Tap: () => build(), LongPress: () => build(), Native: () => build(), Race: () => build(), Simultaneous: () => build(), Exclusive: () => build() },
    },
    { capitalised: 'chain' }
  );
});

const { SwipeActions, Text, ThemeProvider } = await import('@homeup/ui');

const CFG = { bg: 'bg-success/15', activeBg: 'bg-success', icon: <Text>icon</Text>, label: 'Go' };

beforeEach(() => {
  pans.length = 0;
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function TaskRow({ log, themeId = 'graphite' }: { log: string[]; themeId?: string }) {
  return (
    <ThemeProvider themeId={themeId as 'graphite'}>
      <SwipeActions
        onSwipeRight={() => log.push('right')}
        onSwipeLeft={() => log.push('left')}
        right={{ ...CFG, label: 'Done' }}
        left={{ ...CFG, label: 'Snooze' }}
        rightLine={[
          { label: 'Done', kind: 'done', onPress: () => log.push('done exit'), onPeel: () => log.push('done') },
          { label: 'Mine', kind: 'mine', onPress: () => log.push('mine') },
        ]}
        leftLine={[
          { label: 'Tomorrow', kind: 'tomorrow', onPress: () => log.push('tomorrow') },
          { label: 'Later', kind: 'more', onPress: () => log.push('later') },
        ]}
      >
        <Text>Bins out</Text>
      </SwipeActions>
    </ThemeProvider>
  );
}

const pull = async (px: number, velocityX = 0) => {
  const pan = pans[0];
  expect(pan?.onEnd).toBeTypeOf('function');
  await act(async () => {
    pan.onStart?.({ translationX: 0, velocityX: 0 });
    pan.onUpdate?.({ translationX: px, velocityX });
    pan.onEnd?.({ translationX: px, velocityX });
  });
};

const T = GRAPHITE_SWIPE.threshold;

describe("Graphite's lit well swipe (HOUP-731)", () => {
  it('flies a row pulled past the line to the right out, then marks it done once', async () => {
    const log: string[] = [];
    render(<TaskRow log={log} />);
    await pull(T + 1);
    // The row's own exit (onPress) does not run: the row has already flown.
    expect(log).toEqual(['done']);
    act(() => void vi.advanceTimersByTime(2000));
    expect(log).toEqual(['done']);
  });

  it("runs the left side's first move, the mock's Tomorrow", async () => {
    const log: string[] = [];
    render(<TaskRow log={log} />);
    await pull(-(T + 1));
    expect(log).toEqual(['tomorrow']);
  });

  it('runs nothing short of the line, also past the old 72 px one', async () => {
    const log: string[] = [];
    render(<TaskRow log={log} />);
    await pull(T - 1);
    await pull(-80);
    expect(log).toEqual([]);
  });

  it('takes a quick flick past part of the line', async () => {
    const log: string[] = [];
    render(<TaskRow log={log} />);
    await pull(T * GRAPHITE_SWIPE.flickPart + 2, GRAPHITE_SWIPE.flickPxS + 50);
    expect(log).toEqual(['done']);
    pans.length = 0;
    const slow: string[] = [];
    cleanup();
    render(<TaskRow log={slow} />);
    await pull(T * GRAPHITE_SWIPE.flickPart + 2, GRAPHITE_SWIPE.flickPxS - 50);
    expect(slow).toEqual([]);
  });

  it('runs nothing on a quick flick back toward the place', async () => {
    const log: string[] = [];
    render(<TaskRow log={log} />);
    await pull(T * GRAPHITE_SWIPE.flickPart + 2, -(GRAPHITE_SWIPE.flickPxS + 50));
    expect(log).toEqual([]);
  });

  it('takes no second pull on a row that flew out, so Done never runs twice', async () => {
    const log: string[] = [];
    render(<TaskRow log={log} />);
    await pull(T + 1);
    await pull(T + 1);
    act(() => void vi.advanceTimersByTime(1000));
    expect(log).toEqual(['done']);
  });

  it('shows the side\'s word in the well while pulled', async () => {
    const log: string[] = [];
    const view = render(<TaskRow log={log} />);
    await act(async () => {
      pans[0].onStart?.({ translationX: 0, velocityX: 0 });
      pans[0].onUpdate?.({ translationX: -(T + 4), velocityX: 0 });
    });
    expect(view.getByLabelText('Tomorrow')).toBeTruthy();
  });

  it('runs a move that keeps the row (no line) and does not fly it', async () => {
    const log: string[] = [];
    render(
      <ThemeProvider themeId="graphite">
        <SwipeActions onSwipeRight={() => log.push('directions')} right={{ ...CFG, label: 'Directions' }}>
          <Text>Dentist</Text>
        </SwipeActions>
      </ThemeProvider>
    );
    await pull(T + 1);
    expect(log).toEqual(['directions']);
  });

  it('keeps the old swipe under other themes', async () => {
    const log: string[] = [];
    render(<TaskRow log={log} themeId="ember-day" />);
    await pull(80);
    expect(log).toEqual(['done exit']);
  });
});
