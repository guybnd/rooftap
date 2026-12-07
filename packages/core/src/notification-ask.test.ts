import { describe, expect, it } from 'vitest';
import {
  nextNotifyAskRecord,
  notifyAskReasons,
  readNotifyAskRecord,
  shouldAskForNotifications,
} from './notification-ask';

const today = '2026-12-07';

describe('shouldAskForNotifications', () => {
  it('asks a device that has never answered and has push off', () => {
    expect(shouldAskForNotifications({ push: 'off', record: null, today })).toBe(true);
  });

  it('never asks while checking, when on, blocked or unsupported', () => {
    for (const push of ['unknown', 'on', 'blocked', 'unsupported'] as const) {
      expect(shouldAskForNotifications({ push, record: null, today })).toBe(false);
    }
  });

  it('never asks again after Turn on', () => {
    const record = nextNotifyAskRecord(null, 'asked', today);
    expect(shouldAskForNotifications({ push: 'off', record, today: '2027-06-01' })).toBe(false);
  });

  it('asks once more three days after Not now, then never', () => {
    const first = nextNotifyAskRecord(null, 'later', today);
    expect(shouldAskForNotifications({ push: 'off', record: first, today: '2026-12-09' })).toBe(false);
    expect(shouldAskForNotifications({ push: 'off', record: first, today: '2026-12-10' })).toBe(true);
    const second = nextNotifyAskRecord(first, 'later', '2026-12-10');
    expect(second.laters).toBe(2);
    expect(shouldAskForNotifications({ push: 'off', record: second, today: '2027-01-30' })).toBe(false);
  });
});

describe('readNotifyAskRecord', () => {
  it('reads a saved answer and drops junk', () => {
    expect(readNotifyAskRecord(JSON.stringify({ answer: 'later', laters: 1, on: today }))).toEqual({
      answer: 'later',
      laters: 1,
      on: today,
    });
    expect(readNotifyAskRecord('{')).toBeNull();
    expect(readNotifyAskRecord(JSON.stringify({ answer: 'maybe' }))).toBeNull();
    expect(readNotifyAskRecord(null)).toBeNull();
  });
});

describe('notifyAskReasons', () => {
  it('lists the pushes for the tiles that are on, at most three', () => {
    expect(notifyAskReasons(new Set(['calendar', 'bins'])).map((r) => r.module)).toEqual(['calendar', 'bins']);
    expect(notifyAskReasons(new Set(['household', 'calendar', 'bins', 'assistant']))).toHaveLength(3);
    expect(notifyAskReasons(new Set(['groceries']))).toEqual([]);
  });
});
