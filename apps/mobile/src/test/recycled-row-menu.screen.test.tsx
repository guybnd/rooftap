// A long list hands a row's cell to another item without mounting it again.
// What was open on the first item (its hold menu, its name being edited) must
// not act on the next one. recycling-list.tsx reuses cells as a phone does.
import * as React from 'react';
import { expect, it, vi } from 'vitest';
import { act, fireEvent, render, renderHook } from '@testing-library/react';

vi.mock('@shopify/flash-list', () => import('./recycling-list'));
vi.mock('@homeup/ui', async (original) => {
  const ui = (await original()) as any;
  return {
    ...ui,
    // A press on "hold" is the row's long press.
    SwipeActions: (p: any) => (
      <>
        <button data-testid="hold" onClick={() => p.onLongPress?.()} />
        <ui.SwipeActions {...p} />
      </>
    ),
  };
});

import { groceryItems$ } from '@homeup/core';
import { EditableText, useRowState } from '@homeup/ui';
import { renderScreen } from './render-screen';
import { ME, screenState } from './screen-state';

const n = (i: number) => String(i).padStart(2, '0');
const settle = (ms: number) =>
  act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });

it('a hold menu open on a grocery item goes with it and never acts on the next item', async () => {
  const { default: Screen } = await import('../app/(tabs)/groceries/index');
  const grocery_items = Array.from({ length: 40 }, (_, i) => ({
    id: `g${n(i)}`,
    name: `Item ${n(i)}`,
    status: 'needed',
    aisle: 'Dairy',
    sort_order: i,
    created_by: ME,
  }));
  const r = await renderScreen(Screen, { modules: ['groceries'], tables: { grocery_items } as never });
  /** What stands outside the page: the open menu. */
  const menu = () =>
    Array.from(document.body.children)
      .filter((c) => !c.contains(r.container))
      .map((c) => c.textContent ?? '')
      .join(' | ');
  const cell = r.getAllByText('Item 03')[0]!.closest('[data-testid^="cell-"]')!;
  await act(async () => {
    fireEvent.click(cell.querySelector('[data-testid=hold]')!);
  });
  await settle(50);
  expect(menu()).toContain('Item 03');

  // Someone else in the household deletes it while the menu is open.
  const tables = screenState.tables as any;
  tables.grocery_items = [{ ...tables.grocery_items[3], deleted: true }];
  await act(async () => {
    (groceryItems$ as any)(screenState.groupId).g03.deleted.set(true);
  });
  await settle(100);
  const after = menu();
  r.unmount();
  expect(after).not.toMatch(/Item (?!03)\d\d/);
});

it('useRowState starts over for another item, and again on the way back', () => {
  const { result, rerender } = renderHook(({ id }) => useRowState(id, false), { initialProps: { id: 'a' } });
  act(() => result.current[1](true));
  expect(result.current[0]).toBe(true);
  rerender({ id: 'b' });
  expect(result.current[0]).toBe(false);
  rerender({ id: 'a' });
  expect(result.current[0]).toBe(false);
});

it('a name being edited in a reused row closes, and opens again for the item it now shows', () => {
  const save = vi.fn();
  const name = (rowId: string) => <EditableText rowId={rowId} value="Milk" onCommit={save} accessibilityLabel="Name" />;
  const r = render(name('a'));
  const inputs = () => r.container.querySelectorAll('input, textarea').length;
  const open = () => fireEvent.click(r.getByLabelText('Name'));
  open();
  expect(inputs()).toBe(1);
  // The cell goes to another item of the same name.
  r.rerender(name('b'));
  expect(inputs()).toBe(0);
  open();
  expect(inputs()).toBe(1);
  expect(save).not.toHaveBeenCalled();
});
