// HOUP-766: a landing whose end never reaches React. A block's rest look came
// only from a spring's done callback on the UI thread; when that never came
// on a slow start, the block stayed clear (Home parts blank for 25 s and
// more). React now gives it the rest look on a timer as well.
import * as React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';

vi.mock('react-native-reanimated', async () => {
  const stub = (await import('./reanimated-stub')).reanimatedStub() as Record<string, unknown>;
  const { stubModule } = await import('./stub-module');
  // The spring's end is lost: it reaches its value but never says it finished.
  return stubModule({ ...stub, useReducedMotion: () => false, withSpring: (v: unknown) => v }, { capitalised: 'chain' });
});

const { ArriveView, Text, ThemeProvider } = await import('@homeup/ui');
const { DeferredScene } = await import('@/components/nav/deferred-scene');
const { PopPageSweep } = await import('@/components/nav/pop-page-sweep');

const navigation = { addListener: () => () => {} };

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/** The block's own style, as react-native-web wrote it. */
const look = (view: ReturnType<typeof render>) => (view.getByTestId('block') as HTMLElement).getAttribute('style') ?? '';

describe('a landing whose end never reaches React (HOUP-766)', () => {
  it('still gives the block its rest look', () => {
    const page = (name: string) => (
      <ThemeProvider themeId="pop-day">
        <DeferredScene navigation={navigation}>
          <PopPageSweep navigation={navigation as never}>
            <ArriveView testID="block">
              <Text>{name}</Text>
            </ArriveView>
          </PopPageSweep>
        </DeferredScene>
      </ThemeProvider>
    );
    render(page('opened on')).unmount();
    const view = render(page('Tonight'));
    // The scene mounts once its slide would have landed.
    for (let i = 0; i < 40 && !view.queryByTestId('block'); i++) act(() => void vi.advanceTimersByTime(50));
    act(() => {
      (view.getByTestId('block') as unknown as { __reactLayoutHandler?: (e: object) => void }).__reactLayoutHandler?.({ nativeEvent: { layout: { x: 0, y: 0, width: 300, height: 40 } } });
    });
    const before = look(view);
    act(() => void vi.advanceTimersByTime(6000));
    const after = look(view);
    expect(after).not.toBe(before);
    expect(after).toContain('opacity: 1');
  });
});
