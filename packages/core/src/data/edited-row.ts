'use client';

// What an edit sheet saves. A sheet can be open for minutes, and the row can
// change under it: someone else ticks it off, a price arrives. Saving the
// whole form would put their change back to how it was when the sheet opened.
// So a form saves the row as it is now, with only what was changed in the form
// (the web app's sheet-forms.test.ts fails an edit form that does not).

import type { GroupStore, SyncedRow } from './create-group-store';

/** The row as the store holds it now, or `item` when the store does not hold it. */
export function liveRow<R extends SyncedRow>(store$: GroupStore<R>, item: R): R {
  const now = (store$(item.group_id).peek() as Record<string, R | undefined> | undefined)?.[item.id];
  return now && !now.deleted ? { ...item, ...now } : item;
}

/** An empty field is the same field whether it reads null, undefined or ''. */
const same = (a: unknown, b: unknown) => JSON.stringify(a || a === 0 || a === false ? a : null) === JSON.stringify(b || b === 0 || b === false ? b : null);

/**
 * `live` with only the fields that differ between `before` (what the form
 * would have saved as it opened) and `after` (what it saves now). Fields that
 * mean something only as a set, like a start and an end, go in `together`:
 * when one of a set changed, the whole set is saved.
 */
export function mergeEdit<R extends object>(live: R, before: R, after: R, together: readonly (readonly (keyof R)[])[] = []): R {
  const keys = Object.keys({ ...before, ...after }) as (keyof R)[];
  const changed = new Set(keys.filter((k) => !same(before[k], after[k])));
  for (const set of together) if (set.some((k) => changed.has(k))) set.forEach((k) => changed.add(k));
  const merged = { ...live };
  for (const k of changed) if (k in after) merged[k] = after[k];
  return merged;
}
