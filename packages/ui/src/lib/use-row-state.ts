import * as React from 'react';

/**
 * State that belongs to one row's item: an open menu, a name being edited. A
 * virtual list (FlashList) hands a row's cell to another item without
 * mounting it again, so plain `useState` in a row carries over: a menu opened
 * on one item then acts on the next. This starts over when `id` changes, at
 * the cost of the one `useState` it replaces. Give an open menu
 * `key={id}` too, so it goes at once instead of closing under the new item.
 * The setter belongs to this `id`: a `useCallback` that calls it lists the id.
 */
export function useRowState<T>(id: string | undefined, initial: T): [T, (next: T) => void] {
  const [held, setHeld] = React.useState({ id, value: initial });
  // Set in render, not only read past: coming back to the first item must not find its menu open.
  if (held.id !== id) setHeld({ id, value: initial });
  return [held.id === id ? held.value : initial, (value) => setHeld({ id, value })];
}
