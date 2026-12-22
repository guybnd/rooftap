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

const { SwipeActions, Text, ThemeProvider, RowHost, rowReach, rowSliceCorners, touchLayersByName } = await import('@homeup/ui');
const { View } = await import('react-native');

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
    // HOUP-1031: the well is a touch layer: none at rest, mounted once the row is pulled.
    expect(touchLayersByName()['swipe-well']).toBeUndefined();
    await act(async () => {
      pans[0].onStart?.({ translationX: 0, velocityX: 0 });
      pans[0].onUpdate?.({ translationX: -(T + 4), velocityX: 0 });
    });
    expect(view.getByLabelText('Tomorrow')).toBeTruthy();
    expect(touchLayersByName()['swipe-well']).toBe(1);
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

describe("the well fills its row's place in a card with side room (Guy, Dec 10: the fill didn't match the row)", () => {
  const hold = async (px: number) => {
    await act(async () => {
      pans[0].onStart?.({ translationX: 0, velocityX: 0 });
      pans[0].onUpdate?.({ translationX: px, velocityX: 0 });
    });
  };

  // A card 360 wide at x 0 with 14 px side room: the row is 332 wide at x 14 (Home's day card).
  const placeOnScreen = () =>
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const host = this.getAttribute('data-testid') === 'row-host';
      return { x: host ? 0 : 14, left: host ? 0 : 14, y: 0, top: 0, width: host ? 360 : 332, height: 60, right: host ? 360 : 346, bottom: 60, toJSON: () => ({}) } as DOMRect;
    });

  it('reaches out to its card edges, square, inside a card that clips', async () => {
    const spy = placeOnScreen();
    const view = render(
      <View style={{ paddingHorizontal: 14 }}>
        <RowHost>
          <TaskRow log={[]} />
        </RowHost>
      </View>
    );
    await act(async () => vi.advanceTimersByTime(50));
    await hold(-40);
    const well = view.getByLabelText('Tomorrow');
    expect(getComputedStyle(well).borderTopLeftRadius).toBe('0px');
    // The row's box takes its place's whole width (the card's side room) and clips there; the well fills it.
    const root = (well.parentElement as HTMLElement).parentElement as HTMLElement;
    expect(getComputedStyle(root).marginLeft).toBe('-14px');
    expect(getComputedStyle(root).paddingRight).toBe('14px');
    expect(getComputedStyle(root).overflowX || getComputedStyle(root).overflow).toBe('hidden');
    spy.mockRestore();
  });

  it('wears the corners of its slice in a group', () => {
    expect(rowSliceCorners('first', 10.5)).toEqual({ tl: 10.5, tr: 10.5, br: 0, bl: 0 });
    expect(rowSliceCorners('middle', 10.5)).toEqual({ tl: 0, tr: 0, br: 0, bl: 0 });
    expect(rowSliceCorners('only', 24)).toEqual({ tl: 24, tr: 24, br: 24, bl: 24 });
    expect(rowReach({ x: 0, width: 360 }, { x: 14, width: 332 })).toEqual({ left: 14, right: 14 });
  });

  it('keeps its own corners in a row with no side room', async () => {
    const view = render(<TaskRow log={[]} />);
    await hold(-40);
    const well = view.getByLabelText('Tomorrow');
    expect(getComputedStyle(well).borderTopLeftRadius).toBe(`${GRAPHITE_SWIPE.well.radius}px`);
    expect(getComputedStyle(well.parentElement as HTMLElement).left).toBe('0px');
  });
});
