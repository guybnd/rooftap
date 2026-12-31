import { dueInWords } from '../../due-in-words';
import { describe, expect, it } from 'vitest';
import { addDaysISO } from '../../date-utils';
import { fileRunsOut } from '../documents/document-parts';
import { arrangeRowActions } from '../../row-actions';
import {
  healthDonePatch,
  healthFaces,
  healthFilesSeen,
  healthGroups,
  healthLede,
  healthNotice,
  healthPeople,
  healthRemindOptions,
  healthRemindText,
  healthRowMenu,
  healthRowView,
  healthSheetView,
  healthToBook,
  type HealthCheck,
} from './health';

const TODAY = '2026-12-31';
const viewer = { me: 'me', profiles: { me: { name: 'Guy B', email: '', avatar: null }, ava: { name: 'Ava B', email: '', avatar: null } } };

function check(over: Partial<HealthCheck>): HealthCheck {
  return {
    id: 'c',
    group_id: 'g',
    title: 'Dentist',
    kind: 'dentist',
    person_name: null,
    state: 'active',
    every_n: 6,
    every_unit: 'month',
    next_due: addDaysISO(TODAY, 21),
    last_done: null,
    booked_on: null,
    booked_time: null,
    remind: true,
    remind_days_before: 21,
    done_log: [],
    notes: null,
    private: true,
    shared_with: [],
    created_by: 'me',
    created_at: '',
    updated_at: '',
    deleted: false,
    ...over,
  };
}
const late = check({ id: 'late', title: 'Yearly checkup', every_n: 1, every_unit: 'year', next_due: addDaysISO(TODAY, -12) });
const eyes = check({ id: 'eyes', title: 'Eye test', every_n: 2, every_unit: 'year', next_due: '2027-03-20', created_by: 'ava' });
const leo = check({ id: 'leo', person_name: 'Leo', next_due: '2027-04-10', private: false });

describe('health', () => {
  it('groups the list as picked: book now by date, then booked, later and paused', () => {
    const booked = check({ id: 'booked', booked_on: '2027-01-12', next_due: TODAY });
    const paused = check({ id: 'paused', state: 'paused', next_due: addDaysISO(TODAY, -300) });
    const groups = healthGroups([leo, eyes, paused, check({}), booked, late], TODAY);
    expect(groups.map((g) => [g.label, g.checks.map((c) => c.id)])).toEqual([
      ['Book now', ['late', 'c']],
      ['Booked', ['booked']],
      ['Later', ['eyes', 'leo']],
      ['Paused', ['paused']],
    ]);
  });

  it('gives a check its own notice, and never less than two weeks', () => {
    const at = (days: number, remind_days_before: number) => healthGroups([check({ next_due: addDaysISO(TODAY, days), remind_days_before })], TODAY)[0].id;
    expect([at(14, 0), at(15, 0), at(42, 42), at(43, 42)]).toEqual(['now', 'later', 'now', 'later']);
  });

  it('leaves the list after Done, however often it comes round', () => {
    for (const [every_n, every_unit] of [[1, 'day'], [1, 'week'], [2, 'week'], [1, 'month'], [6, 'month'], [1, 'year']] as const) {
      const c = check({ every_n, every_unit, remind_days_before: 42 });
      const done = { ...c, ...healthDonePatch(c, '2026-12-31', 'me') };
      expect(healthToBook(done, '2026-12-31'), `every ${every_n} ${every_unit}`).toBe(false);
    }
  });

  it('offers only the notice that fits how often it comes round', () => {
    const days = (every_n: number, every_unit: HealthCheck['every_unit']) => healthRemindOptions({ every_n, every_unit }, 21).map((o) => o.days);
    expect(days(1, 'year')).toEqual([7, 14, 21, 42]);
    expect(days(1, 'month')).toEqual([7, 14]);
    expect(healthRemindOptions({ every_n: 1, every_unit: 'week' }, 21)).toEqual([{ days: 3, label: '3 days before' }]);
    // A weekly check made yearly keeps its 3 days, so they stay a choice.
    expect(healthRemindOptions({ every_n: 1, every_unit: 'year' }, 3).map((o) => o.days)).toEqual([3, 7, 14, 21, 42]);
    expect([healthNotice({ every_n: 6, every_unit: 'month' }, 21), healthNotice({ every_n: 1, every_unit: 'month' }, 21)]).toEqual([21, 14]);
  });

  it('leads with how many to book, and what comes next', () => {
    expect(healthLede([late, check({}), eyes], TODAY, viewer)).toEqual({ value: 2, label: 'checks to book', caption: 'Next: dentist, in 3 weeks' });
    expect(healthLede([late], TODAY, viewer)).toMatchObject({ value: 1, label: 'check to book', caption: 'Nothing coming up' });
    expect(healthLede([leo], TODAY, viewer).caption).toBe('Next: dentist for Leo, April');
  });

  it('says when it is due', () => {
    const at = (days: number) => dueInWords(addDaysISO(TODAY, days), TODAY);
    expect([at(-12), at(-1), at(0), at(1), at(13), at(21)]).toEqual(['12 days late', '1 day late', 'Today', 'Tomorrow', 'In 13 days', 'In 3 weeks']);
    expect(dueInWords('2027-03-20', TODAY)).toBe('March');
    // A bare "December" would read as this month.
    expect(dueInWords('2027-12-20', TODAY)).toBe('December 2027');
  });

  it("writes the row's line as in the mock", () => {
    expect(healthRowView(late, TODAY, viewer)).toEqual({ before: null, when: '12 days late', late: true, rest: 'every year' });
    expect(healthRowView(eyes, TODAY, viewer)).toMatchObject({ when: 'March', rest: 'every 2 years' });
    expect(healthRowView(check({ shared_with: ['ava'] }), TODAY, viewer)).toEqual({ before: 'Shared with Ava', when: 'in 3 weeks', late: false, rest: null });
    expect(healthRowView({ ...eyes, shared_with: ['me'] }, TODAY, viewer).before).toBe('Shared with you');
    expect(healthRowView(check({ booked_on: '2027-01-12', booked_time: '09:30' }), TODAY, viewer).when).toMatch(/^Booked .*, 9:30 AM$/);
    expect(healthRowView(check({ booked_on: '2026-12-30' }), TODAY, viewer)).toMatchObject({ late: true, rest: 'done?' });
  });

  it("writes the sheet's lines as in the mock", () => {
    const blood = check({ title: 'Blood work', every_n: 1, every_unit: 'year', next_due: '2027-06-14', last_done: '2026-06-14' });
    const v = healthSheetView(blood, TODAY, viewer);
    expect(v.sub).toBe('You · every year');
    expect(v.due.title).toMatch(/^Due (14 June|June 14)$/);
    expect(v.due.sub).toMatch(/^Last done (14 June 2026|June 14, 2026)$/);
    expect([v.remind, v.book]).toEqual(['Remind me 3 weeks before', 'Book']);
    // The reminder goes to the person who added it, not to whoever it is shared with.
    expect(healthSheetView({ ...eyes, shared_with: ['me'] }, TODAY, viewer).remind).toBe('Remind Ava 3 weeks before');
    expect(healthSheetView(leo, TODAY, viewer).remind).toBe('Remind us 3 weeks before');
    expect([healthRemindText(0), healthRemindText(7), healthRemindText(10)]).toEqual(['on the day', '1 week before', '10 days before']);
  });

  it('lists the people once each, you first, and gives everyone a face', () => {
    const all = [leo, eyes, check({ id: 'leo2', person_name: ' leo ' }), late];
    expect(healthPeople(all, viewer).map((p) => p.label.trim().toLowerCase())).toEqual(['you', 'ava', 'leo']);
    expect(healthFaces([leo], viewer.profiles)['name:leo']).toMatchObject({ name: 'Leo' });
  });

  it('says who sees the files from the files, not from the check', () => {
    expect(healthFilesSeen([], { private: true })).toBe('Only you');
    expect(healthFilesSeen([{ private: true }], { private: true })).toBe('Only you');
    expect(healthFilesSeen([{ private: false }], { private: true })).toBe('Everyone at home');
    expect(healthFilesSeen([{ private: true }, {}], { private: true })).toBe('1 only you');
    expect([fileRunsOut(addDaysISO(TODAY, 42), TODAY), fileRunsOut(null, TODAY), fileRunsOut('2026-12-01', TODAY), fileRunsOut('2028-01-01', TODAY)]).toEqual(['runs out in 6 weeks', null, 'ran out', null]);
  });

  it('logs it done from that day, clears the visit, and keeps what an undo needs', () => {
    const patch = healthDonePatch(check({ booked_on: TODAY, booked_time: '09:30', last_done: '2026-06-01' }), TODAY, 'me');
    expect(patch).toMatchObject({ last_done: TODAY, next_due: '2027-06-30', booked_on: null, booked_time: null });
    expect(patch.done_log.at(-1)).toMatchObject({ on: TODAY, by: 'me', prev_done: '2026-06-01', prev_booked_on: TODAY, prev_booked_time: '09:30' });
  });

  it('builds the row menu in the shared order, sharing and deleting only for the person who added it', () => {
    const noop = () => {};
    const h = { onOpen: noop, onDone: noop, onEdit: noop, onShare: noop, onState: noop, onDelete: noop };
    const ids = (c: HealthCheck) => arrangeRowActions(healthRowMenu(c, h, viewer, ['me', 'ava']).actions).flat().map((a) => a.id);
    expect(ids(check({}))).toEqual(['open', 'done', 'share', 'edit', 'pause', 'delete']);
    expect(ids({ ...eyes, shared_with: ['me'] })).toEqual(['open', 'done', 'edit', 'pause']);
    expect(ids({ ...leo, created_by: 'ava' })).toEqual(['open', 'done', 'edit', 'pause', 'delete']);
  });
});
