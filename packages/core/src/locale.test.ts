import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  appLocale,
  dateTimeFormat,
  displayLocale,
  formatDate,
  formatNumber,
  formatTime,
  MACHINE_LOCALE,
  MONEY_LOCALE,
  setAppLocaleRegion,
  utcDayKey,
  zonedDateTime,
} from './locale';
import { DEFAULT_REGION } from './region';
import { todayISO, toISODate } from './date-utils';
import { reminderLeadDate, REMINDER_LEAD_DAYS } from './reminders';

// Core's types leave Node out; the tests run on Node, where setting TZ moves the local zone.
declare const process: { env: Record<string, string | undefined> };

describe('appLocale', () => {
  it('picks English for the household region', () => {
    expect(appLocale('AU')).toBe('en-AU');
    expect(appLocale('US')).toBe('en-US');
    expect(appLocale('il')).toBe('en-IL');
  });

  it('falls back to the default region for a missing or malformed region', () => {
    expect(appLocale(undefined)).toBe('en-AU');
    expect(appLocale(null)).toBe('en-AU');
    expect(appLocale('')).toBe('en-AU');
    expect(appLocale('Australia')).toBe('en-AU');
  });

  it('uses the same default region as the region registry', () => {
    expect(appLocale(undefined)).toBe(`en-${DEFAULT_REGION}`);
  });
});

describe('labels follow the household region', () => {
  const d = new Date(2026, 11, 11, 15, 30);
  afterEach(() => setAppLocaleRegion(null));

  it('keeps money and machine parsing fixed', () => {
    expect(MONEY_LOCALE).toBe('en-AU');
    expect(MACHINE_LOCALE).toBe('en-US');
  });

  it('reads 11 Dec in an Australian home', () => {
    setAppLocaleRegion('AU');
    expect(displayLocale()).toBe('en-AU');
    expect(formatDate(d, { day: 'numeric', month: 'short' })).toBe('11 Dec');
    expect(formatDate(d, { weekday: 'short', month: 'short', day: 'numeric' })).toBe('Fri, 11 Dec');
    expect(formatTime(d)).toBe('3:30 pm');
  });

  it('reads Dec 11 in a US home', () => {
    setAppLocaleRegion('US');
    expect(displayLocale()).toBe('en-US');
    expect(formatDate(d, { day: 'numeric', month: 'short' })).toBe('Dec 11');
    expect(formatDate(d, { weekday: 'short', month: 'short', day: 'numeric' })).toBe('Fri, Dec 11');
    expect(formatTime(d)).toBe('3:30 PM');
  });

  it('uses the default region before a household loads and for an unknown region', () => {
    expect(formatDate(d, { day: 'numeric', month: 'short' })).toBe('11 Dec');
    setAppLocaleRegion('Australia');
    expect(displayLocale()).toBe(`en-${DEFAULT_REGION}`);
    setAppLocaleRegion(undefined);
    expect(displayLocale()).toBe('en-AU');
  });

  it('switches every label when the region changes', () => {
    setAppLocaleRegion('US');
    expect(dateTimeFormat({ day: 'numeric', month: 'short' }).format(d)).toBe('Dec 11');
    setAppLocaleRegion('GB');
    expect(dateTimeFormat({ day: 'numeric', month: 'short' }).format(d)).toBe('11 Dec');
    expect(formatTime(d)).toBe('15:30');
    expect(formatNumber(10000)).toBe('10,000');
  });

  it('lets server code name a household region without the device setting', () => {
    setAppLocaleRegion('US');
    expect(displayLocale('AU')).toBe('en-AU');
    expect(displayLocale(null)).toBe('en-US');
  });
});

describe('day keys', () => {
  const tz = process.env.TZ;
  beforeEach(() => {
    // UTC+10 all year, no daylight saving.
    process.env.TZ = 'Australia/Brisbane';
  });
  afterEach(() => {
    process.env.TZ = tz;
    vi.useRealTimers();
  });

  it('gives the local day at 23:30 and 00:30 in UTC+10', () => {
    // 23:30 local on Dec 11 is 13:30 UTC on Dec 11.
    expect(toISODate(new Date('2026-12-11T13:30:00Z'))).toBe('2026-12-11');
    // 00:30 local on Dec 12 is 14:30 UTC on Dec 11: the UTC day is behind.
    expect(toISODate(new Date('2026-12-11T14:30:00Z'))).toBe('2026-12-12');
    expect(utcDayKey(new Date('2026-12-11T14:30:00Z'))).toBe('2026-12-11');
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-11T14:30:00Z'));
    expect(todayISO()).toBe('2026-12-12');
  });

  it('reads the date and time a clock shows in a time zone', () => {
    const at = new Date('2026-12-11T14:30:00Z');
    expect(zonedDateTime(at, 'Australia/Brisbane')).toEqual({ date: '2026-12-12', time: '00:30' });
    expect(zonedDateTime(at, 'America/New_York')).toEqual({ date: '2026-12-11', time: '09:30' });
    expect(zonedDateTime(new Date('2026-12-11T00:05:00Z'), 'UTC')).toEqual({ date: '2026-12-11', time: '00:05' });
  });
});

describe('reminderLeadDate', () => {
  const tz = process.env.TZ;
  beforeEach(() => {
    process.env.TZ = 'Australia/Brisbane';
    vi.useFakeTimers();
    // 00:30 on Dec 12 in Brisbane.
    vi.setSystemTime(new Date('2026-12-11T14:30:00Z'));
  });
  afterEach(() => {
    process.env.TZ = tz;
    vi.useRealTimers();
  });

  it('clamps a past lead date to the local today, not the UTC day', () => {
    // Expires in 3 days, so the lead date is past and the reminder is due today.
    // Before HOUP-866 this gave 2026-12-11, yesterday in Brisbane.
    expect(reminderLeadDate('2026-12-15')).toBe('2026-12-12');
  });

  it(`is ${REMINDER_LEAD_DAYS} days before a far expiry`, () => {
    expect(reminderLeadDate('2027-03-20')).toBe('2027-03-06');
    expect(reminderLeadDate('2027-03-20T00:00:00Z')).toBe('2027-03-06');
  });
});
