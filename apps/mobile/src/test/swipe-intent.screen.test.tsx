// A row's swipe runs its action only on a clear, finished pull past the shared line (HOUP-1163).
// The plain themes' row, and the pan's own limits, which are what keep a slanted scroll a scroll.
// Pop and Graphite: pop-peel.screen.test.tsx, graphite-swipe-well.screen.test.tsx.
import * as React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { SWIPE_INTENT } from '@homeup/core';
import { stubModule } from './stub-module';

type Made = Record<string, unknown[]>;
const pans: Made[] = [];
vi.mock('react-native-gesture-handler', async () => {
  const { View } = await import('react-native');
  const build = (seen?: Made[]) => {
    const made: Made = {};
    seen?.push(made);
    const proxy: Record<string, unknown> = new Proxy({}, { get: (_t, key: string) => (...args: unknown[]) => ((made[key] = args), proxy) });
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

afterEach(cleanup);
beforeEach(() => void (pans.length = 0));

const cfg = { bg: '', activeBg: '', icon: null, label: 'Act' };
const draw = (log: string[]) =>
  render(
    <ThemeProvider themeId="ember-day">
      <SwipeActions onSwipeRight={() => log.push('done')} onSwipeLeft={() => log.push('snooze')} right={cfg} left={cfg}>
        <Text>Row</Text>
      </SwipeActions>
    </ThemeProvider>
  );
const pull = (px: number, success = true) =>
  act(async () => {
    const call = (name: string, ...args: unknown[]) => (pans[0][name]?.[0] as ((...a: unknown[]) => void) | undefined)?.(...args);
    call('onStart', { translationX: 0, velocityX: 0 });
    call('onUpdate', { translationX: px, velocityX: 0 });
    call('onEnd', { translationX: px, velocityX: 0 }, success);
  });

describe('a swipe is meant (HOUP-1163)', () => {
  it('takes only a drag that goes sideways before it goes up or down', () => {
    draw([]);
    const [, startX] = pans[0].activeOffsetX[0] as number[];
    const [, driftY] = pans[0].failOffsetY[0] as number[];
    expect(startX).toBe(SWIPE_INTENT.startPx);
    expect(driftY).toBe(SWIPE_INTENT.driftPx);
    expect(driftY).toBeLessThan(startX);
  });

  it('runs past the line, not before it', async () => {
    const log: string[] = [];
    draw(log);
    await pull(SWIPE_INTENT.armPx - 1);
    await pull(-(SWIPE_INTENT.armPx - 1));
    expect(log).toEqual([]);
    await pull(SWIPE_INTENT.armPx);
    await pull(-SWIPE_INTENT.armPx);
    expect(log).toEqual(['done', 'snooze']);
  });

  it('runs nothing when the system takes the touch away', async () => {
    const log: string[] = [];
    draw(log);
    await pull(SWIPE_INTENT.armPx + 40, false);
    await pull(-(SWIPE_INTENT.armPx + 40), false);
    expect(log).toEqual([]);
  });
});
