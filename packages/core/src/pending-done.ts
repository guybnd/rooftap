// Things finished on screen a moment before their store has caught up.
//
// Pop: when the Done stamp hits, the count rolls and the row leaves the list
// at the hit (Guy's pick "stamp" A). The write that finishes the item can
// hold the device for a moment, so the screen is told first, here, and the
// write follows. An id leaves this list on its own after `PENDING_DONE_MS`,
// so a write that never lands (or an undo) cannot keep a row hidden.
//
// Plain store, no React: read it with `useSyncExternalStore`.

/** How long an id stays here at most. */
export const PENDING_DONE_MS = 8000;
/** A row that leaves the list: how long its place takes to close, and how soon it has faded (1.8 = by 56% of the way). */
export const POP_ROW_LEAVE = { ms: 280, fadeBy: 1.8 } as const;

let ids: ReadonlySet<string> = new Set();
const listeners = new Set<() => void>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();

function set(next: Set<string>) {
  ids = next;
  listeners.forEach((fn) => fn());
}

/** The item with this id has just been finished on screen. */
export function notePendingDone(id: string): void {
  const old = timers.get(id);
  if (old) clearTimeout(old);
  timers.set(
    id,
    setTimeout(() => clearPendingDone(id), PENDING_DONE_MS)
  );
  if (!ids.has(id)) set(new Set(ids).add(id));
}

/** The store has caught up with this id, or the finish was taken back. */
export function clearPendingDone(id: string): void {
  const timer = timers.get(id);
  if (timer) clearTimeout(timer);
  timers.delete(id);
  if (!ids.has(id)) return;
  const next = new Set(ids);
  next.delete(id);
  set(next);
}

export function subscribePendingDone(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The ids finished on screen and not yet in the store. The same set until it changes. */
export function pendingDoneIds(): ReadonlySet<string> {
  return ids;
}

/** How many of `openIds` are already finished on screen. */
export function countPendingDone(openIds: readonly string[], pending: ReadonlySet<string> = ids): number {
  let n = 0;
  for (const id of openIds) if (pending.has(id)) n += 1;
  return n;
}

// ── Added, and still on its way to the list ──
// Pop: a new to-do flies out of the Add sheet and the count rolls when it
// lands (Guy's pick "slap" A), so the count leaves it out until then.

let adds: ReadonlySet<string> = new Set();
const addTimers = new Map<string, ReturnType<typeof setTimeout>>();

/** The item with this id is in the store and has not landed on the list yet. */
export function notePendingAdd(id: string): void {
  const old = addTimers.get(id);
  if (old) clearTimeout(old);
  addTimers.set(
    id,
    setTimeout(() => clearPendingAdd(id), PENDING_DONE_MS)
  );
  if (adds.has(id)) return;
  adds = new Set(adds).add(id);
  listeners.forEach((fn) => fn());
}

/** It has landed. */
export function clearPendingAdd(id: string): void {
  const timer = addTimers.get(id);
  if (timer) clearTimeout(timer);
  addTimers.delete(id);
  if (!adds.has(id)) return;
  const next = new Set(adds);
  next.delete(id);
  adds = next;
  listeners.forEach((fn) => fn());
}

/** The ids added and not yet landed. The same set until it changes. */
export function pendingAddIds(): ReadonlySet<string> {
  return adds;
}
