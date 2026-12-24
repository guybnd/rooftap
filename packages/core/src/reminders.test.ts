import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { syncLeaseReminder } from './lease';
import { syncCostReminders } from './modules/costs/cost-reminders';
import {
  createManualReminder,
  deleteReminders,
  findReminderTaskId,
  listDocumentReminderTasks,
  parseReminderKey,
  reminderKey,
  syncDocumentReminder,
} from './reminders';
import { fakeHouseholdTasks } from './test/fake-household-tasks';
import type { CostItem } from './types';

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 23, 9));
});
afterEach(() => vi.useRealTimers());

const KEY = reminderKey('document', 'd1', 'expiry');
const file = (name: string, expiryDate: string | null) => ({ name, expiryDate });
const save = (db: ReturnType<typeof fakeHouseholdTasks>, now: { name: string; expiryDate: string | null }, was: { name: string; expiryDate: string | null }) =>
  syncDocumentReminder(db.client, { id: 'd1', groupId: 'g', ...now, was });

async function withPassport() {
  const db = fakeHouseholdTasks();
  await save(db, file('passport', '2027-01-20'), file('passport', null));
  return db;
}
const open = (db: ReturnType<typeof fakeHouseholdTasks>) => db.rows.filter((r) => !r.done && !r.deleted);

describe('a file\'s renewal reminder', () => {
  it('comes two weeks before the date', async () => {
    const db = await withPassport();
    expect(db.rows).toHaveLength(1);
    expect(db.rows[0]).toMatchObject({ title: 'Renew passport', due_date: '2027-01-06', template_key: KEY });
  });

  it.each([
    ['ticked off', { done: true }],
    ['deleted', { deleted: true }],
  ])('comes back for the new date after the old one was %s', async (_, end) => {
    const db = await withPassport();
    Object.assign(db.rows[0], end);
    await save(db, file('passport', '2031-12-30'), file('passport', '2027-01-20'));
    expect(open(db)).toHaveLength(1);
    expect(open(db)[0]).toMatchObject({ due_date: '2031-12-16', template_key: KEY });
    // The old one stays as it was, so a tick still counts, and still says it came from Documents.
    expect(db.rows[0]).toMatchObject({ ...end, due_date: '2027-01-06' });
    expect(parseReminderKey(db.rows[0].template_key)?.kind).toBe('document');
    expect(await findReminderTaskId(db.client, 'g', KEY)).toBe(open(db)[0].id);
  });

  it('moves an open one to the new date and keeps its person', async () => {
    const db = await withPassport();
    db.rows[0].assigned_to = 'noa';
    await save(db, file('passport', '2027-06-20'), file('passport', '2027-01-20'));
    expect(db.rows).toHaveLength(1);
    expect(db.rows[0]).toMatchObject({ due_date: '2027-06-06', assigned_to: 'noa' });
  });

  it('keeps the person and the day it was moved to when only the name changes', async () => {
    const db = await withPassport();
    Object.assign(db.rows[0], { assigned_to: 'noa', due_date: '2027-01-02' });
    await save(db, file('passport Noa', '2027-01-20'), file('passport', '2027-01-20'));
    expect(db.rows[0]).toMatchObject({ title: 'Renew passport Noa', assigned_to: 'noa', due_date: '2027-01-02' });
  });

  it('changes nothing at all when neither changed, not even a title typed in Tasks', async () => {
    const db = await withPassport();
    db.rows[0].title = 'Book the passport office';
    const before = { ...db.rows[0] };
    await save(db, file('passport', '2027-01-20'), file('passport', '2027-01-20'));
    expect(db.rows).toEqual([before]);
  });

  it.each([{ done: true }, { deleted: true }])('leaves a finished or deleted one alone while the date stays (%o)', async (end) => {
    const db = await withPassport();
    Object.assign(db.rows[0], end);
    await save(db, file('passport Noa', '2027-01-20'), file('passport', '2027-01-20'));
    expect(open(db)).toEqual([]);
    expect(db.rows).toHaveLength(1);
  });

  it('still sees a move whose own save never reached the server', async () => {
    const db = await withPassport();
    db.state.failing = true;
    await expect(save(db, file('passport', '2031-12-30'), file('passport', '2027-01-20'))).rejects.toThrow();
    db.state.failing = false;
    await save(db, file('passport', '2031-12-30'), file('passport', '2031-12-30'));
    expect(db.rows[0].due_date).toBe('2031-12-16');
  });

  it('goes when the date is cleared, and a finished one stays as history', async () => {
    const db = await withPassport();
    await save(db, file('passport', null), file('passport', '2027-01-20'));
    expect(db.rows).toEqual([]);
    const done = await withPassport();
    done.rows[0].done = true;
    await save(done, file('passport', null), file('passport', '2027-01-20'));
    expect(done.rows).toHaveLength(1);
  });

  it('follows a change nobody asked a reminder for, but is never made or removed by one', async () => {
    const db = await withPassport();
    const follow = (now: { name: string; expiryDate: string | null }, was: { name: string; expiryDate: string | null }) => syncDocumentReminder(db.client, { id: 'd1', groupId: 'g', ...now, was, follow: true });
    await follow(file('Mia passport', '2031-01-20'), file('passport', '2027-01-20'));
    expect(open(db)).toHaveLength(1);
    expect(db.rows[0]).toMatchObject({ due_date: '2031-01-06', title: expect.stringContaining('Mia passport') });
    await follow(file('Mia passport', null), file('Mia passport', '2031-01-20'));
    expect(open(db)).toHaveLength(1);
    db.rows[0].done = true;
    await follow(file('Mia passport', '2032-01-20'), file('Mia passport', '2031-01-20'));
    db.rows.length = 0;
    await follow(file('Mia passport', '2032-01-20'), file('Mia passport', null));
    expect(open(db)).toEqual([]);
  });

  it('is offered again, and made, once the last one is finished', async () => {
    const db = await withPassport();
    db.rows[0].done = true;
    expect(await findReminderTaskId(db.client, 'g', KEY)).toBeNull();
    expect(await listDocumentReminderTasks(db.client, 'g')).toEqual([]);
    await syncDocumentReminder(db.client, { id: 'd1', groupId: 'g', ...file('passport', '2027-01-20'), asked: true });
    expect(open(db)).toHaveLength(1);
  });
});

describe('a reminder the person asks for', () => {
  const ask = (db: ReturnType<typeof fakeHouseholdTasks>) => createManualReminder(db.client, { groupId: 'g', templateKey: KEY, title: 'Renew gym' });

  it('is made once while open, and made again after the last one was finished or deleted', async () => {
    const db = fakeHouseholdTasks();
    const first = await ask(db);
    expect(await ask(db)).toBe(first);
    db.rows[0].deleted = true;
    const second = await ask(db);
    expect(second).not.toBe(first);
    db.rows[1].done = true;
    await ask(db);
    expect(open(db)).toHaveLength(1);
  });

  it('says so when the server refuses to remove one', async () => {
    const db = fakeHouseholdTasks([{ template_key: KEY }]);
    db.state.failing = true;
    await expect(deleteReminders(db.client, 'g', [KEY])).rejects.toThrow();
  });
});

describe('a bill\'s contract reminder', () => {
  const cost = (over: Partial<CostItem>) => ({ id: 'c1', group_id: 'g', name: 'Internet', end_date: '2027-03-01', discount_end_date: null, assigned_to: 'ava', ...over }) as CostItem;

  it('follows the bill\'s person, unless someone else took the to-do', async () => {
    const db = fakeHouseholdTasks();
    await syncCostReminders(cost({}), db.client, null);
    await syncCostReminders(cost({ assigned_to: 'noa' }), db.client, cost({}));
    expect(db.rows[0].assigned_to).toBe('noa');
    db.rows[0].assigned_to = 'mia';
    await syncCostReminders(cost({ assigned_to: 'ava' }), db.client, cost({ assigned_to: 'noa' }));
    expect(db.rows[0].assigned_to).toBe('mia');
    await syncCostReminders(cost({ assigned_to: null }), db.client, cost({}));
    expect(db.rows[0].assigned_to).toBe('mia');
  });

  it('comes back when a finished contract is extended', async () => {
    const db = fakeHouseholdTasks();
    await syncCostReminders(cost({}), db.client, null);
    db.rows[0].done = true;
    await syncCostReminders(cost({ end_date: '2028-03-01' }), db.client, cost({}));
    expect(open(db).map((r) => r.due_date)).toEqual(['2028-02-16']);
  });
});

describe('the lease reminder', () => {
  const lease = { leaseEndDate: '2027-06-30', noticeDays: 30 };
  const start = async () => {
    const db = fakeHouseholdTasks();
    await syncLeaseReminder(db.client, { groupId: 'g', terms: lease, was: { leaseEndDate: null, noticeDays: null } });
    return db;
  };

  it('moves with the notice period, and comes back for a new lease once ticked', async () => {
    const db = await start();
    expect(db.rows[0].due_date).toBe('2027-05-17');
    await syncLeaseReminder(db.client, { groupId: 'g', terms: { ...lease, noticeDays: 60 }, was: lease });
    expect(db.rows[0].due_date).toBe('2027-04-17');
    db.rows[0].done = true;
    await syncLeaseReminder(db.client, { groupId: 'g', terms: { ...lease, leaseEndDate: '2028-06-30' }, was: lease });
    expect(open(db)).toHaveLength(1);
  });

  it('stays where it was moved to when only the address is saved', async () => {
    const db = await start();
    Object.assign(db.rows[0], { due_date: '2027-05-25', assigned_to: 'noa' });
    await syncLeaseReminder(db.client, { groupId: 'g', terms: lease, was: lease });
    expect(db.rows[0]).toMatchObject({ due_date: '2027-05-25', assigned_to: 'noa' });
  });
});
