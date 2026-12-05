import { describe, expect, it } from 'vitest';
import { computeDayOverlapLayout } from './calendar-overlap';
import type { Appointment, GoogleCalendarEventWithAttribution } from '../../types';

describe('computeDayOverlapLayout', () => {
  it('puts a 7:00 calendar event and a 7:15 viewing side by side', () => {
    const at = (h: number, m: number) => new Date(2026, 11, 5, h, m).toISOString();
    const out = computeDayOverlapLayout({
      appointments: [{ id: 'a', scheduled_at: at(19, 15) } as Appointment],
      durationMinutes: 60,
      calendar: [{ id: 'c', starts_at: at(19, 0), ends_at: at(20, 0), is_all_day: false } as GoogleCalendarEventWithAttribution],
      events: [],
    });
    expect(out.appointments[0].totalCols).toBe(2);
    expect(out.calendar[0].totalCols).toBe(2);
    expect(out.appointments[0].col).not.toBe(out.calendar[0].col);
  });
});
