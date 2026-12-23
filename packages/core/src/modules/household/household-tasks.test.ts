import { describe, expect, it } from 'vitest';
import {
  bucketTasksByDueDate,
  DEFAULT_UPCOMING_WINDOW_DAYS,
  splitUpcomingByWindow,
  taskFieldPatch,
  upcomingWindowDays,
} from './household-tasks';
import type { HouseholdTask } from '../../types';

function task(overrides: Partial<HouseholdTask>): HouseholdTask {
  return {
    id: 'test-id',
    group_id: 'test-group',
    title: 'Test task',
    due_date: null,
    due_time: null,
    offset_days: null,
    recurrence_days: null,
    done: false,
    completed_at: null,
    assigned_to: null,
    private: false,
    template_key: null,
    notes: null,
    sort_order: 0,
    created_at: '2026-06-15T00:00:00.000Z',
    updated_at: '2026-06-15T00:00:00.000Z',
    deleted: false,
    ...overrides,
  };
}

describe('bucketTasksByDueDate', () => {
  it('separates done tasks regardless of due date', () => {
    const buckets = bucketTasksByDueDate([task({ id: 'a', done: true, due_date: '2020-01-01' })]);
    expect(buckets.done).toHaveLength(1);
    expect(buckets.overdue).toHaveLength(0);
  });

  it('buckets an undated task as upcoming', () => {
    const buckets = bucketTasksByDueDate([task({ id: 'a', due_date: null })]);
    expect(buckets.upcoming).toHaveLength(1);
  });

  it('buckets a past-due task as overdue', () => {
    const buckets = bucketTasksByDueDate([task({ id: 'a', due_date: '2020-01-01' })]);
    expect(buckets.overdue).toHaveLength(1);
  });

  it('buckets a far-future task as upcoming, not this week', () => {
    const farFuture = new Date();
    farFuture.setDate(farFuture.getDate() + 30);
    const buckets = bucketTasksByDueDate([task({ id: 'a', due_date: farFuture.toISOString().slice(0, 10) })]);
    expect(buckets.upcoming).toHaveLength(1);
    expect(buckets.thisWeek).toHaveLength(0);
  });
});

describe('splitUpcomingByWindow', () => {
  const today = '2026-10-18';

  it('keeps tasks due within the window and on its last day', () => {
    const { upcoming, later } = splitUpcomingByWindow(
      [task({ id: 'a', due_date: '2026-11-01' }), task({ id: 'b', due_date: '2027-01-16' })],
      90,
      today
    );
    expect(upcoming.map((t) => t.id)).toEqual(['a', 'b']);
    expect(later).toHaveLength(0);
  });

  it('moves tasks due past the window to later', () => {
    const { upcoming, later } = splitUpcomingByWindow([task({ id: 'a', due_date: '2027-01-17' })], 90, today);
    expect(upcoming).toHaveLength(0);
    expect(later.map((t) => t.id)).toEqual(['a']);
  });

  it('always keeps undated tasks in upcoming', () => {
    const { upcoming, later } = splitUpcomingByWindow([task({ id: 'a', due_date: null })], 1, today);
    expect(upcoming).toHaveLength(1);
    expect(later).toHaveLength(0);
  });
});

describe('upcomingWindowDays', () => {
  it('defaults to 90 days when unset or invalid', () => {
    expect(DEFAULT_UPCOMING_WINDOW_DAYS).toBe(90);
    expect(upcomingWindowDays(null)).toBe(90);
    expect(upcomingWindowDays({ tasks_upcoming_days: null })).toBe(90);
    expect(upcomingWindowDays({ tasks_upcoming_days: 0 })).toBe(90);
  });

  it('uses the stored window', () => {
    expect(upcomingWindowDays({ tasks_upcoming_days: 365 })).toBe(365);
  });
});

describe('taskFieldPatch', () => {
  it('trims a title and refuses an empty one', () => {
    expect(taskFieldPatch(task({}), 'title', '  Call the plumber ')).toEqual({ title: 'Call the plumber' });
    expect(taskFieldPatch(task({}), 'title', '   ')).toBeNull();
  });

  it('clears an emptied due date or notes', () => {
    expect(taskFieldPatch(task({ due_date: '2026-06-20' }), 'due_date', '')).toEqual({ due_date: null });
    expect(taskFieldPatch(task({ notes: 'x' }), 'notes', '  ')).toEqual({ notes: null });
    expect(taskFieldPatch(task({}), 'notes', ' Ring first ')).toEqual({ notes: 'Ring first' });
  });

  it('a date picked by hand starts the repeat again from there', () => {
    expect(taskFieldPatch(task({ repeat_anchor: '2026-06-19' }), 'due_date', '2026-06-24')).toEqual({ due_date: '2026-06-24', repeat_anchor: null });
    expect(taskFieldPatch(task({}), 'due_date', '2026-06-24')).toEqual({ due_date: '2026-06-24' });
  });

  it('detaches a moving-template task from the template when its date is set by hand', () => {
    const moving = task({ template_key: 'moving:pack-kitchen', offset_days: -3 });
    expect(taskFieldPatch(moving, 'due_date', '2026-06-21')).toEqual({
      due_date: '2026-06-21',
      template_key: null,
      offset_days: null,
    });
  });

  it('keeps a reminder task on its template so the origin backlink survives', () => {
    const reminder = task({ template_key: 'cost-reminder:abc:contract', offset_days: null });
    expect(taskFieldPatch(reminder, 'due_date', '2026-06-21')).toEqual({ due_date: '2026-06-21' });
  });
});
