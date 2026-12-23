// Which days an event covers (event-days.ts), and that the push functions'
// twin (supabase/functions/_shared/event-days.ts) says the same.
import { afterEach, describe, expect, it } from 'vitest';
import * as twin from '../../../supabase/functions/_shared/event-days';
import { eventCoversDay, eventDays, type EventSpan } from './event-days';

const ZONES = ['UTC', 'Australia/Melbourne', 'Australia/Brisbane', 'Pacific/Auckland', 'Europe/Berlin', 'America/New_York', 'America/Los_Angeles', 'Pacific/Honolulu'];

/** Christmas Day as each kind of maker stores it. */
const CHRISTMAS: [string, EventSpan][] = [
  ['a Melbourne phone', { starts_at: '2026-12-24T13:00:00Z', is_all_day: true }],
  ['an Auckland phone', { starts_at: '2026-12-24T11:00:00+00:00', is_all_day: true }],
  ['a Los Angeles phone', { starts_at: '2026-12-25T08:00:00Z', is_all_day: true }],
  ['a Honolulu phone', { starts_at: '2026-12-25T10:00:00Z', is_all_day: true }],
  ['Google', { starts_at: '2026-12-25T00:00:00Z', ends_at: '2026-12-26T00:00:00Z', is_all_day: true }],
];

describe('eventDays', () => {
  const tz = process.env.TZ;
  afterEach(() => {
    process.env.TZ = tz;
  });

  it.each(CHRISTMAS)('keeps an all-day event from %s on its own date for every reader', (_maker, event) => {
    for (const zone of ZONES) {
      expect(eventDays(event, zone), zone).toEqual({ first: '2026-12-25', last: '2026-12-25' });
      process.env.TZ = zone;
      expect(eventDays(event), `device in ${zone}`).toEqual({ first: '2026-12-25', last: '2026-12-25' });
    }
  });

  it('covers every day of a trip, whose end is the midnight after its last day', () => {
    const trip = { starts_at: '2026-12-27T00:00:00Z', ends_at: '2026-12-31T00:00:00Z', is_all_day: true };
    expect(eventDays(trip, 'America/Los_Angeles')).toEqual({ first: '2026-12-27', last: '2026-12-30' });
    expect(eventCoversDay(trip, '2026-12-30', 'Australia/Melbourne')).toBe(true);
    expect(eventCoversDay(trip, '2026-12-31', 'Australia/Melbourne')).toBe(false);
  });

  it('reads a timed event on the reader’s clock, an end at midnight left out', () => {
    const late = { starts_at: '2026-12-25T09:00:00Z', ends_at: '2026-12-25T13:00:00Z' }; // 8 PM to midnight in Melbourne
    expect(eventDays(late, 'Australia/Melbourne')).toEqual({ first: '2026-12-25', last: '2026-12-25' });
    expect(eventDays({ ...late, ends_at: '2026-12-25T14:00:00Z' }, 'Australia/Melbourne').last).toBe('2026-12-26');
    expect(eventDays({ starts_at: '2026-12-24T22:00:00Z', ends_at: null }, 'Australia/Melbourne').first).toBe('2026-12-25');
  });

  it('the push functions’ twin agrees', () => {
    const events: EventSpan[] = [
      ...CHRISTMAS.map(([, e]) => e),
      { starts_at: '2026-12-27T00:00:00Z', ends_at: '2026-12-31T00:00:00Z', is_all_day: true },
      { starts_at: '2026-12-25T09:00:00Z', ends_at: '2026-12-25T13:00:00Z' },
      { starts_at: '2026-12-25T20:00:00Z', ends_at: '2026-12-28T05:00:00Z' },
      { starts_at: '2026-12-25T20:00:00Z', ends_at: '2026-12-25T10:00:00Z' },
    ];
    for (const zone of ZONES) for (const e of events) expect(twin.eventDays(e, zone)).toEqual(eventDays(e, zone));
  });
});
