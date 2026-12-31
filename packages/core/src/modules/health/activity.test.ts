import { describe, expect, it } from 'vitest';
import { activityChart, activityStats, activityWeek, distanceText, minutesText, parseKm, sleepText, sortWorkouts, workoutKind, workoutRowMenu, workoutRowView, type HealthDay, type HealthWorkout } from './activity';

// Thursday, the mock's own week: a swim on Monday, the gym on Tuesday, a run today.
const TODAY = '2026-12-31';
let n = 0;
const workout = (over: Partial<HealthWorkout>): HealthWorkout => ({
  id: `w${(n += 1)}`, group_id: 'g', user_id: 'me', kind: 'run', day: TODAY, started_at: null, minutes: 30, distance_m: null, source: 'hand', created_at: '', updated_at: '', deleted: false, ...over,
});
const day = (on: string, steps: number | null, sleep_minutes: number | null = null): HealthDay => ({ id: on, group_id: 'g', user_id: 'me', day: on, steps, sleep_minutes, created_at: '', updated_at: '', deleted: false });
const WEEK = [workout({ kind: 'swim', day: '2026-12-28', minutes: 27, distance_m: 1000 }), workout({ kind: 'gym', day: '2026-12-29', minutes: 48 }), workout({ minutes: 31, distance_m: 5200 })];

describe('the week', () => {
  it('says what the picked mock says', () => {
    const last = [workout({ day: '2026-12-22' }), workout({ day: '2026-12-27' }), workout({ day: '2026-12-20' })];
    const week = activityWeek([...WEEK, ...last], [], TODAY);
    expect(week.lede).toEqual({ value: 3, label: 'workouts this week', caption: '1 h 46 min · 1 more than last week' });
    expect(week.days.map((d) => d.letter).join('')).toBe('MTWTFSS');
    expect(week.days.slice(0, 3).map((d) => d.label)).toEqual(['Monday, Swim', 'Tuesday, Gym', 'Wednesday, nothing']);
    expect(week.days.map((d) => d.kind)).toEqual(['swim', 'gym', null, 'run', null, null, null]);
    expect(sortWorkouts(WEEK).map((w) => workoutRowView(w, TODAY))).toEqual([
      { title: 'Run', sub: 'Today · 5.2 km', value: '31 min' },
      { title: 'Gym', sub: 'Tuesday', value: '48 min' },
      { title: 'Swim', sub: 'Monday · 1 km', value: '27 min' },
    ]);
  });

  it('counts fewer, the same and none', () => {
    const last = (count: number) => Array.from({ length: count }, () => workout({ day: '2026-12-23' }));
    expect(activityWeek([...WEEK, ...last(5)], [], TODAY).lede.caption).toBe('1 h 46 min · 2 fewer than last week');
    expect(activityWeek([...WEEK, ...last(3)], [], TODAY).lede.caption).toBe('1 h 46 min · same as last week');
    expect(activityWeek(last(2), [], TODAY).lede.caption).toBe('2 fewer than last week');
    expect(activityWeek([], [], TODAY).lede).toEqual({ value: 0, label: 'workouts this week', caption: 'Nothing yet' });
  });

  it('opens a number day by day', () => {
    const week = activityWeek([], [day('2026-12-28', 4000, 420), day('2026-12-29', 8000)], TODAY);
    const steps = activityChart(week, 'steps')!;
    expect(steps).toMatchObject({ title: 'Steps', note: '6,000 a day', hue: 'teal' });
    expect(steps.bars.map((b) => b.share)).toEqual([0.5, 1, null, null, null, null, null]);
    expect(steps.bars.map((b) => b.today)).toEqual([false, false, false, true, false, false, false]);
    expect(steps.bars[0].label).toBe('Monday, 4,000 steps');
    expect(activityChart(week, 'sleep')).toMatchObject({ note: '7 h 00 a night', bars: expect.arrayContaining([expect.objectContaining({ label: 'Monday, 7 h 00' })]) });
    expect(activityChart(week, null)).toBeNull();
    expect(activityChart(activityWeek([], [], TODAY), 'steps')).toBeNull();
  });

  it('starts on Monday, also on a Sunday', () => {
    const sunday = activityWeek([workout({ day: '2027-01-03' }), workout({ day: '2026-12-28' }), workout({ day: '2027-01-04' })], [], '2027-01-03');
    expect(sunday.lede.value).toBe(2);
  });

  it('averages the days that were measured, and today only when it is the only one', () => {
    const days = [day('2026-12-27', 50000), day('2026-12-28', 10000, 420), day('2026-12-29', 6840, 440), day(TODAY, 300, null)];
    const week = activityWeek([], days, TODAY);
    expect(week.steps).toBe(8420);
    expect(week.sleep).toBe(430);
    expect(activityStats(week)).toEqual([
      { id: 'steps', hue: 'teal', label: 'Steps', value: '8,420', caption: 'a day, on average' },
      { id: 'sleep', hue: 'orchid', label: 'Sleep', value: '7 h 10', caption: 'a night, on average' },
    ]);
    expect(activityStats(activityWeek([], [], TODAY))).toEqual([]);
    expect(activityWeek([], [day(TODAY, 300)], TODAY)).toMatchObject({ steps: 300, sleep: null });
    expect(activityWeek([], [], TODAY)).toMatchObject({ steps: null, sleep: null });
  });
});

describe('the words', () => {
  it('writes times and distances', () => {
    expect([minutesText(31), minutesText(60), minutesText(106)]).toEqual(['31 min', '1 h', '1 h 46 min']);
    expect([sleepText(430), sleepText(425)]).toEqual(['7 h 10', '7 h 05']);
    expect([distanceText(400), distanceText(1000), distanceText(5210)]).toEqual(['400 m', '1 km', '5.2 km']);
  });

  it('reads kilometres as typed', () => {
    expect([parseKm('5.2'), parseKm('5,2'), parseKm(''), parseKm('0'), parseKm('far'), parseKm('9999')]).toEqual([5200, 5200, null, null, undefined, undefined]);
  });

  it('shows a kind it does not know as a workout', () => {
    expect(workoutKind('padel').id).toBe('other');
    expect(workoutRowView(workout({ kind: 'padel', day: '2026-12-14' }), TODAY)).toEqual({ title: 'Workout', sub: '14 December', value: '30 min' });
  });
});

it('only a workout typed in can be edited', () => {
  const ids = (source: HealthWorkout['source']) => workoutRowMenu(workout({ source }), { onEdit: () => {}, onDelete: () => {} }).actions.filter(Boolean).map((a) => a && a.id);
  expect(ids('hand')).toEqual(['edit', 'delete']);
  expect(ids('health-connect')).toEqual(['delete']);
});
