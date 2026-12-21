// HOUP-964: the swipe lane's slots go back. A row takes a slot as the finger lands and gives it back
// once at rest; a slot that never comes back leaves every other row with no swipe once all are out.
// These drive the take, let-go and free in the orders a busy phone produces: a tap that ends before
// the JS side answered, a quick second touch, a row that goes away while it holds one.
import * as React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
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
const { SWIPE_SLOTS, TOUCH_PAN, dropSlot, freeSlot, takeSlot, useSwipeLane } = await import('@homeup/ui/src/components/swipe-lane');
type Lane = NonNullable<ReturnType<typeof useSwipeLane>>;

beforeEach(() => {
  pans.length = 0;
});
afterEach(cleanup);

const taker = (me: number) => ({ me, peels: 0, well: 0, rowW: 300, faceW: 0, faceH: 0 });

function withLane(): { lane: () => Lane; view: ReturnType<typeof render>; } {
  let got: Lane | null = null;
  const Probe = () => {
    got = useSwipeLane();
    return null;
  };
  const view = render(
    <ThemeProvider themeId="ember-day">
      <Probe />
      <SwipeActions onSwipeRight={() => {}} right={{ bg: 'bg-success/15', activeBg: 'bg-success', icon: <Text>i</Text>, label: 'Done' }}>
        <Text>Row</Text>
      </SwipeActions>
    </ThemeProvider>
  );
  return { lane: () => got!, view };
}

const owned = (lane: Lane) => lane.values.filter((v) => v.owner.value !== 0).length;

describe('swipe lane slots (HOUP-964)', () => {
  it('frees a slot taken and let go at rest, and not while the finger is still down', () => {
    const { lane } = withLane();
    const l = lane();
    const i = takeSlot(l.values, taker(901), TOUCH_PAN);
    const gen = l.values[i].gen.value;
    freeSlot(l, i, 901, gen);
    expect(l.values[i].owner.value).toBe(901);
    l.values[i].touch.value = 0;
    freeSlot(l, i, 901, gen);
    expect(l.values[i].owner.value).toBe(0);
  });

  it('keeps a slot a newer touch took: only that touch frees it', () => {
    const { lane } = withLane();
    const l = lane();
    const i = takeSlot(l.values, taker(902), TOUCH_PAN);
    const first = l.values[i].gen.value;
    l.values[i].touch.value = 0;
    expect(takeSlot(l.values, taker(902), TOUCH_PAN)).toBe(i);
    l.values[i].touch.value = 0;
    freeSlot(l, i, 902, first);
    expect(l.values[i].owner.value).toBe(902);
    freeSlot(l, i, 902, l.values[i].gen.value);
    expect(l.values[i].owner.value).toBe(0);
  });

  it('puts a moving slot back to rest when its row goes away', () => {
    const { lane } = withLane();
    const l = lane();
    const i = takeSlot(l.values, taker(903), TOUCH_PAN);
    l.values[i].fold.value = 40;
    l.values[i].chosen.value = 0;
    dropSlot(l, i, 903);
    expect(l.values[i].owner.value).toBe(0);
    expect(l.values[i].fold.value).toBe(0);
    expect(l.values[i].chosen.value).toBe(-1);
  });

  it('gives a touch nothing once every slot is out, and serves it again after one comes back', () => {
    const { lane } = withLane();
    const l = lane();
    for (let k = 0; k < SWIPE_SLOTS; k++) expect(takeSlot(l.values, taker(1000 + k), TOUCH_PAN)).toBeGreaterThanOrEqual(0);
    expect(takeSlot(l.values, taker(2000), TOUCH_PAN)).toBe(-1);
    dropSlot(l, 0, l.values[0].owner.value);
    expect(takeSlot(l.values, taker(2000), TOUCH_PAN)).toBe(0);
  });

  it('frees the slot of a tap that ended before the row redrew (take and let-go in one batch)', () => {
    const { lane } = withLane();
    const l = lane();
    act(() => {
      pans[0].onBegin?.({});
      pans[0].onFinalize?.({});
      // The lane's rest reaction, as it fires on the phone once the slot is at rest with the finger off.
      const i = l.values.findIndex((v) => v.owner.value !== 0);
      l.owners[i]?.rested(l.values[i].gen.value);
    });
    expect(owned(l)).toBe(0);
  });

  it('frees the slot of a row that goes away while it holds one', () => {
    const { lane, view } = withLane();
    const l = lane();
    act(() => void pans[0].onBegin?.({}));
    expect(owned(l)).toBe(1);
    view.unmount();
    expect(owned(l)).toBe(0);
  });
});
