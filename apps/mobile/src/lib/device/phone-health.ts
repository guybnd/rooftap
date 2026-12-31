// The phone's health store: Health Connect on Android, where Samsung Health,
// Fitbit and others share what they measured. Core phone-health.ts says what
// Rooftap asks for; this turns that into Health Connect's calls. It asks for
// workouts with their distance, steps and sleep, and never for heart rate,
// routes, or reading while the app is closed. It writes one thing: a serving of
// a meal the person cooked, when they say so.
//
// An app from before this has no native part, and importing the package there
// throws, so it is loaded only once the native module is found. Then, and on an
// iPhone, `phoneHealth` is null and the app has workouts typed in by hand.
import { Linking, Platform, TurboModuleRegistry } from 'react-native';
import { toISODate, type PhoneHealth, type PhoneHealthKind, type PhoneWorkout } from '@homeup/core';

type HealthConnect = typeof import('react-native-health-connect');
type Permission = Parameters<HealthConnect['requestPermission']>[0][number];

const STORE_PAGE = 'market://details?id=com.google.android.apps.healthdata';

const NEEDS: Record<PhoneHealthKind, readonly string[]> = {
  workouts: ['ExerciseSession', 'Distance'],
  steps: ['Steps'],
  sleep: ['SleepSession'],
};
const KINDS = Object.keys(NEEDS) as PhoneHealthKind[];

/** A kind may be read once its first record type may; a distance is extra. */
const readable = (granted: readonly { accessType?: string; recordType?: string }[]): PhoneHealthKind[] =>
  KINDS.filter((k) => granted.some((g) => g.accessType === 'read' && g.recordType === NEEDS[k][0]));

/** The local day that a slice starts on, `days` later. Health Connect answers a slice with its local time, with no zone. */
const localDay = (iso: string, days = 0): string => {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return toISODate(new Date(y, m - 1, d + days));
};

export function healthConnect(load: () => HealthConnect): PhoneHealth {
  let ready: Promise<boolean> | null = null;
  let missing = false;
  const start = async () => {
    ready ??= load().initialize();
    // A store that was not there yet, or needed an update, is tried again the next time.
    if (!(await ready.catch(() => false /* the call after this one says what is wrong */))) ready = null;
  };

  const readWorkouts = async (hc: HealthConnect, startTime: string, endTime: string, far: boolean): Promise<PhoneWorkout[]> => {
    const out: PhoneWorkout[] = [];
    let pageToken: string | undefined;
    do {
      const page = await hc.readRecords('ExerciseSession', { timeRangeFilter: { operator: 'between', startTime, endTime }, pageSize: 500, ...(pageToken ? { pageToken } : {}) });
      for (const r of page.records) out.push({ type: r.exerciseType, start: r.startTime, end: r.endTime, metres: null });
      pageToken = page.pageToken || undefined;
    } while (pageToken);
    if (far) {
      for (const w of out) {
        const d = await hc.aggregateRecord({ recordType: 'Distance', timeRangeFilter: { operator: 'between', startTime: w.start, endTime: w.end } }).catch(() => null /* a workout without its distance is still a workout */);
        w.metres = d?.DISTANCE?.inMeters || null;
      }
    }
    return out;
  };

  const mayAddMeals = async () => {
    await start();
    return (await load().getGrantedPermissions()).some((g) => g.accessType === 'write' && g.recordType === 'Nutrition');
  };

  return {
    name: 'Health Connect',
    mayAddMeals,
    askMeals: async () => {
      if (await mayAddMeals()) return true;
      await load().requestPermission([{ accessType: 'write', recordType: 'Nutrition' }]);
      return mayAddMeals();
    },
    addMeal: async ({ id, name, at, kcal, protein_g, carbs_g, fat_g }) => {
      await start();
      const hc = load();
      const hour = at.getHours();
      const grams = (value: number | null) => (value == null ? undefined : ({ value, unit: 'grams' } as const));
      await hc.insertRecords([
        {
          recordType: 'Nutrition',
          // A meal takes time in Health Connect, and it may not end later than now.
          startTime: new Date(at.getTime() - 60_000).toISOString(),
          endTime: at.toISOString(),
          name,
          mealType: hour < 11 ? hc.MealType.BREAKFAST : hour < 16 ? hc.MealType.LUNCH : hc.MealType.DINNER,
          energy: kcal == null ? undefined : { value: kcal, unit: 'kilocalories' },
          protein: grams(protein_g),
          totalCarbohydrate: grams(carbs_g),
          totalFat: grams(fat_g),
          metadata: { clientRecordId: `rooftap-meal-${id}`, recordingMethod: hc.RecordingMethod.RECORDING_METHOD_MANUAL_ENTRY },
        },
      ]);
    },
    status: async () => {
      const hc = load();
      const now = await hc.getSdkStatus();
      missing = now !== hc.SdkAvailabilityStatus.SDK_AVAILABLE;
      return missing ? 'missing' : 'ready';
    },
    granted: async () => {
      await start();
      return readable(await load().getGrantedPermissions());
    },
    ask: async (kinds) => {
      await start();
      await load().requestPermission(kinds.flatMap((k) => NEEDS[k].map((recordType) => ({ accessType: 'read', recordType }) as Permission)));
      // The answer holds only what this ask was about.
      return readable(await load().getGrantedPermissions());
    },
    read: async (kinds, since) => {
      await start();
      const hc = load();
      const endTime = new Date().toISOString();
      const startTime = since.toISOString();
      const granted = await hc.getGrantedPermissions();
      const far = granted.some((g) => g.accessType === 'read' && g.recordType === 'Distance');
      const daily = { timeRangeSlicer: { period: 'DAYS', length: 1 } } as const;
      // A night belongs to the day it ends on, and an afternoon nap to its own, so these days begin at six in the evening.
      const evening = new Date(since.getFullYear(), since.getMonth(), since.getDate() - 1, 18).toISOString();
      const [workouts, steps, sleep] = await Promise.all([
        kinds.includes('workouts') ? readWorkouts(hc, startTime, endTime, far) : undefined,
        kinds.includes('steps') ? hc.aggregateGroupByPeriod({ recordType: 'Steps', ...daily, timeRangeFilter: { operator: 'between', startTime, endTime } }) : undefined,
        kinds.includes('sleep') ? hc.aggregateGroupByPeriod({ recordType: 'SleepSession', ...daily, timeRangeFilter: { operator: 'between', startTime: evening, endTime } }) : undefined,
      ]);
      return {
        ...(workouts ? { workouts } : {}),
        ...(steps ? { steps: steps.map((s) => ({ day: localDay(s.startTime), count: s.result.COUNT_TOTAL })) } : {}),
        ...(sleep ? { sleep: sleep.map((s) => ({ day: localDay(s.startTime, 1), minutes: s.result.SLEEP_DURATION_TOTAL / 60 })) } : {}),
      };
    },
    open: () => {
      if (missing) void Linking.openURL(STORE_PAGE).catch(() => {} /* no store app on this phone */);
      else load().openHealthConnectSettings();
    },
  };
}

const here = Platform.OS === 'android' && !!TurboModuleRegistry.get('HealthConnect');
export const phoneHealth: PhoneHealth | null = here ? healthConnect(() => require('react-native-health-connect') as HealthConnect) : null;
