// HOUP-956 (Guy's pick, Dec 20 2026: "Skip it on a cold start"): the page the
// app opens on draws whole, with no arrive cascade. A later first visit keeps
// its cascade. Animations jump to their end here, so the test counts the
// delayed starts the cascade sets going.
import * as React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';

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

const { ArriveView, Text, ThemeProvider } = await import('@homeup/ui');
const { DeferredScene } = await import('@/components/nav/deferred-scene');

const navigation = { addListener: () => () => {} };

const page = (name: string) => (
  <ThemeProvider themeId="pop-day">
    <DeferredScene navigation={navigation}>
      <ArriveView>
        <Text>{name}</Text>
      </ArriveView>
      <ArriveView>
        <Text>{`${name} feed`}</Text>
      </ArriveView>
    </DeferredScene>
  </ThemeProvider>
);

beforeEach(() => {
  vi.useFakeTimers();
  delays.length = 0;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('a cold start under Pop', () => {
  it('draws the page the app opens on whole, then keeps the cascade for a later first visit', () => {
    const home = render(page('Home'));
    act(() => void vi.advanceTimersByTime(2000));
    expect(home.getByText('Home')).toBeTruthy();
    expect(delays).toEqual([]);
    home.unmount();

    const later = render(page('Groceries'));
    act(() => void vi.advanceTimersByTime(2000));
    expect(later.getByText('Groceries')).toBeTruthy();
    expect(delays.length).toBeGreaterThan(0);
  });
});
