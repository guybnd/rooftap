import { describe, expect, it } from 'vitest';
import { CLEAR_WAITING, isWaiting, sortByWaited, waitingDays, waitingDaysLabel, waitingPatch, waitingRowValue, waitingStickerLabel, waitingWho } from './waiting-on';
import { bucketTasksByDueDate } from './modules/household/household-tasks';
import type { HouseholdTask } from './types';

const NOW = new Date('2026-12-11T09:00:00Z');
const MIRA = { name: 'Mira Levi', role: 'Insurance broker' };

describe('waiting on', () => {
  it('counts whole days and labels them', () => {
    expect(waitingDays('2026-12-02T08:00:00Z', NOW)).toBe(9);
    expect(waitingDays('2026-12-11T08:00:00Z', NOW)).toBe(0);
    expect([0, 1, 9].map(waitingDaysLabel)).toEqual(['today', '1 day', '9 days']);
  });

  it('names a contact by first name and role, a typed name as typed, a hidden contact as Someone', () => {
    expect(waitingWho({ waiting_on_contact_id: 'c1' }, MIRA)).toEqual({ short: 'Mira', full: 'Mira, broker' });
    expect(waitingWho({ waiting_on_name: 'the bank' }, null)).toEqual({ short: 'the bank', full: 'the bank' });
    expect(waitingWho({ waiting_on_contact_id: 'c1' }, null).full).toBe('Someone');
  });

  it('builds the row value and the sticker from the mock', () => {
    const item = { waiting_on_contact_id: 'c1', waiting_since: '2026-12-02T08:00:00Z' };
    expect(waitingRowValue(item, MIRA, NOW)).toBe('Mira, broker · 9 days');
    expect(waitingStickerLabel(item, MIRA, NOW)).toBe('Waiting on Mira · 9 days');
    expect(waitingRowValue({}, MIRA, NOW)).toBeNull();
  });

  it('keeps the start date when only the person changes, and clears all fields', () => {
    const started = waitingPatch({}, { name: ' Avi ' }, NOW);
    expect(started).toEqual({ waiting_on_contact_id: null, waiting_on_name: 'Avi', waiting_since: NOW.toISOString() });
    expect(waitingPatch(started, { contactId: 'c1' }).waiting_since).toBe(NOW.toISOString());
    expect(isWaiting({ ...started, ...CLEAR_WAITING })).toBe(false);
  });

  it('sorts the longest wait first', () => {
    const rows = [
      { title: 'b', waiting_since: '2026-12-09T00:00:00Z' },
      { title: 'a', waiting_since: '2026-12-01T00:00:00Z' },
    ];
    expect(sortByWaited(rows).map((r) => r.title)).toEqual(['a', 'b']);
  });
});

describe('to-do buckets with Waiting on', () => {
  const task = (over: Partial<HouseholdTask>): HouseholdTask =>
    ({ id: over.title ?? 'x', group_id: 'g', title: 'x', due_date: null, done: false, ...over }) as HouseholdTask;

  it('puts every waiting to-do in Waiting, never Overdue, as the mock (due Dec 5, waiting since Dec 2)', () => {
    const b = bucketTasksByDueDate(
      [
        task({ title: 'late, waiting', due_date: '2026-12-05', waiting_since: '2026-12-06T00:00:00Z' }),
        task({ title: 'due after the wait began', due_date: '2026-12-08', waiting_since: '2026-12-06T00:00:00Z' }),
        task({ title: 'follow-up ahead', due_date: '2026-12-20', waiting_since: '2026-12-06T00:00:00Z' }),
        task({ title: 'done, waiting', done: true, waiting_since: '2026-12-06T00:00:00Z' }),
        task({ title: 'plain late', due_date: '2026-12-01' }),
      ],
      undefined,
      '2026-12-11'
    );
    expect(b.waiting.map((t) => t.title).sort()).toEqual(['due after the wait began', 'follow-up ahead', 'late, waiting']);
    expect(b.overdue.map((t) => t.title)).toEqual(['plain late']);
    expect(b.done.map((t) => t.title)).toEqual(['done, waiting']);
  });
});
