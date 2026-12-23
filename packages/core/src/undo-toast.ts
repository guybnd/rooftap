// One Undo for both apps: a message with an Undo button, shown through the
// message door (app-toast.ts). It used to be written in each app, with the
// words, the times and the batching kept in step by hand.
import { appToast } from './app-toast';
import { createUndoBatchTracker, type UndoBatchTracker } from './pending-actions';
import { revertPatch } from './pending-actions';
import type { UndoablePatch } from './ui-parts';

/** How long an Undo stays on screen. */
export const UNDO_TOAST_MS = 4000;

/** Says what was done and offers to take it back. Each one keeps its own Undo unless `pill` names a shared one. */
export function undoToast(message: string, onUndo: () => void, opts: { ms?: number; pill?: string } = {}): void {
  appToast.message(message, { duration: opts.ms ?? UNDO_TOAST_MS, action: { label: 'Undo', run: onUndo }, pill: opts.pill });
}

/** "3 items deleted" with one Undo for the whole batch. The caller counts the batch. */
export function undoDeleteToast(count: number, onUndo: () => void): void {
  undoToast(count === 1 ? 'Item deleted' : `${count} items deleted`, onUndo, { pill: 'undo-delete' });
}

export interface UndoToastPresenter<T> {
  tracker: UndoBatchTracker<T>;
  /** Adds `item` to the batch and shows the one pill for it. */
  addAndShow(item: T): void;
  /** Adds every item (an "Add all") and shows the pill once, not N times. */
  addAllAndShow(items: T[]): void;
}

let nextPresenterId = 0;

/**
 * Quick taps of the same kind share one pill with a running count. Each
 * presenter has its own pill, so "added to list" and "snoozed" never take each
 * other's place.
 */
export function createUndoToastPresenter<T>(options: {
  /** The pill's words for the batch size. */
  message: (count: number) => string;
  /** Called once per item, only when the person taps Undo. */
  restore: (item: T) => void;
  /**
   * Called once with the whole batch instead of `restore` per item
   * (HOUP-327): a restore that reads live state can't see its own sibling
   * calls land within one loop.
   */
  restoreAll?: (items: T[]) => void;
  /** Called once with the whole batch when the time passes with no Undo. */
  onExpire?: (items: T[]) => void;
  durationMs?: number;
}): UndoToastPresenter<T> {
  const durationMs = options.durationMs ?? UNDO_TOAST_MS;
  const pill = `undo-${++nextPresenterId}`;
  const tracker = createUndoBatchTracker<T>((expired) => options.onExpire?.(expired), durationMs);

  const present = () =>
    undoToast(
      options.message(tracker.count()),
      () => {
        const restored = tracker.restoreAll();
        if (options.restoreAll) options.restoreAll(restored);
        else restored.forEach(options.restore);
      },
      { ms: durationMs, pill }
    );

  return {
    tracker,
    addAndShow(item) {
      tracker.add(item);
      present();
    },
    addAllAndShow(items) {
      if (items.length === 0) return;
      items.forEach((item) => tracker.add(item));
      present();
    },
  };
}

/**
 * The single-tap change with Undo: patch one or more rows now, and write each
 * row's previous values back on Undo (`revertPatch`). A screen keeps one per
 * kind of change.
 */
export function createUndoPatchPresenter<Row extends { id: string }>(options: {
  /** The pill's words for the batch size; `latest` is the last row patched (to name it when `count` is 1). */
  message: (count: number, latest: Row) => string;
  /** The screen's row writer (useStoreHelpers' `patchRow`, which is stable, so callers can memoize the presenter on it). */
  apply: (id: string, patch: Partial<Row>) => void;
  durationMs?: number;
}) {
  let latest: Row | undefined;
  const presenter = createUndoToastPresenter<UndoablePatch<Row>>({
    message: (count) => options.message(count, latest!),
    restore: ({ id, revert }) => options.apply(id, revert),
    durationMs: options.durationMs,
  });
  return {
    /** Patches every row in `rows` and shows (or grows) the Undo pill. */
    run(rows: Row | Row[], patch: Partial<Row> | ((row: Row) => Partial<Row>)) {
      const list = Array.isArray(rows) ? rows : [rows];
      if (list.length === 0) return;
      latest = list[list.length - 1];
      presenter.addAllAndShow(
        list.map((row) => {
          const p = typeof patch === 'function' ? patch(row) : patch;
          const record = { id: row.id, revert: revertPatch(row, p) };
          options.apply(row.id, p);
          return record;
        })
      );
    },
  };
}

export type UndoPatchPresenter<Row extends { id: string }> = ReturnType<typeof createUndoPatchPresenter<Row>>;
