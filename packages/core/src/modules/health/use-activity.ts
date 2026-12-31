'use client';

// Health module, Activity: this person's workouts and daily totals, with the
// writes both apps' screens make, the tab's own state and the add sheet's form.

import { useCallback, useMemo, useState } from 'react';
import { liveRow, mergeEdit } from '../../data/edited-row';
import { healthDays$, healthWorkouts$ } from '../../data/stores/health-stores';
import { useReconnectSync, useStoreHelpers } from '../../data/create-group-store';
import { useStoreLoaded } from '../../data/use-store-loaded';
import { useRows } from '../../data/use-rows';
import { envRandomUUID } from '../../data/store-environment';
import { todayISO } from '../../date-utils';
import { feel } from '../../feel';
import { useItemForm } from '../../hooks/use-item-form';
import { useToday } from '../../hooks/use-today';
import { visibleTo } from '../../privacy';
import { SERVER_FEATURES, serverUpdateNote } from '../../server-features';
import { useModules } from '../../modules-store';
import type { UserSettings } from '../../types';
import { undoToast } from '../../undo-toast';
import { useUserSetting } from '../../use-user-setting';
import { GOAL_CHOICES } from './goal';
import { activityChart, activityStats, activityWeek, parseKm, sortWorkouts, workoutKind, WORKOUT_KINDS, WORKOUT_MAX, workoutRowMenu, workoutTitle, type ActivityStatId, type HealthWorkout, type WorkoutKind } from './activity';

export type HealthTab = 'checks' | 'activity';
export const HEALTH_TABS: { value: HealthTab; label: string }[] = [
  { value: 'checks', label: 'Checks' },
  { value: 'activity', label: 'Activity' },
];

/** Whether the server can hold workouts. */
export const useActivityServer = (): boolean => useModules().server('health.activity');

/** Whether Health shows Activity: the server has it and this person has not turned it off (Settings > Health). */
export function useActivityOn(settings: Pick<UserSettings, 'health_activity'> | null | undefined): boolean {
  return useActivityServer() && settings?.health_activity !== false;
}

/** The open tab. With Activity off Health is its checks, with no tabs. `openLink` opens a linked check (`?open=<id>`) on the checks. */
export function useHealthTab(activityOn: boolean, openCheck: (id: string) => void) {
  const [picked, setTab] = useState<HealthTab>('checks');
  const openLink = (id: string) => {
    setTab('checks');
    openCheck(id);
  };
  /** Home's weekly goal opens Activity (`?tab=activity`). */
  const openTab = (value: string) => setTab(value === 'activity' ? 'activity' : 'checks');
  return { tab: activityOn ? picked : ('checks' as const), setTab, tabs: activityOn ? HEALTH_TABS : null, openLink, openTab };
}

/** Settings > Health: whether it shows Activity, and the weekly goal. */
export function useActivitySettings(userSettings: UserSettings | null | undefined) {
  const server = useActivityServer();
  const [on, setOn] = useUserSetting('health_activity', userSettings?.health_activity ?? true);
  const [goal, setGoal] = useUserSetting('health_weekly_goal', userSettings?.health_weekly_goal ?? null);
  const picked = goal ? String(goal) : 'none';
  const choices: string[] = (GOAL_CHOICES as readonly string[]).includes(picked) ? [...GOAL_CHOICES] : [...GOAL_CHOICES, picked];
  return {
    server,
    /** On a server without the tables: what an update adds. */
    note: server ? null : serverUpdateNote([SERVER_FEATURES['health.activity']]),
    on: on !== false,
    setOn,
    goal: picked,
    setGoal: (next: string) => setGoal(Number(next) || null),
    goals: choices.map((value) => ({ value, label: value === 'none' ? 'None' : value })),
  };
}

export type WorkoutEdit = Pick<HealthWorkout, 'kind' | 'day' | 'minutes' | 'distance_m'>;

/** The Activity tab. `groupId` undefined opens the inert stores (the module or the tab is off). */
export function useActivity({ groupId, currentUserId }: { groupId: string | undefined; currentUserId: string | null | undefined }) {
  const store$ = healthWorkouts$(groupId);
  const days$ = healthDays$(groupId);
  useReconnectSync(store$);
  useReconnectSync(days$);
  const loaded = useStoreLoaded(store$);
  const rows = useRows(store$, visibleTo('health_workouts', currentUserId));
  const days = useRows(days$, visibleTo('health_days', currentUserId));
  const { writeRow, patchRow, softDeleteRow } = useStoreHelpers(store$, currentUserId);
  const today = useToday();
  const workouts = useMemo(() => sortWorkouts(rows), [rows]);
  const week = useMemo(() => activityWeek(rows, days, today), [rows, days, today]);

  // A tile opens its days under the two tiles, and closes them again.
  const [charted, setCharted] = useState<ActivityStatId | null>(null);
  const stats = activityStats(week).map((s) => ({
    ...s,
    open: charted === s.id,
    onPress: () => {
      feel('select');
      setCharted((now) => (now === s.id ? null : s.id));
    },
  }));

  const [form, setForm] = useState<{ workout: HealthWorkout | null } | null>(null);

  const write = useCallback(
    (row: WorkoutEdit & Pick<HealthWorkout, 'started_at' | 'source'>) => {
      if (!groupId || !currentUserId) return;
      writeRow({ ...row, id: envRandomUUID(), group_id: groupId, user_id: currentUserId, created_at: '', updated_at: '', deleted: false });
    },
    [groupId, currentUserId, writeRow],
  );

  /** A deleted workout keeps no numbers on the server, and its id stays deleted. So its undo writes it as a new row. */
  const remove = ({ id, started_at, source, ...w }: HealthWorkout) => {
    setForm(null);
    softDeleteRow(id);
    undoToast(`Deleted ${workoutTitle(w.kind).toLowerCase()}`, () => write({ kind: w.kind, day: w.day, minutes: w.minutes, distance_m: w.distance_m, started_at, source }));
  };

  return {
    loaded,
    today,
    workouts,
    week,
    stats,
    chart: activityChart(week, charted),
    addNew: () => setForm({ workout: null }),
    /** A tap opens the sheet of one typed in. False for one from the phone, which has only its menu. */
    openWorkout: (w: HealthWorkout): boolean => {
      if (w.source !== 'hand') return false;
      setForm({ workout: w });
      return true;
    },
    rowMenu: (w: HealthWorkout) => workoutRowMenu(w, { onEdit: () => setForm({ workout: w }), onDelete: () => remove(w) }),
    form: {
      workout: form?.workout ?? null,
      open: !!form,
      onClose: () => setForm(null),
      onSave: (edit: WorkoutEdit) => (form?.workout ? patchRow(form.workout.id, edit) : write({ ...edit, started_at: null, source: 'hand' })),
      onDelete: form?.workout ? () => remove(form.workout!) : undefined,
    },
  };
}

export type ActivityPage = ReturnType<typeof useActivity>;

const draftOf = ({ kind, day, minutes, distance_m }: HealthWorkout): WorkoutEdit => ({ kind, day, minutes, distance_m });

/** The add and edit sheet of a workout: what it was, how long, when and how far. */
export function useWorkoutForm({ open, workout, onSave, onClose }: ActivityPage['form']) {
  const { form, start, set, tried, refuse } = useItemForm(open, () => ({
    ...(workout ? draftOf(workout) : { kind: 'run', day: todayISO(), minutes: 30, distance_m: null }),
    km: workout?.distance_m ? String(workout.distance_m / 1000) : '',
  }));
  const kind = workoutKind(form.kind);
  const metres = kind.far ? parseKm(form.km) : null;
  return {
    form,
    kind,
    /** The kinds to pick from, with the one it has when that came from elsewhere. */
    kinds: WORKOUT_KINDS.filter((k) => k.byHand || k.id === kind.id).map((k) => ({ value: k.id, label: k.label })),
    setKind: (id: WorkoutKind) => set({ kind: id }),
    /** Whole minutes, whatever is typed. */
    setMinutes: (text: string) => set({ minutes: Math.min(WORKOUT_MAX.minutes, Number(text.replace(/\D/g, '')) || 0) }),
    /** Not a day to come. */
    setDay: (day: string | null) => set({ day: day && day <= todayISO() ? day : todayISO() }),
    setKm: (km: string) => set({ km }),
    timeError: tried && !form.minutes ? 'Say how long it was' : null,
    kmError: tried && metres === undefined ? 'Use a number, like 5.2' : null,
    submit: () => {
      if (!form.minutes || metres === undefined) return refuse();
      const saved = ({ km, ...f }: typeof form): WorkoutEdit => ({ ...f, distance_m: workoutKind(f.kind).far ? (parseKm(km) ?? null) : null });
      onSave(workout ? mergeEdit(draftOf(liveRow(healthWorkouts$, workout)), saved(start), saved(form)) : saved(form));
      onClose();
    },
  };
}
