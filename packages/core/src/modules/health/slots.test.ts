import { describe, expect, it } from 'vitest';
import { feedRowWhen } from '../../feed';
import { buildHeroItems } from '../../hero';
import { reminderHref } from '../../task-modules';
import type { HouseholdTask } from '../../types';
import type { HealthCheck } from './health';
import { healthCalendarEntries } from './slots';

const TODAY = '2026-12-31';
const check = (over: Partial<HealthCheck>) =>
  ({ id: 'c1', title: 'Yearly checkup', person_name: null, state: 'active', next_due: '2026-12-19', booked_on: null, booked_time: null, deleted: false, ...over }) as HealthCheck;
const reminder = (over: Partial<HouseholdTask> = {}) =>
  ({ id: 't1', title: 'Book: Yearly checkup', due_date: '2026-11-28', done: false, deleted: false, private: true, created_by: 'me', assigned_to: 'me', template_key: 'health-reminder:c1:book:2026-12-19', ...over }) as HouseholdTask;
const home = (tasks: HouseholdTask[]) =>
  buildHeroItems({ tasks, appointments: [], apartments: [], today: TODAY, viewerId: 'me', householdVisible: true, searchVisible: false, range: 'today' });

describe("a check's reminder on Home", () => {
  it('is one row, late by the check itself and not by the day to ask', () => {
    const items = home([reminder()]);
    expect(items.map((i) => feedRowWhen(i, TODAY))).toEqual([{ kind: 'overdue', text: '12 days late' }]);
    expect(items[0].overdue).toBe(true);
  });

  it('is for today, and not late anywhere, while the check is still to come', () => {
    const [item] = home([reminder({ due_date: '2026-12-10', template_key: 'health-reminder:c1:book:2027-01-21' })]);
    expect(feedRowWhen(item, TODAY)).toEqual({ kind: 'wasDue', text: 'In 3 weeks' });
    expect(item).toMatchObject({ overdue: false, dueDate: TODAY });
  });

  it('stays under today once ticked, and stays out of today while it waits on someone', () => {
    const early = { due_date: '2026-12-10', template_key: 'health-reminder:c1:book:2027-01-21' };
    expect(home([reminder({ ...early, done: true, completed_at: `${TODAY}T09:00:00` })])[0].dueDate).toBe(TODAY);
    const [held] = home([reminder({ ...early, waiting_since: '2026-12-11' })]);
    expect(held).toMatchObject({ overdue: false, dueDate: '2026-12-10' });
    expect(feedRowWhen(held, TODAY)).toMatchObject({ kind: 'wasDue', text: expect.stringMatching(/^Was due/) });
  });

  it('opens the check itself, with Tasks on or off', () => {
    expect(reminderHref(reminder())).toBe('/health?open=c1');
  });

  it('keeps its own date for a booked visit, and says nothing extra once done', () => {
    const [visit] = home([reminder({ due_date: '2026-12-30', template_key: 'health-reminder:c1:visit:2026-12-30' })]);
    expect(feedRowWhen(visit, TODAY)).toEqual({ kind: 'overdue', text: '1d overdue' });
    const [done] = home([reminder({ done: true, completed_at: `${TODAY}T09:00:00` })]);
    expect(feedRowWhen(done, TODAY)).toBeNull();
  });
});

describe('a booked visit on the calendar', () => {
  const january = { from: '2027-01-01', to: '2027-01-31' };
  it('opens its check, at its time, in place of its to-do', () => {
    expect(healthCalendarEntries([check({ booked_on: '2027-01-12', booked_time: '09:30', person_name: ' Leo ' })], january)).toEqual([
      expect.objectContaining({ date: '2027-01-12', time: '09:30', title: 'Yearly checkup (Leo)', href: '/health?open=c1', standsFor: 'health-reminder:c1:visit:2027-01-12' }),
    ]);
  });

  it('leaves out checks with no visit in range, paused ones and deleted ones', () => {
    const on = { booked_on: '2027-01-12' };
    expect(healthCalendarEntries([check({}), check({ booked_on: '2027-02-01' }), check({ ...on, state: 'paused' }), check({ ...on, deleted: true })], january)).toEqual([]);
  });
});
