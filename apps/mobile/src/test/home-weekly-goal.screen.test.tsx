// The weekly workout goal on Home: it counts the person's own workouts, ticks
// itself with the last one, and Undo keeps it open.
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { todayISO } from '@homeup/core';
import { afterEach, describe, expect, it } from 'vitest';
import { renderScreen } from './render-screen';
import { ME } from './screen-state';
import { settle } from './tab-pages';

afterEach(cleanup);

const load = async () => (await import('@/app/(tabs)/home')).default;
const workout = (id: string, user_id = ME) => ({ id, user_id, kind: 'run', day: todayISO(), started_at: null, minutes: 31, distance_m: null, source: 'hand' });
const home = async (health_workouts: ReturnType<typeof workout>[], settings: Record<string, unknown> = { health_weekly_goal: 2 }) => {
  const r = await renderScreen(await load(), { tables: { health_workouts }, modules: ['health'], settings });
  await settle();
  return r;
};

describe('the weekly goal on Home', () => {
  it("counts the person's own workouts only", async () => {
    const r = await home([workout('w1'), workout('w2', 'someone')]);
    expect(r.text()).toContain('Work out 2 times');
    expect(r.text()).toContain('1 of 2');
  });

  it('ticks itself, and Undo puts it back', async () => {
    const r = await home([workout('w1'), workout('w2')]);
    expect(r.text()).toContain('Done by your run, 31 min');
    // At once, before the save is back.
    fireEvent.click(screen.getByText('Undo'));
    expect(r.text()).toContain('2 of 2');
    expect(r.text()).not.toContain('Done by your run');
  });

  it('has no row with no goal, or with Activity off', async () => {
    expect((await home([workout('w1')], {})).text()).not.toContain('Work out');
    cleanup();
    expect((await home([workout('w1')], { health_weekly_goal: 2, health_activity: false })).text()).not.toContain('Work out');
  });
});
