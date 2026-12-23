// A long list hands a row's cell to another item without mounting it again.
// What the first item's row was doing (its swipe out, its open checklist, its
// open person list, the text typed under its room) must not carry over.
import * as React from 'react';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent } from '@testing-library/react';

vi.mock('@shopify/flash-list', () => import('./recycling-list'));
/** Each row's swipe moves, by its to-do. */
const swipes = vi.hoisted(() => new Map<string, any>());
vi.mock('@homeup/ui', async (original) => {
  const ui = (await original()) as any;
  return {
    ...ui,
    SwipeActions: (p: any) => {
      swipes.set(p.liftId, p);
      return <ui.SwipeActions {...p} />;
    },
  };
});

import { scrollList } from './recycling-list';
import { renderScreen } from './render-screen';
import { row } from './rows';
import { ME, screenState } from './screen-state';

const TODAY = '2026-11-10';
beforeAll(() => void vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${TODAY}T10:00:00`) }));
afterAll(() => void vi.useRealTimers());
afterEach(() => {
  cleanup();
  swipes.clear();
});

const n = (i: number) => String(i).padStart(2, '0');
const many = <T,>(make: (i: string) => T) => Array.from({ length: 40 }, (_, i) => make(n(i)));
const settle = (ms: number) => act(async () => new Promise<void>((done) => setTimeout(done, ms)));
/** 40 to-dos due today. Their household is left out, so renderScreen fills in its own (a tick saves by it). */
const todos = (over: (i: string) => object = () => ({})) =>
  many((i) => {
    const { group_id: _, ...todo } = row('household_tasks', { id: `t${i}`, title: `Todo ${i}`, due_date: TODAY, assigned_to: ME, done: false, recurrence_days: null, ...over(i) });
    return todo;
  });

/** The to-dos whose row a swipe or a tick has faded out (ui useRowExit's style). */
async function blankRows(container: HTMLElement): Promise<string[]> {
  // The Reanimated stand-in reads a style as its row draws, so draw every row again (a due date's display is shared by all).
  await act(async () => void fireEvent.click(container.querySelector('[aria-label="Toggle due date display"]')!));
  return Array.from(container.querySelectorAll<HTMLElement>('[data-testid^="cell-"]'))
    .filter((cell) => Array.from(cell.querySelectorAll<HTMLElement>('*')).some((el) => el.style.opacity === '0' && /^translateX.*scale/.test(el.style.transform)))
    .map((cell) => /Todo \d\d/.exec(cell.textContent ?? '')![0]);
}

it('a to-do swiped to Tomorrow leaves no invisible to-do in its place', async () => {
  const { default: Screen } = await import('../app/(tabs)/tasks/index');
  const r = await renderScreen(Screen, { modules: ['household'], tables: { household_tasks: todos() } });
  await act(async () => swipes.get('t03').leftLine[0].onPress());
  await settle(400);
  expect(r.text()).toContain('Todo 15');
  expect(await blankRows(r.container)).toEqual([]);
});

it('a tick still settling when its cell goes to another to-do is saved, and that to-do stays open', async () => {
  const { default: Screen } = await import('../app/(tabs)/tasks/index');
  const r = await renderScreen(Screen, { modules: ['household'], tables: { household_tasks: todos() } });
  await act(async () => swipes.get('t05').onSwipeRight());
  await scrollList(20);
  await settle(300);
  const checked = () => Array.from(r.container.querySelectorAll('[role=checkbox][aria-checked=true]')).length;
  expect(checked()).toBe(0);
  const { householdTasks$ } = await import('@homeup/core');
  expect((householdTasks$(screenState.groupId) as any).t05.done.peek()).toBe(true);
  await settle(1600);
  expect(checked()).toBe(0);
  expect(await blankRows(r.container)).toEqual([]);
});

it('an open checklist stays with its own to-do after a scroll', async () => {
  const { default: Screen } = await import('../app/(tabs)/tasks/index');
  const r = await renderScreen(Screen, {
    modules: ['household', 'checklists'],
    tables: {
      household_tasks: todos((i) => ({ linked_checklist_id: `l${i}` })),
      checklists: many((i) => row('checklists', { id: `l${i}`, title: `List ${i}`, linked_task_id: `t${i}` })),
      checklist_task_items: many((i) => row('checklist_task_items', { id: `i${i}`, checklist_id: `l${i}`, label: `Step of ${i}`, is_done: false, order: 0 })),
    },
  });
  const openSteps = () => r.text().match(/Step of \d\d/g) ?? [];
  await act(async () => fireEvent.click(r.getByText('Todo 01')));
  await settle(0);
  expect(openSteps()).toEqual(['Step of 01']);
  await scrollList(20);
  await settle(0);
  expect(r.text()).toContain('Todo 20');
  expect(openSteps()).toEqual([]);
});

it('an open person list closes when its cell goes to another to-do', async () => {
  const { default: Screen } = await import('../app/(tabs)/tasks/index');
  const r = await renderScreen(Screen, { modules: ['household'], tables: { household_tasks: todos() } });
  const outside = () => Array.from(document.body.children).filter((c) => !c.contains(r.container)).map((c) => c.textContent ?? '').join('');
  const cell = r.getAllByText('Todo 03')[0]!.closest<HTMLElement>('[data-testid^="cell-"]')!;
  await act(async () => fireEvent.click(cell.querySelector('[aria-label^="Assigned to"]')!));
  await settle(50);
  expect(outside()).toContain('Unassigned');
  await scrollList(20);
  await settle(50);
  expect(outside()).not.toContain('Unassigned');
});

it('what is typed under one room in Setup stays with that room', async () => {
  const { default: Screen } = await import('../app/(tabs)/setup/index');
  const rooms = ['Bathroom', 'Bedroom', 'Kitchen', 'Laundry', 'Living Room', 'Study', 'Garage', 'Hallway'];
  const setup_items = rooms.flatMap((room, k) => [0, 1, 2].map((i) => row('setup_items', { id: `s${k}-${i}`, name: `Thing ${k}-${i}`, room, status: 'needed', priority: 'medium', sort_order: i })));
  const r = await renderScreen(Screen, { modules: ['setup'], tables: { setup_items } });
  const boxes = () => Array.from(r.container.querySelectorAll<HTMLInputElement>('[data-testid^="cell-"] input'));
  const filled = () => boxes().filter((b) => b.value).map((b) => `${b.placeholder} ${b.value}`);
  const first = boxes()[0]!;
  await act(async () => void fireEvent.change(first, { target: { value: 'Mirror' } }));
  const typed = filled();
  expect(typed).toEqual([`${first.placeholder} Mirror`]);
  await scrollList(20);
  expect(boxes().length).toBeGreaterThan(0);
  expect(filled()).toEqual([]);
  await scrollList(0);
  expect(filled()).toEqual(typed);
});
