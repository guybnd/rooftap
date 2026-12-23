// @vitest-environment jsdom

import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { pauseTimer, startTimer, stopTimer, type CookTimer } from './cook';
import { cookHasRunningTimer, useOpenCook, type RunningCook, type UseCooks } from './use-cooks';

const T0 = Date.parse('2026-10-23T18:00:00Z');
const input = { step: 0, index: 0, label: 'Simmer', seconds: 600 };

function running(): CookTimer[] {
  return startTimer([], input, 'dev', T0);
}

describe('cookHasRunningTimer', () => {
  it('is false with no cooks or no timers', () => {
    expect(cookHasRunningTimer(null, T0)).toBe(false);
    expect(cookHasRunningTimer([], T0)).toBe(false);
    expect(cookHasRunningTimer([{ timers: [] }], T0)).toBe(false);
  });

  it('is true while a timer counts down, on one cook or a list', () => {
    expect(cookHasRunningTimer({ timers: running() }, T0 + 1000)).toBe(true);
    expect(cookHasRunningTimer([{ timers: [] }, { timers: running() }], T0 + 1000)).toBe(true);
  });

  it('is false once every timer is paused, done or stopped', () => {
    const timers = running();
    const id = timers[0].id;
    expect(cookHasRunningTimer({ timers: pauseTimer(timers, id, T0 + 1000) }, T0 + 5000)).toBe(false);
    expect(cookHasRunningTimer({ timers }, T0 + 600_000)).toBe(false);
    expect(cookHasRunningTimer({ timers: stopTimer(timers, id) }, T0 + 1000)).toBe(false);
  });

  it('tolerates a malformed timers value', () => {
    expect(cookHasRunningTimer({ timers: null as unknown as CookTimer[] }, T0)).toBe(false);
  });
});

describe('useOpenCook', () => {
  const page = (cook: RunningCook | null) => {
    const start = vi.fn(() => 'new');
    const at = (running: RunningCook | null, ready = true, recipeId = 'r') =>
      ({ cooks: { enabled: true, cookForRecipe: () => running, start } as unknown as UseCooks, recipeId, ready });
    const view = renderHook((p: ReturnType<typeof at>) => useOpenCook(p.cooks, p.recipeId, p.ready), { initialProps: at(cook) });
    return { start, view, at };
  };
  const running = { session: { id: 'c' }, step: 4 } as unknown as RunningCook;

  it('Finish on a cook that was already running does not start the recipe again', () => {
    const { start, view, at } = page(running);
    expect(view.result.current).toBe(running);
    view.rerender(at(null));
    expect(start).not.toHaveBeenCalled();
  });

  it('starts the recipe once when nothing is cooking, and not again after it ends', () => {
    const { start, view, at } = page(null);
    expect(start).toHaveBeenCalledTimes(1);
    view.rerender(at(running));
    view.rerender(at(null));
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('waits for the recipe, and starts each recipe it is opened on', () => {
    const { start, view, at } = page(running);
    view.rerender(at(null, false, 'other'));
    expect(start).not.toHaveBeenCalled();
    view.rerender(at(null, true, 'other'));
    expect(start).toHaveBeenCalledWith('other');
  });
});
