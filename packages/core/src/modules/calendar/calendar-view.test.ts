import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Apartment, Appointment, GoogleCalendarEventWithAttribution, GroupEvent, HouseholdTask } from '../../types';
import type { CalendarEntry } from '../../slots/types';
import {
  CALENDAR_DEFAULT_HOUR,
  calendarAgenda,
  calendarAgendaLine,
  calendarDayCount,
  calendarDayHasItems,
  calendarOpenHour,
  filterApartments,
  formatClockTime,
  formatHourLabel,
  formatWallClock,
  heroDayLabel,
  isSameLocalDay,
  timedStartHours,
} from './calendar-view';
import { calendarEventWhen } from './events';
import { setAppLocaleRegion } from '../../locale';

// These labels are pinned to a US household; locale.test.ts covers how labels follow the region.
beforeAll(() => setAppLocaleRegion('US'));
afterAll(() => setAppLocaleRegion(null));

// Local wall-clock instants, so the tests hold in any time zone.
const at = (day: number, hour = 0, minute = 0) => new Date(2026, 9, day, hour, minute).toISOString();
const day = (d: number) => new Date(2026, 9, d);

const appointment = (id: string, scheduled_at: string, extra: Partial<Appointment> = {}) =>
  ({ id, apartment_id: 'a1', scheduled_at, status: 'scheduled', ...extra }) as Appointment;
const event = (id: string, starts_at: string, extra: Partial<GroupEvent> = {}) =>
  ({ id, title: id, starts_at, ends_at: null, is_all_day: false, ...extra }) as GroupEvent;
const gcal = (id: string, starts_at: string, extra: Partial<GoogleCalendarEventWithAttribution> = {}) =>
  ({ id, title: id, starts_at, ends_at: null, is_all_day: false, ...extra }) as GoogleCalendarEventWithAttribution;
const task = (id: string, due_date: string | null, due_time: string | null = null) =>
  ({ id, title: id, due_date, due_time }) as HouseholdTask;
const apartment = (id: string, address: string, suburb: string | null = null) => ({ id, address, suburb }) as Apartment;

describe('day helpers', () => {
  it('matches the same local day only', () => {
    expect(isSameLocalDay(new Date(2026, 9, 23, 0, 1), new Date(2026, 9, 23, 23, 59))).toBe(true);
    expect(isSameLocalDay(new Date(2026, 9, 23), new Date(2026, 9, 24))).toBe(false);
  });

  it('formats clock times and hour labels', () => {
    expect(formatClockTime(new Date(2026, 9, 23, 16, 30))).toBe('4:30 PM');
    expect(formatWallClock('09:05')).toBe('9:05 AM');
    expect(formatHourLabel(0)).toBe('12 AM');
    expect(formatHourLabel(12)).toBe('12 PM');
    expect(formatHourLabel(15)).toBe('3 PM');
  });

  it('words the Hero day', () => {
    const now = new Date(2026, 9, 23, 10); // a Friday
    expect(heroDayLabel(day(23), now)).toBe('on today');
    expect(heroDayLabel(day(24), now)).toBe('on tomorrow');
    expect(heroDayLabel(day(22), now)).toBe('on yesterday');
    expect(heroDayLabel(day(27), now)).toBe('on Tuesday');
    expect(heroDayLabel(day(30), now)).toBe('on Oct 30');
    expect(heroDayLabel(day(20), now)).toBe('on Oct 20');
  });

  it('filters apartments by address or suburb', () => {
    const list = [apartment('1', '12 Smith St', 'Fitzroy'), apartment('2', '4 Oak Ave', null)];
    expect(filterApartments(list, '  ')).toBe(list);
    expect(filterApartments(list, 'fitz').map((a) => a.id)).toEqual(['1']);
    expect(filterApartments(list, 'OAK').map((a) => a.id)).toEqual(['2']);
  });
});

describe('calendarDayHasItems and calendarDayCount', () => {
  const sources = {
    appointments: [appointment('v', at(20, 10))],
    groupEvents: [event('trip', at(21, 9), { ends_at: at(23, 17) })],
    calendarEvents: [gcal('g', at(24, 8))],
    tasks: [task('t', '2026-10-25')],
  };

  it('sees every kind of item, a due to-do and a spanned event included', () => {
    expect(calendarDayHasItems(day(20), sources)).toBe(true);
    expect(calendarDayHasItems(day(22), sources)).toBe(true);
    expect(calendarDayHasItems(day(24), sources)).toBe(true);
    expect(calendarDayHasItems(day(25), sources)).toBe(true);
    expect(calendarDayHasItems(day(26), sources)).toBe(false);
  });

  it('counts viewings and events but not to-dos', () => {
    expect(calendarDayCount(day(22), sources)).toBe(1);
    expect(calendarDayCount(day(25), sources)).toBe(0);
    expect(calendarDayCount(day(20), { ...sources, calendarEvents: [gcal('g2', at(20, 12))] })).toBe(2);
  });
});

describe('calendarOpenHour', () => {
  const sources = {
    appointments: [appointment('v', at(20, 14))],
    groupEvents: [event('early', at(20, 11, 30)), event('all', at(20), { is_all_day: true })],
    calendarEvents: [gcal('allday', at(20), { is_all_day: true })],
  };

  it('opens an hour before now on today', () => {
    expect(calendarOpenHour([day(20)], sources, new Date(2026, 9, 20, 9, 30))).toBe(8.5);
    expect(calendarOpenHour([day(20)], sources, new Date(2026, 9, 20, 0, 15))).toBe(0);
  });

  it('opens half an hour before the first timed item, ignoring all-day ones', () => {
    expect(timedStartHours(day(20), sources)).toEqual([14, 11.5]);
    expect(calendarOpenHour([day(20)], sources, new Date(2026, 9, 1))).toBe(11);
  });

  it('opens the morning on an empty day, and looks across a week', () => {
    expect(calendarOpenHour([day(21)], sources, new Date(2026, 9, 1))).toBe(CALENDAR_DEFAULT_HOUR);
    expect(calendarOpenHour([day(19), day(20), day(21)], sources, new Date(2026, 9, 1))).toBe(11);
  });

  it('counts a spanned event only on its start day', () => {
    const span = { appointments: [], calendarEvents: [], groupEvents: [event('trip', at(19, 9), { ends_at: at(21, 9) })] };
    expect(timedStartHours(day(19), span)).toEqual([9]);
    expect(timedStartHours(day(20), span)).toEqual([]);
  });
});

describe('a Google trip', () => {
  const tz = process.env.TZ;
  afterEach(() => {
    process.env.TZ = tz;
  });

  it.each(['Australia/Melbourne', 'America/Los_Angeles'])('shows on each of its days in %s, and on no other', (zone) => {
    process.env.TZ = zone;
    // 27 to 30 December as Google sends it: UTC midnights, the end the day after.
    const trip = gcal('trip', '2026-12-27T00:00:00Z', { ends_at: '2026-12-31T00:00:00Z', is_all_day: true });
    const sources = { appointments: [], groupEvents: [], calendarEvents: [trip], apartments: [] };
    const on = [26, 27, 28, 29, 30, 31].filter((d) => calendarAgenda(new Date(2026, 11, d), sources).length > 0);
    expect(on).toEqual([27, 28, 29, 30]);
    expect(calendarEventWhen(trip)).toBe('Sun, Dec 27 – Wed, Dec 30 · All day');
  });
});

describe('calendarAgenda', () => {
  const entry = (key: string, date: string, time: string | null = null): CalendarEntry => ({
    key,
    moduleId: 'bins',
    date,
    time,
    title: key,
    href: '/bins',
  });

  it('adds other modules\' entries on the day, all-day or at their time', () => {
    const items = calendarAgenda(day(20), {
      appointments: [],
      apartments: [],
      groupEvents: [],
      calendarEvents: [],
      entries: [entry('bins-2026-10-20', '2026-10-20'), entry('late', '2026-10-20', '21:30'), entry('next', '2026-10-21')],
    });
    expect(items.map((i) => [i.key, i.kind, i.timeLabel])).toEqual([
      ['bins-2026-10-20', 'entry', 'All day'],
      ['late', 'entry', '9:30 PM'],
    ]);
  });

  it('merges a day and sorts it, all-day rows first', () => {
    const items = calendarAgenda(day(20), {
      appointments: [appointment('v', at(20, 14)), appointment('other', at(21, 9))],
      apartments: [apartment('a1', '12 Smith St')],
      groupEvents: [event('lunch', at(20, 12, 30)), event('trip', at(19, 9), { ends_at: at(21, 9) })],
      calendarEvents: [gcal('g', at(20, 9)), gcal('holiday', at(20), { is_all_day: true })],
      tasks: [task('bins out', '2026-10-20', '07:15'), task('call', '2026-10-20'), task('later', '2026-10-21')],
      entries: [entry('bins-2026-10-20', '2026-10-20')],
    });
    expect(items.map((i) => i.key)).toEqual([
      'bins-2026-10-20',
      'gcal-holiday',
      'event-trip',
      'task-call',
      'task-bins out',
      'gcal-g',
      'event-lunch',
      'apt-v',
    ]);
    expect(items.map((i) => i.timeLabel)).toEqual(['All day', 'All day', 'All day', 'All day', '7:15 AM', '9:00 AM', '12:30 PM', '2:00 PM']);
    const viewing = items.find((i) => i.kind === 'appointment');
    expect(viewing && viewing.kind === 'appointment' && viewing.apartment?.address).toBe('12 Smith St');
  });

  it('gives a spanned event its clock time on its start day', () => {
    const items = calendarAgenda(day(19), {
      appointments: [],
      apartments: [],
      groupEvents: [event('trip', at(19, 9), { ends_at: at(21, 9) })],
      calendarEvents: [],
    });
    expect(items).toEqual([expect.objectContaining({ kind: 'event', sortMinutes: 540, timeLabel: '9:00 AM' })]);
  });
});

describe('calendarAgendaLine', () => {
  const at = { key: 'k', sortMinutes: 600, timeLabel: '10:00 AM' };
  const profiles = { u: { email: 'm@x', name: 'Maya', avatar: null } };
  const viewing = (status: string) => calendarAgendaLine({ ...at, kind: 'appointment', appointment: { status } as never, apartment: { address: '1 High St', suburb: 'Fitzroy' } as never }, profiles);
  const pulled = (over: object) => calendarAgendaLine({ ...at, kind: 'calendarEvent', calendarEvent: { title: null, ...over } as never }, profiles);

  it('says where a viewing is, and strikes one that will not happen', () => {
    expect(viewing('scheduled')).toEqual({ title: '1 High St', subtitle: 'Fitzroy', warn: false, sectionId: 'search', off: false });
    expect(viewing('optional')).toMatchObject({ subtitle: 'Optional', off: false });
    expect(viewing('rebook')).toMatchObject({ subtitle: 'Skipped', off: true });
  });

  it('flags a suggested viewing and names who shared an event', () => {
    expect(pulled({ state: 'suggested', sharedByUserId: 'u' })).toMatchObject({ title: 'Untitled event', subtitle: 'Looks like a viewing', warn: true });
    expect(pulled({ sharedByUserId: 'u' })).toMatchObject({ subtitle: 'Shared by Maya', warn: false });
    expect(pulled({})).toMatchObject({ subtitle: null, sectionId: 'calendar' });
  });

  it('leaves a to-do to its checkbox', () => {
    expect(calendarAgendaLine({ ...at, kind: 'task', task: { title: 'Pay rent' } as never }, profiles)).toMatchObject({ title: 'Pay rent', sectionId: null });
  });
});
