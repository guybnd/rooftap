// Health module: workouts, steps and sleep from the phone's own health store
// (Health Connect on Android). The pure part: what the phone answers, and what
// that changes in this person's rows. The app reads through PhoneHealth, one
// gateway per phone system (apps/mobile/src/lib/device/phone-health.ts); the
// sync and its page are in use-phone-health.ts.
//
// The rules:
// - The same workout or day is the same row, on every device of the person and
//   after a move to another household (stableUuid of the person and the minute
//   it began, or the day). A workout that came back with Undo has another id,
//   so a live one goes by the minute it began.
// - A workout the person typed in and the phone has too counts once: theirs.
// - A workout the person deleted here stays deleted. Turning Workouts on again
//   brings back what the phone still has.
// - A workout that is gone from the phone goes here too, when this phone sent
//   it. Another phone's workouts stay.
// - No heart rate and no routes are ever read.
import { addDaysISO, toISODate } from '../../date-utils';
import { stableUuid } from '../../stable-id';
import { WORKOUT_MAX, type HealthDay, type HealthWorkout, type WorkoutKind } from './activity';

export type PhoneHealthKind = 'workouts' | 'steps' | 'sleep';
export const PHONE_HEALTH_KINDS: readonly PhoneHealthKind[] = ['workouts', 'steps', 'sleep'];

/** A workout as the phone's store holds it. */
export interface PhoneWorkout {
  /** Health Connect's exercise type (EXERCISE_KINDS). */
  type: number;
  start: string;
  end: string;
  /** Metres covered, when an app measured them. */
  metres: number | null;
}

/** One serving of a meal, for the phone's store. */
export interface PhoneMeal {
  /** The cook it came from: the same one sent twice is one meal there. */
  id: string;
  name: string;
  at: Date;
  kcal: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
}

/** What the phone answers for the kinds that were asked; a kind that was not asked is missing. */
export interface PhoneReading {
  workouts?: PhoneWorkout[];
  /** Steps by local day. */
  steps?: { day: string; count: number }[];
  /** Minutes slept, by the local day the night ended on. */
  sleep?: { day: string; minutes: number }[];
}

/** ready: it can be asked. missing: the store has to be installed or updated first. */
export type PhoneHealthStatus = 'ready' | 'missing';

export interface PhoneHealth {
  /** What the page calls the store: "Health Connect". */
  name: string;
  status(): Promise<PhoneHealthStatus>;
  /** Asks the person for these kinds. Answers with every kind the app may read now. */
  ask(kinds: readonly PhoneHealthKind[]): Promise<PhoneHealthKind[]>;
  granted(): Promise<PhoneHealthKind[]>;
  /** From `since` (the start of a local day) until now. */
  read(kinds: readonly PhoneHealthKind[], since: Date): Promise<PhoneReading>;
  mayAddMeals(): Promise<boolean>;
  /** Asks the person to let Rooftap add meals, unless it already may. Answers if it may now. */
  askMeals(): Promise<boolean>;
  addMeal(meal: PhoneMeal): Promise<void>;
  /** The store's own page, where access can be given back; its page in the app shop when it is missing. */
  open(): void;
}

/** How far back a sync reads. Health Connect gives an app no more than the 30 days before it was let in. */
export const PHONE_HEALTH_DAYS = 30;

/** The first day a sync on `today` reads. */
export const firstDay = (today: string) => addDaysISO(today, 1 - PHONE_HEALTH_DAYS);

// Health Connect's exercise types that have a picture of their own here. The rest are 'other'.
const KIND_TYPES: Record<Exclude<WorkoutKind, 'other'>, readonly number[]> = {
  run: [56, 57],
  walk: [37, 79],
  ride: [8, 9],
  swim: [73, 74],
  // Strength and circuit work: weights, boot camp, HIIT, calisthenics, and the single exercises.
  gym: [1, 3, 6, 7, 10, 12, 13, 15, 17, 18, 19, 20, 21, 22, 23, 24, 25, 30, 36, 40, 42, 43, 49, 67, 69, 70, 77, 81],
};

export function kindOfExercise(type: number): WorkoutKind {
  return (Object.keys(KIND_TYPES) as (keyof typeof KIND_TYPES)[]).find((k) => KIND_TYPES[k].includes(type)) ?? 'other';
}

/** One run that two apps wrote down is one workout: of two that overlap by half of the shorter one, the longer stays. */
export function withoutTwins(workouts: readonly PhoneWorkout[]): PhoneWorkout[] {
  const span = (w: PhoneWorkout) => Date.parse(w.end) - Date.parse(w.start);
  const kept: PhoneWorkout[] = [];
  for (const w of [...workouts].sort((a, b) => span(b) - span(a) || (b.metres ?? 0) - (a.metres ?? 0))) {
    const twin = kept.find((k) => Math.min(Date.parse(k.end), Date.parse(w.end)) - Math.max(Date.parse(k.start), Date.parse(w.start)) > span(w) / 2);
    if (!twin) kept.push(w);
    else if (twin.metres == null) twin.metres = w.metres;
  }
  return kept;
}

export interface HealthOwner {
  groupId: string;
  userId: string;
}

type WorkoutWrite = Omit<HealthWorkout, 'created_at' | 'updated_at'>;
type DayWrite = Omit<HealthDay, 'created_at' | 'updated_at'>;

const minuteOf = (iso: string) => new Date(Math.floor(Date.parse(iso) / 60000) * 60000).toISOString();

export const workoutId = ({ userId }: Pick<HealthOwner, 'userId'>, start: string) => stableUuid(`health-workout|${userId}|${minuteOf(start)}`);
export const dayId = ({ userId }: Pick<HealthOwner, 'userId'>, day: string) => stableUuid(`health-day|${userId}|${day}`);

function workoutRow(owner: HealthOwner, w: PhoneWorkout): WorkoutWrite | null {
  const minutes = Math.round((Date.parse(w.end) - Date.parse(w.start)) / 60000);
  if (!(minutes > 0)) return null;
  const metres = Math.round(w.metres ?? 0);
  return {
    id: workoutId(owner, w.start),
    group_id: owner.groupId,
    user_id: owner.userId,
    kind: kindOfExercise(w.type),
    day: toISODate(new Date(w.start)),
    started_at: new Date(w.start).toISOString(),
    minutes: Math.min(minutes, WORKOUT_MAX.minutes),
    distance_m: metres > 0 && metres <= WORKOUT_MAX.metres ? metres : null,
    source: 'health-connect',
    deleted: false,
  };
}

/** What the server holds for this person since the first day read, deleted rows too. */
export interface HeldHealth {
  workouts: Pick<HealthWorkout, 'id' | 'day' | 'started_at' | 'kind' | 'minutes' | 'distance_m' | 'source' | 'deleted'>[];
  days: Pick<HealthDay, 'id' | 'steps' | 'sleep_minutes' | 'deleted'>[];
}

/** Which of the phone's workouts the person typed in as well: the same kind and day, and about as long. The closest pairs first, each once. */
function typedToo(rows: readonly WorkoutWrite[], held: HeldHealth['workouts']): Set<string> {
  const apart = (row: WorkoutWrite, hand: { minutes: number }) => Math.abs(hand.minutes - row.minutes);
  const pairs = held
    .filter((w) => w.source === 'hand' && !w.deleted)
    .flatMap((hand) => rows.filter((row) => hand.kind === row.kind && hand.day === row.day && apart(row, hand) <= Math.max(5, row.minutes / 5)).map((row) => ({ row: row.id, hand: hand.id, apart: apart(row, hand) })))
    .sort((x, y) => x.apart - y.apart);
  const typed = new Set<string>();
  const hands = new Set<string>();
  for (const p of pairs) {
    if (typed.has(p.row) || hands.has(p.hand)) continue;
    typed.add(p.row);
    hands.add(p.hand);
  }
  return typed;
}

export interface PhoneHealthPlan {
  workouts: WorkoutWrite[];
  days: DayWrite[];
  /** Workouts to take away: gone from this phone, which sent them, or typed in as well. */
  gone: string[];
  /** Every workout a sync took away. The person did not delete these, so they may come back. */
  dropped: string[];
  /** The workouts this phone has now, to know next time. */
  sent: string[];
}

export function planPhoneSync({ owner, first, reading, held, sent, dropped, revive }: {
  owner: HealthOwner;
  /** The first day that was read. */
  first: string;
  reading: PhoneReading;
  held: HeldHealth;
  /** The workouts this phone sent the last time. */
  sent: readonly string[];
  dropped: readonly string[];
  /** The person just turned Workouts on: the ones they deleted come back. */
  revive: boolean;
}): PhoneHealthPlan {
  const heldWorkout = new Map(held.workouts.map((w) => [w.id, w]));
  const heldStart = new Map(held.workouts.flatMap((w) => (w.source !== 'hand' && !w.deleted && w.started_at ? [[minuteOf(w.started_at), w] as const] : [])));
  const rows: WorkoutWrite[] = [];
  // The longest first, so of two that began in one minute the false start goes.
  for (const w of withoutTwins(reading.workouts ?? [])) {
    const row = workoutRow(owner, w);
    if (!row) continue;
    const now = heldStart.get(minuteOf(w.start));
    const id = now?.id ?? row.id;
    if (rows.some((r) => r.id === id)) continue;
    // A phone that may not read distances leaves the one that is there.
    rows.push({ ...row, id, distance_m: row.distance_m ?? now?.distance_m ?? null });
  }
  const typed = typedToo(rows, held.workouts);
  const workouts = rows.filter((row) => {
    if (typed.has(row.id)) return false;
    const now = heldWorkout.get(row.id);
    if (!now) return true;
    if (now.deleted) return revive || dropped.includes(row.id);
    return now.kind !== row.kind || now.minutes !== row.minutes || now.distance_m !== row.distance_m;
  });
  const here = new Set(rows.map((r) => r.id));
  // The first day may be read in part only (the person flew to another time zone), so nothing goes from it.
  const wentAway = (id: string) => {
    const now = heldWorkout.get(id);
    return !here.has(id) && !!now && !now.deleted && now.day > first;
  };
  const gone = reading.workouts ? [...sent.filter(wentAway), ...[...typed].filter((id) => heldWorkout.get(id)?.deleted === false)] : [];

  // A day two phones measured keeps the fuller number: neither one saw the other's steps.
  const heldDay = new Map(held.days.map((d) => [d.id, d]));
  const byDay = new Map<string, { steps: number | null; sleep: number | null }>();
  const at = (day: string) => byDay.get(day) ?? byDay.set(day, { steps: null, sleep: null }).get(day)!;
  for (const { day, count } of reading.steps ?? []) if (count > 0) at(day).steps = Math.min(Math.round(count), 500_000);
  for (const { day, minutes } of reading.sleep ?? []) if (minutes > 0) at(day).sleep = Math.min(Math.round(minutes), 1440);
  const fuller = (a: number | null, b: number | null | undefined) => (a == null ? (b ?? null) : Math.max(a, b ?? 0));
  const days = [...byDay].flatMap(([day, read]): DayWrite[] => {
    const id = dayId(owner, day);
    const now = heldDay.get(id);
    const live = now && !now.deleted ? now : null;
    const steps = fuller(read.steps, live?.steps);
    const sleep_minutes = fuller(read.sleep, live?.sleep_minutes);
    if (live && live.steps === steps && live.sleep_minutes === sleep_minutes) return [];
    return [{ id, group_id: owner.groupId, user_id: owner.userId, day, steps, sleep_minutes, deleted: false }];
  });

  return { workouts, days, gone, dropped: [...new Set([...dropped, ...gone])].filter((id) => gone.includes(id) || (heldWorkout.get(id)?.deleted && !workouts.some((w) => w.id === id))), sent: reading.workouts ? [...here] : [...sent] };
}
