// A block of a page that cascades in, on a phone that asks for reduced motion
// (Samsung's Remove animations). Pop's sweep is off then, so ArriveView took the
// plain cascade, whose first answer is clear. The move ended at once, before the
// native view was on the screen, and React kept handing the view that first
// answer: the count, the today bar and the Now card were missing from Home on a
// real phone. The stub below behaves the same way: an animated style answers once
// per render, and an animation that ends in an effect draws nothing.
import * as React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';

const motion = vi.hoisted(() => ({ reduced: true }));

vi.mock('react-native-reanimated', async () => {
  const stub = (await import('./reanimated-stub')).reanimatedStub() as Record<string, unknown>;
  const { stubModule } = await import('./stub-module');
  return stubModule({ ...stub, useReducedMotion: () => motion.reduced }, { capitalised: 'chain' });
});

const { ArriveScope, ArriveView, Text, ThemeProvider } = await import('@homeup/ui');

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const look = (view: ReturnType<typeof render>) => (view.getByTestId('block') as HTMLElement).getAttribute('style') ?? '';

const page = (
  <ThemeProvider themeId="pop-day">
    <ArriveScope>
      <ArriveView testID="block">
        <Text>3 to do today</Text>
      </ArriveView>
    </ArriveScope>
  </ThemeProvider>
);

describe('a cascading block when motion is still', () => {
  it('is drawn at once, never clear', () => {
    motion.reduced = true;
    const view = render(page);
    expect(look(view)).not.toContain('opacity: 0');
  });

  it('comes to rest when its arrival never reaches the screen', () => {
    motion.reduced = false;
    const view = render(page);
    // The cascade's first frame: clear, under the landing.
    expect(look(view)).toContain('opacity: 0');
    act(() => void vi.advanceTimersByTime(6000));
    expect(look(view)).toContain('opacity: 1');
  });
});
