// When a to-do sits in a connected Google Calendar
// (supabase/functions/_shared/google-event-times.ts). Google refuses a
// malformed time, and the push only logs that, so a break here is silent.
import { describe, expect, it } from 'vitest';
import { replacesTime, todoEventTimes } from '../../../supabase/functions/_shared/google-event-times';

const ZONE = 'Australia/Sydney';

describe('a to-do in Google Calendar', () => {
  it('sends a time from the database, which carries seconds, as a time Google accepts', () => {
    expect(todoEventTimes({ due_date: '2026-12-24', due_time: '18:05:00' }, null, ZONE)).toEqual({
      start: { dateTime: '2026-12-24T18:05:00', timeZone: ZONE },
      end: { dateTime: '2026-12-24T18:35:00', timeZone: ZONE },
    });
  });

  it('runs past midnight into the next day', () => {
    expect(todoEventTimes({ due_date: '2026-12-31', due_time: '23:45' }, null, ZONE).end.dateTime).toBe('2027-01-01T00:15:00');
  });

  it('is all day with no time, or a block at the usual time when that is chosen', () => {
    const todo = { due_date: '2026-12-31', due_time: null };
    expect(todoEventTimes(todo, null, ZONE)).toEqual({ start: { date: '2026-12-31' }, end: { date: '2027-01-01' } });
    const block = { calendar_todo_mode: 'timed_block', calendar_todo_default_time: '08:30', calendar_todo_default_duration_minutes: 60 };
    expect(todoEventTimes(todo, block, ZONE)).toEqual({
      start: { dateTime: '2026-12-31T08:30:00', timeZone: ZONE },
      end: { dateTime: '2026-12-31T09:30:00', timeZone: ZONE },
    });
  });

  it('clears the other kind of time on an update, so a to-do can gain or lose its time', () => {
    expect(replacesTime({ date: '2026-12-31' })).toEqual({ date: '2026-12-31', dateTime: null });
    expect(replacesTime({ dateTime: '2026-12-31T08:30:00', timeZone: ZONE })).toEqual({
      date: null,
      dateTime: '2026-12-31T08:30:00',
      timeZone: ZONE,
    });
  });
});
