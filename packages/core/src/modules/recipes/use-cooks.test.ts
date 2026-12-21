import { describe, expect, it } from 'vitest';
import { pauseTimer, startTimer, stopTimer, type CookTimer } from './cook';
import { cookHasRunningTimer } from './use-cooks';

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
