// Graphite with the Plain animation choice (HOUP-733): a page's first visit
// comes on whole, and a group card's slices share one edge light. Animations
// jump to their end here, so these tests count what is set going; how it
// looks is checked on the emulator.
import * as React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { GRAPHITE_GLOW, resetNavSpeedForTests, setNavSpeed } from '@homeup/core';

const delays = vi.hoisted(() => [] as number[]);
vi.mock('react-native-reanimated', async () => {
  const stub = (await import('./reanimated-stub')).reanimatedStub() as Record<string, unknown>;
  const { stubModule } = await import('./stub-module');
  return stubModule(
    {
      ...stub,
      useReducedMotion: () => false,
      withDelay: (ms: number, v: unknown) => {
        delays.push(ms);
        return v;
      },
    },
    { capitalised: 'chain' }
  );
});

const { ArriveView, GroupCardSlice, Text, ThemeProvider } = await import('@homeup/ui');
const { DeferredScene } = await import('@/components/nav/deferred-scene');

type ThemeId = React.ComponentProps<typeof ThemeProvider>['themeId'];
const navigation = { addListener: () => () => {} };

beforeEach(() => {
  vi.useFakeTimers();
  delays.length = 0;
});
afterEach(() => {
  cleanup();
  resetNavSpeedForTests();
  vi.useRealTimers();
});

/** A section's first visit, once its slide has landed. The app has already opened on another page. */
function firstVisit(themeId: ThemeId) {
  const page = (name: string) => (
    <ThemeProvider themeId={themeId}>
      <DeferredScene navigation={navigation}>
        <ArriveView>
          <Text>{name}</Text>
        </ArriveView>
      </DeferredScene>
    </ThemeProvider>
  );
  render(page('opened on')).unmount();
  delays.length = 0;
  const view = render(page('13 to buy'));
  act(() => void vi.advanceTimersByTime(2000));
  expect(view.getByText('13 to buy')).toBeTruthy();
}

describe('a first visit with the Plain animation choice', () => {
  it('has no cascade on Graphite, so the Hero number does not come on alone', () => {
    setNavSpeed('plain');
    firstVisit('graphite');
    expect(delays).toEqual([]);
  });

  it('keeps the cascade on Hearth', () => {
    setNavSpeed('plain');
    firstVisit('ember-night');
    expect(delays).toHaveLength(1);
  });
});

describe("a group card's edge light", () => {
  /** A card of `n` slices: the head, the rows, and the one that closes it. */
  const card = (n: number) => (
    <ThemeProvider themeId="graphite">
      {Array.from({ length: n }, (_, i) => (
        <GroupCardSlice key={i} testID={`s${i}`} group="produce" index={i} pos={n === 1 ? 'only' : i === 0 ? 'first' : i === n - 1 ? 'last' : 'middle'} sectionId="groceries" />
      ))}
    </ThemeProvider>
  );
  /** react-native-web keeps onLayout on the node; jsdom has no layout to call it with. */
  const measure = (view: ReturnType<typeof render>, i: number, height = 30) =>
    act(() => {
      vi.advanceTimersByTime(300);
      (view.getByTestId(`s${i}`) as unknown as { __reactLayoutHandler: (e: object) => void }).__reactLayoutHandler({ nativeEvent: { layout: { x: 0, y: 0, width: 300, height } } });
    });
  const once = [GRAPHITE_GLOW.igniteMs];

  it('waits for every slice it reaches, then is set going once for them all', () => {
    const view = render(card(3));
    measure(view, 0);
    measure(view, 1);
    // Lit now, the head would show its light with a hard edge above the slices that have none yet.
    expect(delays).toEqual([]);
    // The card ends here, short of the light's reach: it is whole.
    measure(view, 2);
    expect(delays).toEqual(once);
    measure(view, 1, 44);
    expect(delays).toEqual(once);
  });

  it('does not wait for rows below its reach', () => {
    const view = render(card(9));
    for (const i of [0, 1]) measure(view, i, 60);
    expect(delays).toEqual([]);
    measure(view, 2, 60);
    expect(delays).toEqual(once);
  });

  it('comes on again for a card that was folded and then drawn again', () => {
    const view = render(card(2));
    measure(view, 0);
    measure(view, 1);
    view.rerender(card(1));
    measure(view, 0);
    view.unmount();
    delays.length = 0;
    const again = render(card(1));
    measure(again, 0);
    expect(delays).toEqual(once);
  });

  it('waits for the rows of a card that was folded and comes back open', () => {
    const view = render(card(1));
    measure(view, 0);
    view.unmount();
    delays.length = 0;
    const open = render(card(3));
    measure(open, 0);
    expect(delays).toEqual([]);
    measure(open, 1);
    measure(open, 2);
    expect(delays).toEqual(once);
  });
});
