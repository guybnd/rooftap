// HOUP-1025 (Guy, Dec 21: "should upcoming also stay maybe minimized past 10
// items and allow to press to see more?"): Home's Upcoming shows its first 10
// rows, then a "Show N more items" row (core capGroups, ui ShowMoreRow, shared
// with What's new). A press shows the rest. Runs the real Home on
// react-native-web with the real stores.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { act, fireEvent } from '@testing-library/react';
import { addDaysISO, HOME_FEED_ROWS } from '@homeup/core';
import { renderScreen } from './render-screen';
import { ME } from './screen-state';
import { row } from './rows';

const TODAY = '2026-11-10';

beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${TODAY}T10:00:00`) });
});
afterAll(() => {
  vi.useRealTimers();
});

/** `days[i]` rows due `i` days from today (index 1, Tomorrow, left empty by the tests). */
const tasks = (days: number[]) => {
  let n = 0;
  const rows = days.flatMap((count, day) =>
    Array.from({ length: count }, () => {
      const i = n++;
      const due = addDaysISO(TODAY, day);
      return row('household_tasks', { id: `cap-${i}`, title: `Capped chore ${String(i).padStart(2, '0')}`, due_date: due, assigned_to: ME, done: false });
    }),
  );
  return { household_tasks: rows };
};

/** Feed rows on screen: the Now card repeats one title, so count distinct titles. */
const shownTitles = (text: string) => new Set(text.match(/Capped chore \d\d/g) ?? []).size;

async function settle() {
  await act(async () => {
    for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 20));
  });
}

describe('Home Upcoming', () => {
  it('shows the first rows, then Show more, and all of them once pressed', async () => {
    const { default: Screen } = await import('../app/(tabs)/home/index');
    // Today 4, then 4, 4 and 2 on later days: the cap reaches into the third day, so the cut falls before it.
    const r = await renderScreen(Screen, { modules: ['household'], tables: tasks([4, 0, 4, 4, 2]) });
    await settle();
    expect(shownTitles(r.container.textContent ?? '')).toBe(8);
    const more = r.getByText('Show 6 more items');
    await act(async () => {
      fireEvent.click(more);
    });
    await settle();
    expect(shownTitles(r.container.textContent ?? '')).toBe(14);
    expect(r.queryByText(/Show \d+ more items?/)).toBeNull();
    r.unmount();
  });

  it('has no Show more row when everything fits', async () => {
    const { default: Screen } = await import('../app/(tabs)/home/index');
    const r = await renderScreen(Screen, { modules: ['household'], tables: tasks([4, 0, 6]) });
    await settle();
    expect(shownTitles(r.container.textContent ?? '')).toBe(HOME_FEED_ROWS);
    expect(r.queryByText(/Show \d+ more items?/)).toBeNull();
    r.unmount();
  });

  it('always shows all of today, however long', async () => {
    const { default: Screen } = await import('../app/(tabs)/home/index');
    const r = await renderScreen(Screen, { modules: ['household'], tables: tasks([14, 0, 2]) });
    await settle();
    expect(shownTitles(r.container.textContent ?? '')).toBe(14);
    expect(r.getByText('Show 2 more items')).toBeTruthy();
    r.unmount();
  });
});
