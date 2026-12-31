// What Rooftap asks Health Connect for, and what it makes of the answers.
import { describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({ Platform: { OS: 'android' }, TurboModuleRegistry: { get: () => null }, Linking: { openURL: vi.fn(async () => {}) } }));

import { Linking } from 'react-native';
import { healthConnect, phoneHealth } from './phone-health';

const read = (recordType: string) => ({ accessType: 'read', recordType });

function pretend(granted: ReturnType<typeof read>[] = [], status = 3) {
  const calls: Record<string, unknown[]> = {};
  const hc = {
    SdkAvailabilityStatus: { SDK_AVAILABLE: 3 },
    MealType: { BREAKFAST: 1, LUNCH: 2, DINNER: 3 },
    RecordingMethod: { RECORDING_METHOD_MANUAL_ENTRY: 3 },
    insertRecords: vi.fn(async () => ['id']),
    initialize: vi.fn(async () => true),
    getSdkStatus: async () => status,
    getGrantedPermissions: async () => granted,
    requestPermission: vi.fn(async () => []),
    openHealthConnectSettings: vi.fn(),
    readRecords: vi.fn(async (_: string, o: { pageToken?: string }) =>
      o.pageToken
        ? { records: [{ exerciseType: 70, startTime: 'b', endTime: 'b2' }] }
        : { records: [{ exerciseType: 56, startTime: 'a', endTime: 'a2' }], pageToken: 'next' },
    ),
    aggregateRecord: vi.fn(async (o: { timeRangeFilter: { startTime: string } }) => ({ DISTANCE: { inMeters: o.timeRangeFilter.startTime === 'a' ? 5200 : 0 } })),
    aggregateGroupByPeriod: vi.fn(async (o: { recordType: string; timeRangeFilter: { startTime: string } }) => {
      calls[o.recordType] = [o.timeRangeFilter.startTime];
      return o.recordType === 'Steps'
        ? [{ startTime: '2026-12-30T00:00', endTime: '2026-12-31T00:00', result: { COUNT_TOTAL: 8420 } }]
        : [{ startTime: '2026-12-30T18:00', endTime: '2026-12-31T18:00', result: { SLEEP_DURATION_TOTAL: 25800 } }];
    }),
  };
  return { hc, calls, phone: healthConnect(() => hc as never) };
}

describe('Health Connect', () => {
  it('is null in an app without the native part', () => {
    expect(phoneHealth).toBeNull();
  });

  it('asks only for what the kind needs, and never for heart rate or routes', async () => {
    const { hc, phone } = pretend([read('ExerciseSession'), read('SleepSession')]);
    expect(await phone.ask(['workouts'])).toEqual(['workouts', 'sleep']);
    expect(hc.requestPermission).toHaveBeenCalledWith([read('ExerciseSession'), read('Distance')]);
    await phone.ask(['steps', 'sleep']);
    expect(hc.requestPermission).toHaveBeenLastCalledWith([read('Steps'), read('SleepSession')]);
  });

  it('reads every page of workouts, with a distance where there is one', async () => {
    const { phone } = pretend([read('ExerciseSession'), read('Distance')]);
    expect(await phone.read(['workouts'], new Date(2026, 11, 2))).toEqual({
      workouts: [
        { type: 56, start: 'a', end: 'a2', metres: 5200 },
        { type: 70, start: 'b', end: 'b2', metres: null },
      ],
    });
  });

  it('leaves the distance out when only that was refused', async () => {
    const { hc, phone } = pretend([read('ExerciseSession')]);
    expect((await phone.read(['workouts'], new Date(2026, 11, 2))).workouts).toHaveLength(2);
    expect(hc.aggregateRecord).not.toHaveBeenCalled();
  });

  it('counts steps from midnight, and a night to the day it ends on', async () => {
    const { phone, calls } = pretend([read('Steps'), read('SleepSession')]);
    expect(await phone.read(['steps', 'sleep'], new Date(2026, 11, 2))).toEqual({ steps: [{ day: '2026-12-30', count: 8420 }], sleep: [{ day: '2026-12-31', minutes: 430 }] });
    expect(calls).toEqual({ Steps: [new Date(2026, 11, 2).toISOString()], SleepSession: [new Date(2026, 11, 1, 18).toISOString()] });
  });

  it('starts again after a start that failed', async () => {
    const { hc, phone } = pretend();
    hc.initialize.mockResolvedValueOnce(false);
    await phone.granted();
    await phone.granted();
    await phone.granted();
    expect(hc.initialize).toHaveBeenCalledTimes(2);
  });

  it('adds one serving of a meal, once per cook, and asks for that alone', async () => {
    const { hc, phone } = pretend([read('Steps')]);
    expect(await phone.askMeals()).toBe(false);
    expect(hc.requestPermission).toHaveBeenCalledWith([{ accessType: 'write', recordType: 'Nutrition' }]);
    const at = new Date(2026, 11, 31, 19, 5);
    await phone.addMeal({ id: 'cook', name: 'Steak', at, kcal: 640, protein_g: 46, carbs_g: null, fat_g: 0 });
    expect(hc.insertRecords).toHaveBeenCalledWith([
      expect.objectContaining({ recordType: 'Nutrition', name: 'Steak', mealType: 3, endTime: at.toISOString(), energy: { value: 640, unit: 'kilocalories' }, protein: { value: 46, unit: 'grams' }, totalCarbohydrate: undefined, totalFat: { value: 0, unit: 'grams' }, metadata: { clientRecordId: 'rooftap-meal-cook', recordingMethod: 3 } }),
    ]);
    const may = pretend([{ accessType: 'write', recordType: 'Nutrition' }]);
    expect(await may.phone.askMeals()).toBe(true);
    expect(may.hc.requestPermission).not.toHaveBeenCalled();
  });

  it('opens the app shop when the store is missing, else its settings', async () => {
    const gone = pretend([], 1);
    expect(await gone.phone.status()).toBe('missing');
    gone.phone.open();
    expect(Linking.openURL).toHaveBeenCalledWith(expect.stringContaining('com.google.android.apps.healthdata'));
    const there = pretend();
    expect(await there.phone.status()).toBe('ready');
    there.phone.open();
    expect(there.hc.openHealthConnectSettings).toHaveBeenCalled();
  });
});
