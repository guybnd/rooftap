import { describe, expect, it } from 'vitest';
import { stableUuid } from '../../stable-id';
import { dayId, kindOfExercise, planPhoneSync, withoutTwins, workoutId, type HeldHealth, type PhoneWorkout } from './phone-health';

const owner = { groupId: 'g', userId: 'u' };
const none: HeldHealth = { workouts: [], days: [] };
const run = (over: Partial<PhoneWorkout> = {}): PhoneWorkout => ({ type: 56, start: '2026-12-31T06:00:20.000Z', end: '2026-12-31T06:31:20.000Z', metres: 5203.4, ...over });
const plan = (over: Partial<Parameters<typeof planPhoneSync>[0]>) => planPhoneSync({ owner, first: '2026-12-02', reading: {}, held: none, sent: [], dropped: [], revive: false, ...over });

describe('stableUuid', () => {
  it('is one uuid per text', () => {
    expect(stableUuid('a')).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(stableUuid('a')).toBe(stableUuid('a'));
    expect(new Set(Array.from({ length: 5000 }, (_, i) => stableUuid(`health-day|g|u|${i}`))).size).toBe(5000);
  });
});

describe('what the phone sends', () => {
  it('writes a workout with its kind, day, length and distance', () => {
    const p = plan({ reading: { workouts: [run()] } });
    expect(p.workouts).toEqual([
      { id: workoutId(owner, run().start), group_id: 'g', user_id: 'u', kind: 'run', day: expect.stringMatching(/^2026-12-3[01]$/), started_at: run().start, minutes: 31, distance_m: 5203, source: 'health-connect', deleted: false },
    ]);
    expect(p.sent).toEqual([p.workouts[0].id]);
    expect([kindOfExercise(70), kindOfExercise(74), kindOfExercise(8), kindOfExercise(79), kindOfExercise(83), kindOfExercise(999)]).toEqual(['gym', 'swim', 'ride', 'walk', 'other', 'other']);
  });

  it('writes nothing again while nothing changed, and a change once', () => {
    const [row] = plan({ reading: { workouts: [run()] } }).workouts;
    const held = { ...none, workouts: [row] };
    expect(plan({ reading: { workouts: [run()] }, held }).workouts).toEqual([]);
    expect(plan({ reading: { workouts: [run({ metres: 5400 })] }, held }).workouts).toMatchObject([{ id: row.id, distance_m: 5400 }]);
  });

  it('counts one run that two apps wrote down once, with its distance', () => {
    const twin = run({ start: '2026-12-31T06:01:00.000Z', end: '2026-12-31T06:30:00.000Z', metres: 5100 });
    expect(withoutTwins([twin, run({ metres: null })])).toEqual([run({ metres: 5100 })]);
    // A swim right after the run is its own workout.
    expect(withoutTwins([run(), run({ type: 74, start: '2026-12-31T06:31:00.000Z', end: '2026-12-31T07:00:00.000Z' })])).toHaveLength(2);
  });

  it('leaves a workout the person deleted alone, until they turn it on again', () => {
    const [row] = plan({ reading: { workouts: [run()] } }).workouts;
    const held = { ...none, workouts: [{ ...row, deleted: true }] };
    expect(plan({ reading: { workouts: [run()] }, held }).workouts).toEqual([]);
    expect(plan({ reading: { workouts: [run()] }, held, revive: true }).workouts).toHaveLength(1);
  });

  it('takes away what is gone from this phone, and never what another phone sent', () => {
    const held = { ...none, workouts: ['mine', 'other phone', 'edge'].map((id) => ({ id, day: id === 'edge' ? '2026-12-02' : '2026-12-20', started_at: null, source: 'health-connect' as const, kind: 'run', minutes: 9, distance_m: null, deleted: false })) };
    expect(plan({ reading: { workouts: [] }, held, sent: ['mine', 'long gone', 'edge'] })).toMatchObject({ gone: ['mine'], sent: [] });
    // Workouts were not read this time: nothing is known to be gone.
    expect(plan({ reading: { steps: [] }, held, sent: ['mine'] })).toMatchObject({ gone: [], sent: ['mine'] });
  });

  it('puts steps and sleep of a day in one row, and keeps the fuller number', () => {
    const day = '2026-12-30';
    const id = dayId(owner, day);
    const both = plan({ reading: { steps: [{ day, count: 8420 }], sleep: [{ day, minutes: 430.4 }, { day: '2026-12-29', minutes: 0 }] } });
    expect(both.days).toEqual([{ id, group_id: 'g', user_id: 'u', day, steps: 8420, sleep_minutes: 430, deleted: false }]);
    const held = { ...none, days: [{ id, steps: 9000, sleep_minutes: 430, deleted: false }] };
    expect(plan({ reading: { steps: [{ day, count: 8420 }] }, held }).days).toEqual([]);
    expect(plan({ reading: { steps: [{ day, count: 9100 }] }, held }).days).toMatchObject([{ steps: 9100, sleep_minutes: 430 }]);
    expect(plan({ reading: { steps: [{ day, count: 8420 }] }, held: { ...none, days: [{ id, steps: null, sleep_minutes: null, deleted: true }] } }).days).toMatchObject([{ steps: 8420, deleted: false }]);
  });

  it('counts a workout that was typed in as well once, and brings the phone\'s back when the typed one goes', () => {
    const [row] = plan({ reading: { workouts: [run()] } }).workouts;
    const typed = { ...row, id: 'typed', started_at: null, minutes: 30, source: 'hand' as const };
    expect(plan({ reading: { workouts: [run()] }, held: { ...none, workouts: [typed] } })).toMatchObject({ workouts: [], gone: [] });
    const both = plan({ reading: { workouts: [run()] }, held: { ...none, workouts: [typed, row] } });
    expect(both).toMatchObject({ workouts: [], gone: [row.id], dropped: [row.id] });
    const after = { ...none, workouts: [{ ...typed, deleted: true }, { ...row, deleted: true }] };
    expect(plan({ reading: { workouts: [run()] }, held: after, dropped: both.dropped })).toMatchObject({ workouts: [{ id: row.id }], dropped: [] });
    // A second run that day is another one.
    const evening = run({ start: '2026-12-31T06:40:00.000Z', end: '2026-12-31T07:11:00.000Z' });
    expect(plan({ reading: { workouts: [run(), evening] }, held: { ...none, workouts: [typed] } }).workouts).toHaveLength(1);
  });

  it('writes one row for a false start and the run in the same minute', () => {
    const p = plan({ reading: { workouts: [run({ start: '2026-12-31T06:00:02.000Z', end: '2026-12-31T06:00:35.000Z' }), run({ start: '2026-12-31T06:00:45.000Z' })] } });
    expect(p.workouts).toMatchObject([{ minutes: 31 }]);
  });

  it('leaves a distance that this phone cannot read', () => {
    const [row] = plan({ reading: { workouts: [run()] } }).workouts;
    expect(plan({ reading: { workouts: [run({ metres: null })] }, held: { ...none, workouts: [row] } }).workouts).toEqual([]);
  });

  it('knows its rows after a move to another household, also the deleted ones, which keep no start', () => {
    const day = '2026-12-30';
    const reading = { workouts: [run()], steps: [{ day, count: 100 }] };
    const held = plan({ reading });
    const moved = { reading, owner: { groupId: 'other', userId: 'u' } };
    expect(plan({ ...moved, held })).toMatchObject({ workouts: [], days: [] });
    const wiped = { ...held.workouts[0], deleted: true, started_at: null, kind: 'other', minutes: 0, distance_m: null };
    expect(plan({ ...moved, held: { ...held, workouts: [wiped] } }).workouts).toEqual([]);
    // Undo wrote it again under another id: still the one workout.
    expect(plan({ ...moved, held: { ...held, workouts: [wiped, { ...held.workouts[0], id: 'undone' }] }, revive: true }).workouts).toEqual([]);
  });

  it('pairs a typed workout with the one closest to it', () => {
    const morning = run({ end: '2026-12-31T06:30:20.000Z' });
    const evening = run({ start: '2026-12-31T06:40:00.000Z', end: '2026-12-31T07:12:00.000Z' });
    const [row] = plan({ reading: { workouts: [morning] } }).workouts;
    const typed = { ...row, id: 'typed', started_at: null, source: 'hand' as const };
    expect(plan({ reading: { workouts: [morning, evening] }, held: { ...none, workouts: [typed] } }).workouts).toMatchObject([{ minutes: 32 }]);
  });

  it('forgets what it took away once that is back, so a delete by the person stays', () => {
    const [row] = plan({ reading: { workouts: [run()] } }).workouts;
    expect(plan({ reading: { workouts: [run()] }, held: { ...none, workouts: [row] }, dropped: [row.id] }).dropped).toEqual([]);
  });
});
