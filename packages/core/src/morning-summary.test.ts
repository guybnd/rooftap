// The morning summary push: when it is due and what it says
// (supabase/functions/_shared/morning-summary.ts), and the apps' view of its
// settings (morning-summary.ts). The Edge Function only loads rows and sends,
// so a break here is a silent one.
import { describe, expect, it } from 'vitest';
import {
  MORNING_SUMMARY_DEFAULT_AT as TWIN_DEFAULT_AT,
  MORNING_SUMMARY_MAX_OVERDUE,
  buildMorningSummary,
  eventIsForReader,
  morningSummaryAt,
  morningSummaryDue,
  morningSummaryPush,
  taskIsForReader,
  type MorningSummaryInput,
} from '../../../supabase/functions/_shared/morning-summary';
import { MORNING_SUMMARY_DEFAULT_AT, morningSummaryColumns, morningSummaryPrefs, morningSummaryTimeLabel } from './morning-summary';

const ME = 'guy';
const SYD = 'Australia/Sydney';

function input(over: Partial<MorningSummaryInput> = {}): MorningSummaryInput {
  return { userId: ME, today: '2026-12-07', timeZone: SYD, tasks: [], events: [], ...over };
}

describe('morningSummaryDue', () => {
  // 2026-12-06T20:30Z is 7:30 am on Dec 7 in Sydney (daylight time, UTC+11).
  const at730 = new Date('2026-12-06T20:30:00Z');

  it('sends from the person’s time, on their local date, for two hours', () => {
    expect(morningSummaryDue(null, new Date('2026-12-06T20:15:00Z'), SYD)).toBeNull();
    expect(morningSummaryDue(null, at730, SYD)).toBe('2026-12-07');
    expect(morningSummaryDue(null, new Date('2026-12-06T22:30:00Z'), SYD)).toBe('2026-12-07');
    expect(morningSummaryDue(null, new Date('2026-12-06T22:45:00Z'), SYD)).toBeNull();
  });

  it('follows the picked time and time zone, and stays off when turned off', () => {
    expect(morningSummaryDue({ morning_summary_at: '06:00' }, new Date('2026-12-06T19:00:00Z'), SYD)).toBe('2026-12-07');
    expect(morningSummaryDue(null, new Date('2026-12-07T07:30:00Z'), 'Europe/London')).toBe('2026-12-07');
    expect(morningSummaryDue({ morning_summary: false }, at730, SYD)).toBeNull();
  });

  it('treats a bad time as the default', () => {
    expect(morningSummaryAt({ morning_summary_at: '25:99' })).toBe('07:30');
    expect(morningSummaryAt({ morning_summary_at: '08:15:00' })).toBe('08:15');
  });
});

describe('whose items', () => {
  it('to-dos: mine, or nobody’s unless Just me', () => {
    const base = { title: 'x', due_date: '2026-12-07' };
    expect(taskIsForReader({ ...base, assigned_to: ME }, ME)).toBe(true);
    expect(taskIsForReader({ ...base, assigned_to: 'tegan', assignees: ['tegan', ME] }, ME)).toBe(true);
    expect(taskIsForReader({ ...base, assigned_to: 'tegan' }, ME)).toBe(false);
    expect(taskIsForReader({ ...base }, ME)).toBe(true);
    expect(taskIsForReader({ ...base, private: true }, ME)).toBe(false);
  });

  it('events: private ones only for their maker, ones with people only for them', () => {
    const base = { title: 'x', starts_at: '2026-12-06T22:00:00Z' };
    expect(eventIsForReader({ ...base }, ME)).toBe(true);
    expect(eventIsForReader({ ...base, private: true, created_by: 'tegan' }, ME)).toBe(false);
    expect(eventIsForReader({ ...base, private: true, created_by: ME }, ME)).toBe(true);
    expect(eventIsForReader({ ...base, assigned_to: 'tegan' }, ME)).toBe(false);
  });
});

describe('buildMorningSummary', () => {
  it('lists an all-day event on its own date, not the day before', () => {
    // 26 Dec as a Sydney phone stores it: local midnight, 13:00 UTC on the 25th.
    const events = [{ title: 'Boxing Day lunch', starts_at: '2026-12-25T13:00:00Z', is_all_day: true }];
    expect(buildMorningSummary(input({ today: '2026-12-26', events })).lines).toEqual(['All day: Boxing Day lunch']);
    expect(buildMorningSummary(input({ today: '2026-12-25', events })).quiet).toBe(true);
  });

  it('lists an event under way since an earlier day as all day', () => {
    const events = [{ title: 'Camping', starts_at: '2026-12-05T04:00:00Z', ends_at: '2026-12-08T04:00:00Z' }];
    expect(buildMorningSummary(input({ events })).lines).toEqual(['All day: Camping']);
  });

  it('lists the day in order, with every overdue to-do', () => {
    const s = buildMorningSummary(
      input({
        weather: '18 to 24°, clear',
        occasions: ['Mum’s birthday'],
        events: [{ title: 'Dentist', starts_at: '2026-12-06T23:30:00Z' }],
        tasks: [
          { title: 'Upload rego', due_date: '2026-12-07', assigned_to: 'tegan' },
          { title: 'Pay rent', due_date: '2026-12-07', due_time: '17:00', assigned_to: ME },
          { title: 'Apartment fixing', due_date: '2026-11-25', assigned_to: ME },
          { title: 'Medicare', due_date: '2026-12-02', assigned_to: ME },
          { title: 'Birthday from brothers', due_date: '2026-12-08', assigned_to: ME },
          { title: 'Buy blankets', due_date: '2026-12-08', assigned_to: ME },
        ],
        bins: { names: 'General bin', out: false },
        dinner: 'Lasagne',
      }),
    );
    expect(s.quiet).toBe(false);
    expect(s.title).toBe('Today: Mum’s birthday, 1 event, 1 due, 2 overdue, bins tonight');
    expect(s.lines).toEqual([
      'Weather: 18 to 24°, clear',
      'Today: Mum’s birthday',
      '10:30am: Dentist',
      'Due 5:00pm: Pay rent',
      'Overdue: Medicare',
      'Overdue: Apartment fixing',
      'Tonight: General bin goes out',
      'Dinner: Lasagne',
      'Tomorrow: Birthday from brothers and 1 more',
    ]);
  });

  it('says when the bins are already out, and keeps the title short', () => {
    const s = buildMorningSummary(input({ bins: { names: 'General bin', out: true } }));
    expect(s.lines).toEqual(['Tonight: General bin, already out']);
    expect(s.quiet).toBe(false);
  });

  it('counts the overdue past the cap', () => {
    const tasks = Array.from({ length: MORNING_SUMMARY_MAX_OVERDUE + 3 }, (_, i) => ({
      title: `Old ${i}`,
      due_date: '2026-11-01',
      assigned_to: ME,
    }));
    const s = buildMorningSummary(input({ tasks }));
    expect(s.lines.filter((l) => l.startsWith('Overdue: Old'))).toHaveLength(MORNING_SUMMARY_MAX_OVERDUE);
    expect(s.lines.at(-1)).toBe('Overdue: 3 more');
  });

  it('never lists a to-do waiting on someone as overdue (HOUP-837)', () => {
    const tasks = [
      { title: 'Waiting', due_date: '2026-12-01', assigned_to: ME, waiting_since: '2026-12-03T00:00:00Z' },
      { title: 'Due after the wait began', due_date: '2026-12-05', assigned_to: ME, waiting_since: '2026-12-03T00:00:00Z' },
      { title: 'Late', due_date: '2026-12-05', assigned_to: ME },
    ];
    const s = buildMorningSummary(input({ tasks }));
    expect(s.lines.filter((l) => l.startsWith('Overdue:'))).toEqual(['Overdue: Late']);
  });

  it('a quiet day: weather alone does not count', () => {
    const s = buildMorningSummary(input({ weather: 'clear', tasks: [{ title: 'Theirs', due_date: '2026-12-07', assigned_to: 'tegan' }] }));
    expect(s).toEqual({ title: 'Nothing due today', lines: ['Clear. Enjoy the free day.'], quiet: true });
  });

  it('the push opens Home, once per person per day', () => {
    expect(morningSummaryPush(ME, '2026-12-07', { title: 't', lines: ['a', 'b'] })).toEqual({
      title: 't',
      body: 'a\nb',
      url: '/',
      tag: 'morning-guy-2026-12-07',
    });
  });
});

describe('the apps’ settings', () => {
  it('defaults: on, 7:30, quiet days too, written by the Assistant', () => {
    expect(morningSummaryPrefs(null)).toEqual({ on: true, at: '07:30', quiet: true, ai: true });
    expect(morningSummaryPrefs({ morning_summary: false, morning_summary_at: '06:45:00', morning_summary_quiet: false, morning_summary_ai: false })).toEqual({
      on: false,
      at: '06:45',
      quiet: false,
      ai: false,
    });
  });

  it('agrees with the server on the default time', () => {
    expect(MORNING_SUMMARY_DEFAULT_AT).toBe(TWIN_DEFAULT_AT);
    for (const at of [null, '06:00', '23:59', 'bad']) {
      expect(morningSummaryPrefs({ morning_summary_at: at }).at).toBe(morningSummaryAt({ morning_summary_at: at }));
    }
  });

  it('writes only what changed, and labels the time', () => {
    expect(morningSummaryColumns({ at: '06:30:00' })).toEqual({ morning_summary_at: '06:30' });
    expect(morningSummaryColumns({ on: false, ai: true })).toEqual({ morning_summary: false, morning_summary_ai: true });
    expect(morningSummaryTimeLabel('07:30')).toBe('7:30 am');
    expect(morningSummaryTimeLabel('12:05')).toBe('12:05 pm');
    expect(morningSummaryTimeLabel('00:00')).toBe('12:00 am');
  });
});
