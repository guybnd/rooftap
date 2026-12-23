// Which to-dos and viewings a connected Google Calendar holds
// (supabase/functions/_shared/calendar-push-rules.ts). calendar-push-triggers
// .test.ts in apps/web checks that the database tells the push of each change.
import { describe, expect, it } from 'vitest';
import { isRemoveSignal, shouldBePushed } from '../../../supabase/functions/_shared/calendar-push-rules';

const viewing = { id: 'v', apartment_id: 'a', scheduled_at: '2026-12-27T00:15:00Z', deleted: false };
const todo = { id: 't', due_date: '2026-12-27', done: false, deleted: false, recurrence_days: null };

describe('what leaves a connected Google Calendar', () => {
  it('takes a deleted viewing out, and never pushes it again', () => {
    const gone = { ...viewing, deleted: true };
    expect(isRemoveSignal('appointment', 'UPDATE', gone, viewing)).toBe(true);
    expect(shouldBePushed('appointment', gone)).toBe(false);
    // Undo puts it back.
    expect(isRemoveSignal('appointment', 'UPDATE', viewing, gone)).toBe(false);
    expect(shouldBePushed('appointment', viewing)).toBe(true);
  });

  it('keeps the rules for to-dos', () => {
    expect(isRemoveSignal('task', 'UPDATE', { ...todo, deleted: true }, todo)).toBe(true);
    expect(isRemoveSignal('task', 'UPDATE', { ...todo, done: true }, todo)).toBe(true);
    expect(isRemoveSignal('task', 'UPDATE', { ...todo, done: true, recurrence_days: 7 }, todo)).toBe(false);
    expect(isRemoveSignal('task', 'UPDATE', { ...todo, due_date: null }, todo)).toBe(true);
    expect(isRemoveSignal('task', 'UPDATE', { ...todo, title: 'New' }, todo)).toBe(false);
    expect(isRemoveSignal('task', 'DELETE', null, todo)).toBe(true);
    expect(shouldBePushed('task', todo)).toBe(true);
    expect(shouldBePushed('task', { ...todo, deleted: true })).toBe(false);
  });
});
