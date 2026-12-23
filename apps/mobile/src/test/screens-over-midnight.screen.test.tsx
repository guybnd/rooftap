// A screen left open overnight (or a phone app brought back the next morning,
// which is the same thing: the tabs stay mounted) moves to the new day, and at
// the end of a week or a year to the new week or month. The day comes from
// core's shared day clock; day-clock-guard.test.ts keeps it that way.
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from '@testing-library/react';
import { dayClock } from '@homeup/core';
import { renderScreen } from './render-screen';
import { ME, screenState } from './screen-state';
import { row } from './rows';

const at = (iso: string) => vi.useFakeTimers({ toFake: ['Date'], now: new Date(iso) });

async function morning(iso: string) {
  vi.setSystemTime(new Date(iso));
  await act(async () => dayClock.check());
}

afterEach(() => vi.useRealTimers());

describe('a screen left open overnight', () => {
  it('Home moves its feed to the new day', async () => {
    at('2026-11-10T22:00:00');
    const { default: Screen } = await import('../app/(tabs)/home/index');
    const task = (id: string, title: string, due_date: string) => row('household_tasks', { id, title, due_date, assigned_to: ME, done: false });
    const r = await renderScreen(Screen, {
      modules: ['household'],
      tables: { household_tasks: [task('a', 'Tonight job', '2026-11-10'), task('b', 'Morning job', '2026-11-11')] },
    });
    expect(r.text()).toContain('Tomorrow');
    expect(r.text()).not.toContain('overdue');
    await morning('2026-11-11T08:00:00');
    // Last night's to-do is late now, and the morning's is today's.
    expect(r.text()).toMatch(/overdue|late/i);
    expect(r.queryByText('Tomorrow')).toBeNull();
    r.unmount();
  });

  it('the meal plan moves from Sunday’s week to Monday’s', async () => {
    at('2026-12-20T21:00:00'); // a Sunday
    const { MealWeek } = await import('@/features/recipes/meal-week');
    const Week = () => <MealWeek groupId={screenState.groupId} currentUserId={ME} isOnline memberProfiles={{}} memberIds={[ME]} tabs={null} />;
    const r = await renderScreen(Week, { modules: ['recipes', 'meals'] });
    expect(r.text()).toContain('This week');
    expect(r.text()).toContain('Mon 14 Dec to Sun 20 Dec');
    await morning('2026-12-21T08:00:00');
    expect(r.text()).toContain('Mon 21 Dec to Sun 27 Dec');
    expect(r.text()).toContain('This week');
    r.unmount();
  });
});
