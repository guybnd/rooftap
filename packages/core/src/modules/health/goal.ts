// Health module, Activity: the weekly goal ("Work out 3 times") as a row in
// Home's agenda. The count comes from the person's own workouts, so the last
// one ticks it by itself. A tick or an Undo by hand is kept in the person's
// settings and wins over the count for that week.
import { addDaysISO, localDateOf, weekStartISO } from '../../date-utils';
import { formatDate } from '../../locale';
import { parseLocalISODate, type HeroItem } from '../../hero';
import type { UserSettings } from '../../types';
import { byNewest, minutesText, workoutTitle, type HealthWorkout } from './activity';

/** The goals to pick from in Health's settings: none, or so many a week. */
export const GOAL_CHOICES = ['none', '1', '2', '3', '4', '5'] as const;

export type GoalSettings = Pick<UserSettings, 'health_weekly_goal' | 'health_goal_day' | 'health_goal_done'>;

export interface WeekGoal {
  goal: number;
  count: number;
  done: boolean;
  /** The day it was reached or ticked, while done. */
  doneDay: string | null;
  /** The workout that reached it, when nobody ticked it by hand. */
  by: HealthWorkout | null;
  /** The days with a workout, in order. */
  days: string[];
}

/** The day the app learned of it. Not on the server yet: today. */
function addedDay(w: HealthWorkout, todayISO: string): string {
  const added = w.created_at ? localDateOf(w.created_at) : todayISO;
  return added > w.day ? added : w.day;
}

/** This week's goal, or null with no goal set. */
export function weekGoal(workouts: readonly HealthWorkout[], settings: GoalSettings | null | undefined, todayISO: string): WeekGoal | null {
  const goal = settings?.health_weekly_goal;
  if (!goal) return null;
  const monday = weekStartISO(todayISO);
  const inWeek = (day: string) => day >= monday && day < addDaysISO(monday, 7);
  const week = workouts
    .filter((w) => !w.deleted && inWeek(w.day))
    .sort((a, b) => byNewest(b, a));
  const handDay = settings.health_goal_day && inWeek(settings.health_goal_day) ? settings.health_goal_day : null;
  const by = week[goal - 1] ?? null;
  const done = handDay ? !!settings.health_goal_done : !!by;
  return {
    goal,
    count: week.length,
    done,
    // A workout added later for an earlier day reaches it on the day it was added.
    doneDay: done ? (handDay ?? (week.slice(0, goal).map((w) => addedDay(w, todayISO)).sort().pop() ?? null)) : null,
    by: handDay ? null : by,
    days: [...new Set(week.map((w) => w.day))],
  };
}

export const goalTitle = (goal: number) => (goal === 1 ? 'Work out once' : `Work out ${goal} times`);

/** "2 of 3 · Monday, Tuesday". */
export function goalLine(g: WeekGoal): string {
  const names = g.days.map((d) => formatDate(parseLocalISODate(d), { weekday: 'long' }));
  return [`${g.count} of ${g.goal}`, names.length ? names.join(', ') : 'This week'].join(' · ');
}

/** "Done by your run, 31 min". Null when it was ticked by hand. */
export function goalDoneBy({ by }: WeekGoal): string | null {
  return by ? [`Done by your ${workoutTitle(by.kind).toLowerCase()}`, by.minutes ? minutesText(by.minutes) : null].filter(Boolean).join(', ') : null;
}

/** The row on Home: every day of the week until it is done, and then for the rest of that day. */
export function goalHeroItem(g: WeekGoal | null, userId: string | null | undefined, todayISO: string): HeroItem | null {
  if (!g || !userId || (g.done && g.doneDay !== todayISO)) return null;
  return {
    id: `health-goal-${weekStartISO(todayISO)}`,
    type: 'module',
    ownerSection: 'health',
    title: goalTitle(g.goal),
    dueDate: todayISO,
    dueTime: null,
    overdue: false,
    done: g.done,
    assignedTo: userId,
    sourceLabel: g.done ? (goalDoneBy(g) ?? '') : goalLine(g),
    module: {
      id: 'health',
      href: '/health?tab=activity',
      completable: true,
      progress: { done: Math.min(g.count, g.goal), total: g.goal, hue: 'mint' },
    },
  };
}

/** What a tick or an Undo by hand saves. An Undo before the count is there only takes the tick back, so the last workout still ticks it. */
export function goalPatch(done: boolean, todayISO: string, g: Pick<WeekGoal, 'count' | 'goal'> | null): { health_goal_day: string | null; health_goal_done: boolean } {
  if (!done && g && g.count < g.goal) return { health_goal_day: null, health_goal_done: false };
  return { health_goal_day: todayISO, health_goal_done: done };
}
