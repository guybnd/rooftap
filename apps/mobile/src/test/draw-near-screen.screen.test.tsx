// HOUP-1023: inside a page that gives its scroll (ScrollWindowContext), a long
// list stops drawing once its end is DRAW_AHEAD_SCREENS below the screen, and
// draws on as the page scrolls. Home drew all its rows, 1,254 of its 1,878
// native views below the fold.
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import { Dimensions, type View } from 'react-native';

// Reactions run after each commit and when the test scrolls the page (as the UI thread would).
const reactions = vi.hoisted(() => new Set<() => void>());
vi.mock('react-native-reanimated', async () => {
  const React = await import('react');
  const stub = (await import('./reanimated-stub')).reanimatedStub() as Record<string, unknown>;
  const counted: Record<string, unknown> = {
    useAnimatedReaction: (prepare: () => unknown, react: (now: unknown, was: unknown) => void) => {
      const was = React.useRef<unknown>(null);
      const run = React.useRef(() => {});
      run.current = () => {
        const now = prepare();
        react(now, was.current);
        was.current = now;
      };
      React.useEffect(() => {
        run.current();
      });
      React.useEffect(() => {
        const tick = () => run.current();
        reactions.add(tick);
        return () => void reactions.delete(tick);
      }, []);
    },
    runOnJS: (fn: (...a: unknown[]) => unknown) => fn,
  };
  return new Proxy(stub, { get: (t, k) => (typeof k === 'string' && k in counted ? counted[k] : Reflect.get(t, k)) });
});

const { useDrawInSteps, ScrollWindowContext, DRAW_AHEAD_SCREENS } = await import('@homeup/ui');
const { DRAW_STEPS } = await import('@homeup/core');

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const screen = 800;
vi.spyOn(Dimensions, 'get').mockReturnValue({ width: 400, height: screen, scale: 2, fontScale: 1 });

/** An end marker whose top sits at `top.y` on screen (measureInWindow reads the laid-out tree at once on Fabric). */
function endAt(top: { y: number }) {
  return { current: { measureInWindow: (cb: (x: number, y: number) => void) => cb(0, top.y) } as unknown as View };
}

function mount(total: number, top: { y: number }, scrollY: { value: number } | null, atLeast = 0) {
  const end = endAt(top);
  return renderHook(({ n }) => useDrawInSteps(n, end, atLeast), {
    initialProps: { n: total },
    wrapper: ({ children }) => (
      <ScrollWindowContext.Provider value={scrollY as never}>{children}</ScrollWindowContext.Provider>
    ),
  });
}

const frames = (n: number) => {
  for (let i = 0; i < n; i++) act(() => void vi.advanceTimersToNextFrame());
};

/** The page scrolls to `y`: only the UI-thread reaction sees it, nothing re-renders. */
function scrollTo(scrollY: { value: number }, y: number) {
  act(() => {
    scrollY.value = y;
    for (const tick of reactions) tick();
  });
}

describe('a list inside a page that scrolls', () => {
  it('stops drawing once its end is far below the screen, and draws on as the page scrolls down', () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
    const top = { y: screen * 0.5 };
    const scrollY = { value: 0 };
    const { result } = mount(60, top, scrollY);
    expect(result.current).toBe(DRAW_STEPS.first);
    // The drawn rows now reach past the window: the next step checks, and the steps wait.
    top.y = screen * (1 + DRAW_AHEAD_SCREENS) + 10;
    frames(5);
    const held = DRAW_STEPS.first + DRAW_STEPS.step;
    expect(result.current).toBe(held);
    // A small scroll, or a scroll up, changes nothing.
    scrollTo(scrollY, screen / 10);
    frames(3);
    expect(result.current).toBe(held);
    scrollTo(scrollY, -screen);
    frames(3);
    expect(result.current).toBe(held);
    // A third of a screen down with the end still far: exactly one more step, then it waits again.
    scrollTo(scrollY, screen / 2);
    frames(5);
    expect(result.current).toBe(held + DRAW_STEPS.step);
    // Down again, and the end has come near: it draws to the end.
    top.y = screen;
    scrollTo(scrollY, screen);
    frames(20);
    expect(result.current).toBe(60);
  });

  it('always draws the rows it must, however far down', () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
    const { result } = mount(60, { y: screen * 10 }, { value: 0 }, 40);
    expect(result.current).toBe(40);
    frames(10);
    expect(result.current).toBe(40);
  });

  it('draws every row step by step outside a page that gives its scroll', () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
    const { result } = mount(60, { y: screen * 10 }, null);
    frames(20);
    expect(result.current).toBe(60);
  });
});
