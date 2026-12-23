// How many lists a page waits for are still opening the copy saved on this device. The phone
// reads it at once; the browser opens its database first, which can take a
// moment, and a page must not say "not saved here" before that is done.
// A plain count, not an observable: pages ask while they render.

import { syncState, when, type Observable } from '@legendapp/state';
import { isHouseholdStore } from './create-group-store';

let opening = 0;
const noted = new WeakSet<object>();

/** Called by the readiness hooks (use-store-loaded.ts) for each list a page waits for. */
export function noteOpening(store: Observable): void {
  if (!isHouseholdStore(store) || noted.has(store)) return;
  const state$ = syncState(store);
  if (state$.isPersistLoaded.peek()) return;
  noted.add(store);
  opening += 1;
  void when(state$.isPersistLoaded, () => {
    opening -= 1;
  });
}

export function copiesOpening(): boolean {
  return opening > 0;
}
