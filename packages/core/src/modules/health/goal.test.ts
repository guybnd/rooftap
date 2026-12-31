import { describe, expect, it } from 'vitest';
import { goalHeroItem, goalPatch, weekGoal } from './goal';
import type { HealthWorkout } from './activity';

// Thursday; its week is 28 December to 3 January.
const TODAY = '2026-12-31';
const run = (day: string, over: Partial<HealthWorkout> = {}): HealthWorkout => ({
  id: day, group_id: 'g', user_id: 'me', kind: 'run', day, started_at: null, minutes: 31, distance_m: null, source: 'hand', created_at: `${day}T08:00:00`, updated_at: '', deleted: false, ...over,
});
const two = [run('2026-12-29'), run('2026-12-28', { kind: 'gym' })];
const three = [...two, run(TODAY)];
const row = (workouts: HealthWorkout[], settings: object, today = TODAY) => goalHeroItem(weekGoal(workouts, { health_weekly_goal: 3, ...settings }, today), 'me', today);

describe('the weekly goal on Home', () => {
  it('has no row with no goal', () => {
    expect(goalHeroItem(weekGoal(two, { health_weekly_goal: null }, TODAY), 'me', TODAY)).toBeNull();
    expect(weekGoal(two, null, TODAY)).toBeNull();
  });

  it('counts this week and names the days', () => {
    expect(row([...two, run('2026-12-27'), run('2027-01-04'), run('2026-12-30', { deleted: true })], {})).toMatchObject({
      title: 'Work out 3 times', sourceLabel: '2 of 3 · Monday, Tuesday', done: false, dueDate: TODAY, module: { progress: { done: 2, total: 3 } },
    });
    expect(row([], {})).toMatchObject({ sourceLabel: '0 of 3 · This week' });
  });

  it('ticks itself with the last workout, and leaves the next day', () => {
    expect(row(three, {})).toMatchObject({ done: true, sourceLabel: 'Done by your run, 31 min' });
    expect(row(three, {}, '2027-01-01')).toBeNull();
    // A new week starts again.
    expect(row(three, {}, '2027-01-04')).toMatchObject({ done: false, sourceLabel: '0 of 3 · This week' });
  });

  it('stays open after an Undo, also when another workout comes in', () => {
    const undone = goalPatch(false, TODAY, weekGoal(three, { health_weekly_goal: 3 }, TODAY));
    expect(row(three, undone)).toMatchObject({ done: false, sourceLabel: '3 of 3 · Monday, Tuesday, Thursday' });
    expect(row([...three, run('2027-01-01')], undone, '2027-01-01')).toMatchObject({ done: false });
    // Next week the count decides again.
    expect(row([run('2027-01-04'), run('2027-01-05'), run('2027-01-06')], undone, '2027-01-06')).toMatchObject({ done: true });
  });

  it('still ticks itself after a tick by mistake was undone', () => {
    const undone = goalPatch(false, '2026-12-29', weekGoal(two, { health_weekly_goal: 3, health_goal_day: '2026-12-29', health_goal_done: true }, '2026-12-29'));
    expect(row(two, undone)).toMatchObject({ done: false });
    expect(row(three, undone)).toMatchObject({ done: true, sourceLabel: 'Done by your run, 31 min' });
  });

  it('shows the tick today when the last workout was on an earlier day', () => {
    const late = run('2026-12-30', { created_at: `${TODAY}T08:00:00` });
    expect(row([...two, late], {})).toMatchObject({ done: true });
    expect(row([...two, late], {}, '2027-01-01')).toBeNull();
    // Not on the server yet.
    expect(row([...two, { ...late, created_at: null as unknown as string }], {})).toMatchObject({ done: true });
  });

  it('names the workout just added, before the server has it', () => {
    const swim = run(TODAY, { id: 'swim', kind: 'swim', minutes: 20, created_at: null as unknown as string });
    expect(row([swim, two[0], run(TODAY, { id: 'gym', kind: 'gym' })], {})).toMatchObject({ sourceLabel: 'Done by your swim, 20 min' });
  });

  it('can be ticked by hand before the count is there', () => {
    const ticked = goalPatch(true, TODAY, weekGoal(two, { health_weekly_goal: 3 }, TODAY));
    expect(row(two, ticked)).toMatchObject({ done: true, sourceLabel: '' });
    expect(row(two, ticked, '2027-01-01')).toBeNull();
  });
});
