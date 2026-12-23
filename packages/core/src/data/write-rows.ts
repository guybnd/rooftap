'use client';

// Writes several rows of a synced store from a plain function, for changes
// that touch more than one table and can run with no screen mounted (finishing
// a to-do, starting a checklist again). Hooks use useStoreHelpers instead.

import type { Observable } from '@legendapp/state';
import type { GroupRecord, SyncedRow } from './create-group-store';

export interface RowChanges<T> {
  /** Whole rows to write: added, or put back over a deleted one. */
  save: T[];
  patch: { id: string; patch: Partial<T> }[];
  /**
   * The server time (`updated_at`) of the row the saved ones were worked out
   * from. A saved row that turns out to be deleted on the server comes back
   * only when that delete is older (row-writes.ts).
   */
  from?: string | null;
}

/** One row of a store. Legend's own type for a generic row has none of these. */
interface RowRef<T> {
  peek(): T | undefined;
  set(row: T): void;
  assign(fields: Partial<T>): void;
}

export function rowAt<T extends SyncedRow>(store$: Observable<GroupRecord<T>>, id: string): RowRef<T> {
  return (store$ as unknown as Record<string, RowRef<T>>)[id];
}

export function writeRows<T extends SyncedRow>(store$: Observable<GroupRecord<T>>, { save, patch, from }: RowChanges<T>): void {
  for (const row of save) {
    if (rowAt(store$, row.id).peek() === undefined) {
      // No created_at: that is how the sync layer tells a new row from a changed one.
      rowAt(store$, row.id).set({ ...row, created_at: null, updated_at: from ?? null } as unknown as T);
    } else {
      const { created_at: _c, updated_at: _u, ...rest } = row as unknown as Record<string, unknown>;
      rowAt(store$, row.id).assign(rest as Partial<T>);
    }
  }
  for (const { id, patch: fields } of patch) {
    if (rowAt(store$, id).peek() !== undefined) rowAt(store$, id).assign(fields);
  }
}
