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

  // Guy (Dec 14): a to-do with a linked checklist keeps its old tap: it opens
  // just the checklist in place, not the sheet.
  const LIST_ID = 'list-tap';
  const ITEM = 'Pack the spare keys';
  const withChecklist = {
    household_tasks: [row('household_tasks', { id: 'task-list', title: TITLE, due_date: TODAY, assigned_to: ME, done: false, linked_checklist_id: LIST_ID })],
    checklists: [row('checklists', { id: LIST_ID, title: 'Moving out', linked_task_id: 'task-list' })],
    checklist_task_items: [row('checklist_task_items', { checklist_id: LIST_ID, label: ITEM, is_done: false, order: 0 })],
  };

  for (const [where, path] of [['To-dos screen', '../app/(tabs)/tasks/index'], ['Home', '../app/(tabs)/home/index']] as const) {
    it(`opens just the checklist for a to-do with one, on the ${where}`, async () => {
      const { default: Screen } = await import(path);
      const r = await renderScreen(Screen, { modules: ['household', 'checklists'], tables: withChecklist });
      expect(r.queryAllByText(ITEM)).toHaveLength(0);
      const hits = r.getAllByText(TITLE);
      await tap(hits[hits.length - 1]);
      expect(sheetOpen()).toBe(false);
      expect(r.queryAllByText(ITEM).length).toBeGreaterThan(0);
      r.unmount();
    });
  }
});
