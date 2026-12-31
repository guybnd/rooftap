// Health module, Activity: a person's own workouts, and one total a day for
// steps and sleep. Only they see them (own rows in core privacy.ts).
//
// The pure part: the row types and what both apps' Activity tab shows. A
// workout is typed in ('hand') or comes from the phone's health store. The
// hooks are in use-activity.ts.
import { addDaysISO, daysBetweenISO, weekStartISO } from '../../date-utils';
import { formatDate, formatNumber } from '../../locale';
import { isoDayParts } from '../../repeats';
import type { RowMenu } from '../../row-actions';
import type { SectionHue } from '../../section-hues';
import type { WeekBarsProps } from '../../hue-block';
import { compareStrings } from '../../sort';

export type WorkoutKind = 'run' | 'gym' | 'swim' | 'walk' | 'ride' | 'other';
export type WorkoutSource = 'hand' | 'health-connect';

export interface HealthWorkout {
  id: string;
  group_id: string;
  user_id: string;
  /** One of WORKOUT_KINDS. A kind a newer app added reads as 'other' (workoutKind). */
  kind: string;
  /** The person's own day, YYYY-MM-DD. */
  day: string;
  started_at: string | null;
  minutes: number;
  distance_m: number | null;
  source: WorkoutSource;
  created_at: string;
  updated_at: string;
  deleted: boolean;
}

export interface HealthDay {
  id: string;
  group_id: string;
  user_id: string;
  day: string;
  steps: number | null;
  /** The night that ended on this day. */
  sleep_minutes: number | null;
  created_at: string;
  updated_at: string;
  deleted: boolean;
}

/** The kinds, each with its picture's colour, and whether it covers a distance. */
export const WORKOUT_KINDS: readonly { id: WorkoutKind; label: string; hue: SectionHue; far: boolean; byHand: boolean }[] = [
  { id: 'run', label: 'Run', hue: 'mint', far: true, byHand: true },
  { id: 'gym', label: 'Gym', hue: 'rose', far: false, byHand: true },
  { id: 'swim', label: 'Swim', hue: 'teal', far: true, byHand: true },
  { id: 'walk', label: 'Walk', hue: 'sun', far: true, byHand: false },
  { id: 'ride', label: 'Ride', hue: 'orchid', far: true, byHand: false },
  { id: 'other', label: 'Other', hue: 'orchid', far: true, byHand: true },
];

export function workoutKind(kind: string): (typeof WORKOUT_KINDS)[number] {
  return WORKOUT_KINDS.find((k) => k.id === kind) ?? WORKOUT_KINDS[WORKOUT_KINDS.length - 1];
}

/** What the list and the sheet call it: "Workout" where the kind says nothing. */
export const workoutTitle = (kind: string) => (workoutKind(kind).id === 'other' ? 'Workout' : workoutKind(kind).label);

/** The database's own limits (20261231030000_health_activity.sql). */
export const WORKOUT_MAX = { minutes: 2880, metres: 2_000_000 } as const;

const dateOf = (iso: string) => {
  const [y, m, d] = isoDayParts(iso);
  return new Date(y, m - 1, d);
};

/** "31 min", "1 h 46 min", "2 h". */
export function minutesText(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** A night: "7 h 10". */
export function sleepText(minutes: number): string {
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`;
}

/** "5.2 km", or "400 m" under one. */
export function distanceText(metres: number): string {
  if (metres < 1000) return `${formatNumber(metres)} m`;
  return `${formatNumber(metres / 1000, { maximumFractionDigits: 1 })} km`;
}

/** Kilometres as typed ("5.2" or "5,2") in metres; null when empty, undefined when it is no distance. */
export function parseKm(text: string): number | null | undefined {
  const t = text.trim().replace(',', '.');
  if (!t) return null;
  if (!/^(\d+\.?\d*|\.\d+)$/.test(t)) return undefined;
  const metres = Math.round(Number(t) * 1000);
  if (metres > WORKOUT_MAX.metres) return undefined;
  return metres || null;
}

// A row the server has not stamped yet was added just now, so it is the newest of its day.
const moment = (w: HealthWorkout) => w.started_at || w.created_at || '9999';
export const byNewest = (a: HealthWorkout, b: HealthWorkout) => compareStrings(b.day, a.day) || compareStrings(moment(b), moment(a)) || compareStrings(a.id, b.id);

/** The day's name in this week, else its date: "Today", "Tuesday", "14 December". */
export function workoutDay(day: string, todayISO: string): string {
  if (day === todayISO) return 'Today';
  const ago = daysBetweenISO(day, todayISO);
  if (ago === 1) return 'Yesterday';
  if (day >= weekStartISO(todayISO) && ago > 0) return formatDate(dateOf(day), { weekday: 'long' });
  return formatDate(dateOf(day), ago >= 0 && ago < 335 ? { day: 'numeric', month: 'long' } : { day: 'numeric', month: 'long', year: 'numeric' });
}

/** The row: "Run", "Today · 5.2 km", "31 min". */
export function workoutRowView(w: HealthWorkout, todayISO: string): { title: string; sub: string; value: string | null } {
  return {
    title: workoutTitle(w.kind),
    sub: [workoutDay(w.day, todayISO), w.distance_m ? distanceText(w.distance_m) : null].filter(Boolean).join(' · '),
    value: w.minutes ? minutesText(w.minutes) : null,
  };
}

export interface ActivityWeek {
  /** The Hero: "3 workouts this week". */
  lede: { value: number; label: string; caption: string };
  /** Monday to Sunday: the first workout of each day, or null. */
  days: { day: string; letter: string; label: string; kind: WorkoutKind | null }[];
  /** A day's average this week, or null with nothing measured. */
  steps: number | null;
  sleep: number | null;
  /** Monday to Sunday: what was measured each day. */
  byDay: { day: string; name: string; today: boolean; steps: number | null; sleep: number | null }[];
}

/** An average over the days that have the number; today's steps are still being walked, so they count only when alone. */
function average(days: readonly HealthDay[], pick: (d: HealthDay) => number | null, skip?: string): number | null {
  const measured = days.filter((d) => pick(d) != null);
  const whole = measured.filter((d) => d.day !== skip);
  const used = whole.length ? whole : measured;
  return used.length ? Math.round(used.reduce((sum, d) => sum + pick(d)!, 0) / used.length) : null;
}

/** The week so far, next to the whole week before. */
export function activityWeek(workouts: readonly HealthWorkout[], days: readonly HealthDay[], todayISO: string): ActivityWeek {
  const monday = weekStartISO(todayISO);
  const next = addDaysISO(monday, 7);
  const before = addDaysISO(monday, -7);
  const week = workouts.filter((w) => w.day >= monday && w.day < next);
  const last = workouts.filter((w) => w.day >= before && w.day < monday).length;
  const oldestFirst = [...week].sort((a, b) => byNewest(b, a));
  const minutes = week.reduce((sum, w) => sum + w.minutes, 0);
  const diff = week.length - last;
  const than = diff === 0 ? 'same as last week' : `${Math.abs(diff)} ${diff > 0 ? 'more' : 'fewer'} than last week`;
  const measured = days.filter((d) => d.day >= monday && d.day < next);
  return {
    lede: {
      value: week.length,
      label: week.length === 1 ? 'workout this week' : 'workouts this week',
      caption: [minutes ? minutesText(minutes) : null, week.length || last ? than : 'Nothing yet'].filter(Boolean).join(' · '),
    },
    days: Array.from({ length: 7 }, (_, i) => {
      const day = addDaysISO(monday, i);
      const first = oldestFirst.find((w) => w.day === day);
      const name = formatDate(dateOf(day), { weekday: 'long' });
      const did = week.filter((w) => w.day === day).map((w) => workoutTitle(w.kind));
      return { day, letter: name.slice(0, 1).toUpperCase(), label: `${name}, ${did.length ? did.join(' and ') : 'nothing'}`, kind: first ? workoutKind(first.kind).id : null };
    }),
    steps: average(measured, (d) => d.steps, todayISO),
    sleep: average(measured, (d) => d.sleep_minutes),
    byDay: Array.from({ length: 7 }, (_, i) => {
      const day = addDaysISO(monday, i);
      const total = measured.find((d) => d.day === day);
      return { day, name: formatDate(dateOf(day), { weekday: 'long' }), today: day === todayISO, steps: total?.steps ?? null, sleep: total?.sleep_minutes ?? null };
    }),
  };
}

/** Every workout, the newest first. */
export const sortWorkouts = (workouts: readonly HealthWorkout[]): HealthWorkout[] => [...workouts].sort(byNewest);

export type ActivityStatId = 'steps' | 'sleep';

/** The two number tiles, each only with something measured this week. */
export function activityStats(week: ActivityWeek): { id: ActivityStatId; hue: SectionHue; label: string; value: string; caption: string }[] {
  return [
    ...(week.steps != null ? [{ id: 'steps' as const, hue: 'teal' as const, label: 'Steps', value: formatNumber(week.steps), caption: 'a day, on average' }] : []),
    ...(week.sleep != null ? [{ id: 'sleep' as const, hue: 'orchid' as const, label: 'Sleep', value: sleepText(week.sleep), caption: 'a night, on average' }] : []),
  ];
}

/** What a tap on a number tile opens: that number, day by day. */
export function activityChart(week: ActivityWeek, id: ActivityStatId | null): WeekBarsProps | null {
  const stat = activityStats(week).find((s) => s.id === id);
  if (!stat) return null;
  const most = Math.max(1, ...week.byDay.map((d) => d[stat.id] ?? 0));
  const words = (n: number) => (stat.id === 'steps' ? `${formatNumber(n)} steps` : sleepText(n));
  return {
    hue: stat.hue,
    title: stat.label,
    note: `${stat.value} a ${stat.id === 'steps' ? 'day' : 'night'}`,
    bars: week.byDay.map((d) => {
      const n = d[stat.id];
      return { key: d.day, letter: d.name.slice(0, 1).toUpperCase(), label: `${d.name}, ${n == null ? 'nothing' : words(n)}`, share: n == null ? null : n / most, today: d.today };
    }),
  };
}

export interface WorkoutHandlers {
  onEdit: () => void;
  onDelete: () => void;
}

/** The workout's menu (Hearth §13.7). One from the phone is corrected in the app it came from. */
export function workoutRowMenu(w: HealthWorkout, h: WorkoutHandlers): RowMenu {
  return {
    title: workoutTitle(w.kind),
    kind: 'Workout',
    actions: [
      w.source === 'hand' && { id: 'edit', label: 'Edit', group: 'edit', icon: 'edit', run: h.onEdit },
      { id: 'delete', label: 'Delete', group: 'danger', icon: 'delete', run: h.onDelete },
    ],
  };
}
