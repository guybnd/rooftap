'use client';

// The one way a screen reads a synced store's rows.
//
// Two bug classes kept coming back from reading `Object.values(store$.get())`
// by hand:
//
// - Rows that are not what the type says. A local cache can hold a bare
//   Symbol(delete) after a full pull (#661), a partial row with no name
//   (#386, #483, #547) or a field of the wrong type (#653). Each fix guarded
//   one render site, and the next screen crashed the same way.
// - Identity. `use$(() => Object.values(...).filter(...))` builds a new array
//   on every render, so an effect or callback that depends on it runs on
//   every render: Docs reloaded twice a second (#630), Capture search
//   flickered (#671). A selector that returns the row object itself never
//   redraws, because Legend edits that object in place (#644).
//
// useRows skips unreadable and deleted rows, and returns the same array (and
// the same row objects) until a row really changes.
import { use$ } from '@legendapp/state/react';
import type { Observable } from '@legendapp/state';
import { useEffect, useRef } from 'react';
import { storeRequiredFields, type GroupRecord, type SyncedRow } from './create-group-store';

function isReadable(value: unknown, required: readonly string[]): boolean {
  if (typeof value !== 'object' || value === null) return false;
  const row = value as Record<string, unknown>;
  if (typeof row.id !== 'string' || row.id === '') return false;
  for (const field of required) {
    if (row[field] === null || row[field] === undefined) return false;
  }
  return true;
}

/**
 * The rows of a store's record that are really there: objects with a string
 * id and every required field, and (unless `includeDeleted`) not deleted.
 */
export function readableRows<T extends { deleted?: boolean }>(
  record: Record<string, T | undefined> | null | undefined,
  required: readonly string[] = [],
  includeDeleted = false,
): T[] {
  const out: T[] = [];
  for (const value of Object.values(record ?? {})) {
    if (!isReadable(value, required)) continue;
    if (!includeDeleted && (value as T).deleted) continue;
    out.push(value as T);
  }
  return out;
}

/** A copy that shares nothing Legend can edit in place: nested values are cloned. */
function copyRow<T extends object>(row: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    out[k] = typeof v === 'object' && v !== null ? JSON.parse(JSON.stringify(v)) : v;
  }
  return out as T;
}

function fieldEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  return JSON.stringify(a) === JSON.stringify(b);
}

function rowEqual(a: object, b: object): boolean {
  if (a === b) return true;
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  for (const k of ka) {
    if (!fieldEqual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k])) return false;
  }
  return true;
}

/**
 * `next`, reusing what has not changed from `prev`: each row object that is
 * equal to the previous copy of the same id, and the whole array
 * when every row and the order are the same.
 */
export function stableRows<T extends { id: string }>(prev: readonly T[] | null, next: readonly T[]): T[] {
  if (!prev) return next as T[];
  const byId = new Map<string, T>();
  for (const row of prev) byId.set(row.id, row);
  let same = prev.length === next.length;
  const out = next.map((row, i) => {
    const old = byId.get(row.id);
    const kept = old && rowEqual(old, row) ? old : row;
    if (same && prev[i] !== kept) same = false;
    return kept;
  });
  return same ? (prev as T[]) : out;
}

export interface UseRowsOptions {
  /** Keep soft-deleted rows (an archive or a bin). */
  includeDeleted?: boolean;
  /**
   * False reads nothing: the hook returns one shared empty array and does not
   * subscribe to the store (a closed sheet's slot source). Default true.
   */
  active?: boolean;
}

const NO_ROWS: never[] = [];

// Copies are made once per row change and shared by every reader of the store (HOUP-959).
//
// A reader's selector runs on every render of its component and again on every change to the store, so
// copying each row there cost the whole table, for each reader, each time: about 2 to 6 ms for a few hundred
// rows on a server CPU without a JIT (Hermes is no faster), times 13 stores on Home, times every live page.
// Now a row is copied again only after Legend reports a change to it. The listener is immediate, so it runs
// as the change is made, before any reader's (batched) selector runs again.
interface RowCopy {
  src: object;
  copy: object;
}
interface StoreCopies {
  copies: Map<string, RowCopy>;
  /** Mounted useRows readers. The listener goes when the last one unmounts. */
  readers: number;
  stop: () => void;
}
const storeCopies = new WeakMap<object, StoreCopies>();

function copiesEntry(store$: Observable<unknown>): StoreCopies {
  const kept = storeCopies.get(store$);
  if (kept) return kept;
  const copies = new Map<string, RowCopy>();
  // Removed with the last reader: a listener left on the store would keep Legend from closing its realtime
  // channel (sync closes it only once the store has no listeners).
  const stop = store$.onChange(
    ({ changes }) => {
      for (const change of changes) {
        if (change.path.length === 0) {
          copies.clear();
          return;
        }
        copies.delete(String(change.path[0]));
      }
    },
    { immediate: true },
  );
  const entry: StoreCopies = { copies, readers: 0, stop };
  storeCopies.set(store$, entry);
  return entry;
}

function retainCopies(store$: Observable<unknown>): () => void {
  const entry = copiesEntry(store$);
  entry.readers++;
  return () => {
    entry.readers--;
    if (entry.readers > 0) return;
    entry.stop();
    if (storeCopies.get(store$) === entry) storeCopies.delete(store$);
  };
}

/**
 * The store's readable rows, each as its shared copy. Exported for tests.
 * Every reader gets the same copy objects: treat them as read-only (sort a spread, never the rows in place).
 */
export function copiedRows<T extends SyncedRow>(
  store$: Observable<GroupRecord<T>>,
  required: readonly string[],
  includeDeleted: boolean,
  where?: (row: T) => boolean,
): T[] {
  const copies = copiesEntry(store$ as unknown as Observable<unknown>).copies;
  const record = store$.get() as unknown as Record<string, T | undefined> | null | undefined;
  const out: T[] = [];
  for (const [key, value] of Object.entries(record ?? {})) {
    if (!isReadable(value, required)) continue;
    const row = value as T;
    if (!includeDeleted && row.deleted) continue;
    if (where && !where(row)) continue;
    const kept = copies.get(key);
    if (kept && kept.src === row) {
      out.push(kept.copy as T);
      continue;
    }
    const copy = copyRow(row);
    copies.set(key, { src: row, copy });
    out.push(copy);
  }
  return out;
}

/**
 * The store's readable rows, optionally narrowed by `where`. The result keeps
 * its identity until a row changes, so it is safe in effect and memo
 * dependency lists. Sort with useMemo on the result.
 *
 * A change to the store redraws the component only when its own rows change:
 * the selector hands Legend the same array when they did not, and Legend then
 * skips the render. The rows are shared with other readers: never edit them in place.
 */
export function useRows<T extends SyncedRow>(
  store$: Observable<GroupRecord<T>>,
  where?: (row: T) => boolean,
  options: UseRowsOptions = {},
): T[] {
  const required = storeRequiredFields(store$ as unknown as Observable<GroupRecord<SyncedRow>>);
  const prev = useRef<T[] | null>(null);
  useEffect(() => retainCopies(store$ as unknown as Observable<unknown>), [store$]);
  const active = options.active ?? true;
  return use$(() => {
    if (!active) return NO_ROWS as T[];
    // Copies, so an edit Legend makes in place still shows as a change.
    const result = stableRows(prev.current, copiedRows(store$, required, options.includeDeleted ?? false, where));
    prev.current = result;
    return result;
  });
}
