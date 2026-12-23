// HOUP-245: shared undo-affordance primitive. Two pure, framework-agnostic
// state machines — no React, no RN, no DOM — so both platforms drive the
// same logic instead of reimplementing "start a grace-period timer" per
// screen. Rendering (list filtering, toast/pill) stays in each surface;
// only the timing/coalescing state lives here. See use-pending-actions.ts
// for the React (useSyncExternalStore) adapters both platforms share.
//
// Design decisions (recorded here so they aren't re-litigated per surface):
// - Grace window: 4000ms — matches the existing toast default
//   (packages/ui/src/lib/toast-store.ts's DEFAULT_DURATION_MS) so "linger"
//   and "undo pill" read as the same window across the app.
// - Per-item timers for tick-off (createPendingActionTracker): ticking off
//   item B never resets item A's window. Re-toggling the SAME item within
//   its own window cancels only that item's timer.
// - Backgrounding mid-window: the underlying field mutation (done/status/
//   deleted) already happens immediately when the surface calls the normal
//   patch/toggle — the grace period only delays when the *view* stops
//   showing it. So a killed timer (app backgrounded, tab discarded) can
//   never lose or half-apply a change: worst case the item just never gets
//   its delayed re-filter and disappears immediately next time the list
//   re-renders from the committed data, matching "commit rather than
//   silently revert".
// - Undo pills coalesce (createUndoPill): rapid deletes collapse into one
//   pill with a running count, not N stacked pills. The batch lives exactly
//   as long as its pill is on screen: the toast says when it has closed.
//   There is no second timer here to run out first, because a toast can stay
//   up longer than its duration (the web one waits while the pointer is on it).

export type Unsubscribe = () => void;

export const DEFAULT_PENDING_DELAY_MS = 4000;

export interface PendingActionTracker {
  /**
   * Marks `id` pending and schedules `onExpire` after `delayMs`. Calling this
   * again for the same `id` restarts *only that item's* timer (no cross-item
   * coupling) — this is how "re-tap within the window" cleanly reverts.
   */
  schedule(id: string, onExpire: () => void, delayMs?: number): void;
  /** Cancels a pending id's timer. Does NOT call onExpire. No-op if not pending. */
  cancel(id: string): void;
  isPending(id: string): boolean;
  pendingIds(): ReadonlySet<string>;
  subscribe(listener: () => void): Unsubscribe;
}

/** Per-item independent grace-period timers — drives the tick-off "linger" filter. */
export function createPendingActionTracker(): PendingActionTracker {
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const ids = new Set<string>();
  // Immutable snapshot, rebuilt (new reference) on every mutation so
  // useSyncExternalStore's Object.is check detects a change — see
  // usePendingIds in use-pending-actions.ts. `ids` above stays the mutable
  // working set; `snapshot` is what callers/readers observe.
  let snapshot: ReadonlySet<string> = new Set();
  const listeners = new Set<() => void>();

  function emit(): void {
    snapshot = new Set(ids);
    listeners.forEach((listener) => listener());
  }

  function cancel(id: string): void {
    const timer = timers.get(id);
    if (timer === undefined) return;
    clearTimeout(timer);
    timers.delete(id);
    ids.delete(id);
    emit();
  }

  function schedule(id: string, onExpire: () => void, delayMs: number = DEFAULT_PENDING_DELAY_MS): void {
    const existing = timers.get(id);
    if (existing !== undefined) clearTimeout(existing);
    ids.add(id);
    const timer = setTimeout(() => {
      timers.delete(id);
      ids.delete(id);
      onExpire();
      emit();
    }, delayMs);
    timers.set(id, timer);
    emit();
  }

  return {
    schedule,
    cancel,
    isPending: (id) => ids.has(id),
    pendingIds: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export interface PendingWrite {
  /** Holds `write` until `flush`. A second one replaces the first. */
  hold(write: () => void): void;
  /** Runs the held write, once. Nothing when there is none. */
  flush(): void;
  /** Drops the held write. */
  cancel(): void;
}

/**
 * The write behind a row's leaving animation. The row already looks done, so
 * the write may wait for the animation but must never be lost with it: the
 * row flushes it when the animation ends and also when it unmounts early
 * (someone leaves the page half a second after a tick).
 */
export function createPendingWrite(): PendingWrite {
  let held: (() => void) | null = null;
  return {
    hold: (write) => {
      held = write;
    },
    flush: () => {
      const write = held;
      held = null;
      write?.();
    },
    cancel: () => {
      held = null;
    },
  };
}

/**
 * Shows a presenter's pill, in place of the one it already shows. The apps
 * bind this to their toast. `onClosed` must fire once the pill is gone for
 * good, however it went, and not when a newer one from the same presenter
 * takes its place.
 */
export type ShowUndoPill = (label: string, pill: { durationMs: number; onUndo: () => void; onClosed: () => void }) => void;

export interface UndoPillOptions<T> {
  /** Label for the batch size; `latest` is the last item added (to name it when `count` is 1). */
  message: (count: number, latest: T) => string;
  /** Called once per item when Undo is tapped. */
  restore?: (item: T) => void;
  /** Called once with the whole batch instead, for a caller whose restores must not run one by one. */
  restoreAll?: (items: T[]) => void;
  /** Called once with the batch when the pill closes without an Undo. */
  onExpire?: (items: T[]) => void;
  /** Items with the same key are one row changed twice: they count once and `merge` joins them. */
  keyOf?: (item: T) => string;
  merge?: (first: T, later: T) => T;
  durationMs?: number;
}

export interface UndoPill<T> {
  /** Adds `item` to the batch and shows the one pill for it. */
  addAndShow(item: T): void;
  /** Adds every item (an "Add all", say) and shows the pill once. */
  addAllAndShow(items: T[]): void;
}

/** One coalescing Undo pill: what it can put back is what it was shown for, for as long as it is on screen. */
export function createUndoPill<T>(show: ShowUndoPill, options: UndoPillOptions<T>): UndoPill<T> {
  let batch: T[] = [];
  const take = () => {
    const items = batch;
    batch = [];
    return items;
  };

  function add(item: T): void {
    const key = options.keyOf?.(item);
    const i = key === undefined ? -1 : batch.findIndex((b) => options.keyOf!(b) === key);
    batch = i === -1 ? [...batch, item] : batch.map((b, n) => (n === i ? (options.merge?.(b, item) ?? b) : b));
  }

  function addAllAndShow(items: T[]): void {
    if (items.length === 0) return;
    items.forEach(add);
    show(options.message(batch.length, items[items.length - 1]), {
      durationMs: options.durationMs ?? DEFAULT_PENDING_DELAY_MS,
      onUndo: () => {
        const restored = take();
        if (restored.length === 0) return;
        if (options.restoreAll) options.restoreAll(restored);
        else restored.forEach((item) => options.restore?.(item));
      },
      onClosed: () => {
        const expired = take();
        if (expired.length > 0) options.onExpire?.(expired);
      },
    });
  }

  return { addAndShow: (item) => addAllAndShow([item]), addAllAndShow };
}

export interface UndoPatchOptions<Row> {
  /** Pill label for the batch size; `latest` is the last row patched (to name it when `count` is 1). */
  message: (count: number, latest: Row) => string;
  /** The screen's row writer (useStoreHelpers' `patchRow`, which is stable, so callers can memoize on it). */
  apply: (id: string, patch: Partial<Row>) => void;
  durationMs?: number;
}

/**
 * The shared single-tap undo: patches one or more rows now and shows a pill
 * that writes each row's previous values back. A row patched twice while the
 * pill is up goes back to how it was before the first.
 */
export function createUndoPatchPill<Row extends { id: string }>(show: ShowUndoPill, options: UndoPatchOptions<Row>) {
  const pill = createUndoPill<{ row: Row; revert: Partial<Row> }>(show, {
    message: (count, latest) => options.message(count, latest.row),
    restore: ({ row, revert }) => options.apply(row.id, revert),
    keyOf: ({ row }) => row.id,
    merge: (first, later) => ({ row: later.row, revert: { ...later.revert, ...first.revert } }),
    durationMs: options.durationMs,
  });
  return {
    /** Patches every row in `rows` and shows (or grows) the Undo pill. */
    run(rows: Row | Row[], patch: Partial<Row> | ((row: Row) => Partial<Row>)) {
      const list = Array.isArray(rows) ? rows : [rows];
      pill.addAllAndShow(
        list.map((row) => {
          const p = typeof patch === 'function' ? patch(row) : patch;
          const record = { row, revert: revertPatch(row, p) };
          options.apply(row.id, p);
          return record;
        }),
      );
    },
  };
}

/**
 * The inverse of `patch` against `row`: the row's current value for every key
 * the patch is about to change. Applying the result after the patch puts the
 * row back the way it was — the restore half of every single-tap undo pill
 * (Buy again, re-add suggestions, snooze, reset bought).
 */
export function revertPatch<Row extends object>(row: Row, patch: Partial<Row>): Partial<Row> {
  const revert: Partial<Row> = {};
  for (const key of Object.keys(patch) as (keyof Row)[]) revert[key] = row[key];
  return revert;
}
