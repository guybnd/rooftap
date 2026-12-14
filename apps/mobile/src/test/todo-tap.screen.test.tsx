// HOUP-925 (Guy's pick A, Dec 14): a tap on a to-do opens the one to-do sheet,
// on the To-dos screen and on Home. Before, a tap did nothing (Tegan: "it
// wiggles but won't open"). The tick still only ticks. Runs the real screens
// on react-native-web with the real stores.
import * as React from 'react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { act, fireEvent } from '@testing-library/react';
import { renderScreen } from './render-screen';
import { ME } from './screen-state';
import { row } from './rows';

const TODAY = '2026-11-10';
const TITLE = 'Mail the apartment agents about the keys, the broken lock and the deposit refund';

beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${TODAY}T10:00:00`) });
});
afterAll(() => {
  vi.useRealTimers();
});

const tables = { household_tasks: [row('household_tasks', { id: 'task-tap', title: TITLE, due_date: TODAY, assigned_to: ME, done: false })] };

/** The sheet draws in a portal, outside the render's container. */
const sheetOpen = () => (document.body.textContent ?? '').includes('Delete to-do');

async function tap(el: Element) {
  await act(async () => {
    fireEvent.click(el);
    await new Promise((r) => setTimeout(r, 0));
  });
}

describe('a tap on a to-do', () => {
  it('opens the to-do sheet on the To-dos screen', async () => {
    const { default: Screen } = await import('../app/(tabs)/tasks/index');
    const r = await renderScreen(Screen, { modules: ['household'], tables });
    expect(sheetOpen()).toBe(false);
    await tap(r.getAllByText(TITLE)[0]);
    expect(sheetOpen()).toBe(true);
    r.unmount();
  });

  it('opens the to-do sheet on Home', async () => {
    const { default: Screen } = await import('../app/(tabs)/home/index');
    const r = await renderScreen(Screen, { modules: ['household'], tables });
    expect(sheetOpen()).toBe(false);
    // The first copy is the big Now card (its own tap path); the feed row is the last.
    const hits = r.getAllByText(TITLE);
    await tap(hits[hits.length - 1]);
    expect(sheetOpen()).toBe(true);
    r.unmount();
  });

  it('the tick still only ticks', async () => {
    const { default: Screen } = await import('../app/(tabs)/tasks/index');
    const r = await renderScreen(Screen, { modules: ['household'], tables });
    await tap(r.getAllByLabelText('Mark as done')[0]);
    expect(sheetOpen()).toBe(false);
    r.unmount();
  });
});
