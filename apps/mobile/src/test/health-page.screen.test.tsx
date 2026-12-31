// The Health page: what to book first, one check on one sheet, and a child's
// check next to your own.
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { todayISO } from '@homeup/core';
import { afterEach, describe, expect, it } from 'vitest';
import { renderScreen } from './render-screen';
import { ME } from './screen-state';
import { settle } from './tab-pages';

afterEach(cleanup);

const load = async () => (await import('@/app/(tabs)/health')).default;
const row = (over: Record<string, unknown>) => ({
  kind: 'other', person_name: null, state: 'active', every_n: 1, every_unit: 'year', next_due: null, last_done: null, booked_on: null, booked_time: null,
  remind: true, remind_days_before: 21, done_log: [], notes: null, private: true, shared_with: [], created_by: ME, ...over,
});
const tables = {
  health_checks: [
    row({ id: 'h1', title: 'Yearly checkup', kind: 'checkup', next_due: '2020-01-10', last_done: '2019-01-10' }),
    row({ id: 'h2', title: 'Eye test', kind: 'eyes', next_due: '2099-06-01', person_name: 'Leo', private: false }),
  ],
};

describe('Health', () => {
  it('lists what to book before what can wait, and filters by person', async () => {
    const r = await renderScreen(await load(), { tables, modules: ['health'] });
    await settle();
    const text = r.text();
    expect(text).toMatch(/1\s*check to book/);
    expect(text.indexOf('Book now')).toBeGreaterThan(-1);
    expect(text.indexOf('Yearly checkup')).toBeGreaterThan(text.indexOf('Book now'));
    expect(text.indexOf('Eye test')).toBeGreaterThan(text.indexOf('Later'));
    fireEvent.click(screen.getByText('Leo'));
    await settle();
    expect(r.text()).not.toContain('Yearly checkup');
  });

  it('opens a check on one sheet', async () => {
    await renderScreen(await load(), { tables, modules: ['health'] });
    await settle();
    fireEvent.click(screen.getAllByText('Yearly checkup')[0]!);
    await settle();
    const page = document.body.textContent ?? '';
    for (const word of ['Due 10 January', 'Remind me 3 weeks before', 'Done today', 'Book']) expect(page).toContain(word);
  });

  it('says what to add when it is empty, and Add opens the form', async () => {
    const r = await renderScreen(await load(), { modules: ['health'] });
    await settle();
    expect(r.text()).toContain('No checks yet');
    fireEvent.click(screen.getByText('Add'));
    await settle();
    expect(document.body.textContent).toContain('New check');
  });

  it('shows the week next to the checks, and adds a workout by hand', async () => {
    const today = todayISO();
    const workout = (over: Record<string, unknown>) => ({ user_id: ME, kind: 'run', day: today, started_at: null, minutes: 31, distance_m: 5200, source: 'hand', ...over });
    const r = await renderScreen(await load(), {
      tables: { ...tables, health_workouts: [workout({ id: 'w1' }), workout({ id: 'w2', user_id: 'someone', kind: 'swim' })] },
      modules: ['health'],
    });
    await settle();
    fireEvent.click(screen.getByText('Activity'));
    await settle();
    expect(r.text()).toMatch(/1\s*workout this week/);
    expect(r.text()).toContain('Today · 5.2 km');
    expect(r.text()).not.toContain('Swim');
    expect(r.text()).not.toContain('Yearly checkup');
    fireEvent.click(screen.getByText('Add'));
    await settle();
    const page = document.body.textContent ?? '';
    for (const word of ['Add a workout', 'How long', 'When', 'Distance']) expect(page).toContain(word);
    fireEvent.click(screen.getAllByText('Gym')[0]!);
    await settle();
    expect(document.body.textContent).not.toContain('Distance');
  });

  it('opens the steps day by day with a tap on their tile, and closes them again', async () => {
    const total = { id: 'd1', user_id: ME, day: todayISO(), steps: 8420, sleep_minutes: null };
    const r = await renderScreen(await load(), { tables: { ...tables, health_days: [total] }, modules: ['health'] });
    await settle();
    fireEvent.click(screen.getByText('Activity'));
    await settle();
    expect(r.text()).not.toContain('8,420 a day');
    const tile = () => screen.getByRole('button', { name: 'Steps, 8,420 a day, on average' });
    // The block in the button keeps its content's height (flex-1 starts from none, and the tile fell in on the phone).
    expect((tile().firstElementChild as HTMLElement).style.flexGrow).toBe('1');
    fireEvent.click(tile());
    expect(r.text()).toContain('8,420 a day');
    fireEvent.click(tile());
    expect(screen.queryByText('8,420 a day')).toBeNull();
  });

  it('hides Activity for a person who turned it off', async () => {
    const r = await renderScreen(await load(), { tables, modules: ['health'], settings: { health_activity: false } });
    await settle();
    expect(r.text()).not.toContain('Activity');
    expect(r.text()).toContain('Yearly checkup');
  });
});
