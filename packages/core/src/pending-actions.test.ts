import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createPendingActionTracker,
  createPendingWrite,
  createUndoPatchPill,
  createUndoPill,
  DEFAULT_PENDING_DELAY_MS,
  revertPatch,
  type ShowUndoPill,
} from './pending-actions';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('createPendingActionTracker', () => {
  it('is not pending before schedule', () => {
    const tracker = createPendingActionTracker();
    expect(tracker.isPending('a')).toBe(false);
  });

  it('start: marks pending immediately and notifies listeners', () => {
    const tracker = createPendingActionTracker();
    const listener = vi.fn();
    tracker.subscribe(listener);
    tracker.schedule('a', vi.fn());
    expect(tracker.isPending('a')).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('expire: fires onExpire and clears pending after the delay', () => {
    const tracker = createPendingActionTracker();
    const onExpire = vi.fn();
    tracker.schedule('a', onExpire, 4000);
    expect(tracker.isPending('a')).toBe(true);
    vi.advanceTimersByTime(3999);
    expect(tracker.isPending('a')).toBe(true);
    expect(onExpire).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onExpire).toHaveBeenCalledTimes(1);
    expect(tracker.isPending('a')).toBe(false);
  });

  it('cancel: reverts cleanly without calling onExpire', () => {
    const tracker = createPendingActionTracker();
    const onExpire = vi.fn();
    tracker.schedule('a', onExpire);
    tracker.cancel('a');
    expect(tracker.isPending('a')).toBe(false);
    vi.advanceTimersByTime(DEFAULT_PENDING_DELAY_MS);
    expect(onExpire).not.toHaveBeenCalled();
  });

  it('cancel is a no-op for an id that was never scheduled', () => {
    const tracker = createPendingActionTracker();
    expect(() => tracker.cancel('missing')).not.toThrow();
  });

  it('re-scheduling the same id restarts only that id\'s own timer', () => {
    const tracker = createPendingActionTracker();
    const onExpire = vi.fn();
    tracker.schedule('a', onExpire, 4000);
    vi.advanceTimersByTime(3000);
    tracker.schedule('a', onExpire, 4000); // re-tap within window
    vi.advanceTimersByTime(3000);
    expect(onExpire).not.toHaveBeenCalled(); // would have fired at t=4000 without the restart
    vi.advanceTimersByTime(1000);
    expect(onExpire).toHaveBeenCalledTimes(1);
  });

  it('does not coalesce across items: item A expiring does not touch item B\'s timer', () => {
    const tracker = createPendingActionTracker();
    const onExpireA = vi.fn();
    const onExpireB = vi.fn();
    tracker.schedule('a', onExpireA, 1000);
    tracker.schedule('b', onExpireB, 4000);
    vi.advanceTimersByTime(1000);
    expect(onExpireA).toHaveBeenCalledTimes(1);
    expect(onExpireB).not.toHaveBeenCalled();
    expect(tracker.isPending('b')).toBe(true);
    vi.advanceTimersByTime(3000);
    expect(onExpireB).toHaveBeenCalledTimes(1);
  });

  it('pendingIds reflects the live set', () => {
    const tracker = createPendingActionTracker();
    tracker.schedule('a', vi.fn());
    tracker.schedule('b', vi.fn());
    expect([...tracker.pendingIds()].sort()).toEqual(['a', 'b']);
    tracker.cancel('a');
    expect([...tracker.pendingIds()]).toEqual(['b']);
  });

  it('unsubscribe stops further notifications', () => {
    const tracker = createPendingActionTracker();
    const listener = vi.fn();
    const unsubscribe = tracker.subscribe(listener);
    unsubscribe();
    tracker.schedule('a', vi.fn());
    expect(listener).not.toHaveBeenCalled();
  });
});

describe('createPendingWrite', () => {
  it('runs a held write once, however many times it is flushed', () => {
    const pending = createPendingWrite();
    const write = vi.fn();
    pending.hold(write);
    pending.flush();
    pending.flush();
    expect(write).toHaveBeenCalledTimes(1);
  });

  it('a cancelled write never runs', () => {
    const pending = createPendingWrite();
    const write = vi.fn();
    pending.hold(write);
    pending.cancel();
    pending.flush();
    expect(write).not.toHaveBeenCalled();
  });
});

/** Stands in for a toast: remembers what it shows and says when it closes. */
function fakePill() {
  const shown: { label: string; onUndo: () => void; onClosed: () => void }[] = [];
  const show: ShowUndoPill = (label, pill) => shown.push({ label, ...pill });
  return { show, labels: () => shown.map((s) => s.label), undo: () => shown.at(-1)!.onUndo(), close: () => shown.at(-1)!.onClosed() };
}

describe('createUndoPill', () => {
  const message = (n: number) => `${n} deleted`;

  it('grows one pill, and Undo puts the whole batch back once', () => {
    const pill = fakePill();
    const restore = vi.fn();
    const undo = createUndoPill<string>(pill.show, { message, restore });
    undo.addAndShow('a');
    undo.addAllAndShow(['b', 'c']);
    expect(pill.labels()).toEqual(['1 deleted', '3 deleted']);
    pill.undo();
    pill.undo();
    expect(restore.mock.calls).toEqual([['a'], ['b'], ['c']]);
  });

  it('works for as long as the pill is up, also past its duration', () => {
    const pill = fakePill();
    const restore = vi.fn();
    createUndoPill<string>(pill.show, { message, restore }).addAndShow('a');
    // A pointer on the web toast keeps it up.
    vi.advanceTimersByTime(60_000);
    pill.undo();
    expect(restore).toHaveBeenCalledWith('a');
  });

  it('a closed pill hands its batch to onExpire, and the next one starts at one', () => {
    const pill = fakePill();
    const onExpire = vi.fn();
    const undo = createUndoPill<string>(pill.show, { message, onExpire });
    undo.addAndShow('a');
    pill.close();
    expect(onExpire).toHaveBeenCalledWith(['a']);
    undo.addAndShow('b');
    expect(pill.labels().at(-1)).toBe('1 deleted');
  });

  it('closing after an Undo does not expire anything', () => {
    const pill = fakePill();
    const onExpire = vi.fn();
    createUndoPill<string>(pill.show, { message, onExpire }).addAndShow('a');
    pill.undo();
    pill.close();
    expect(onExpire).not.toHaveBeenCalled();
  });
});

describe('createUndoPatchPill', () => {
  type Row = { id: string; due: string; time?: string | null };

  it('a row patched twice counts once and goes back to how it was before the first', () => {
    const pill = fakePill();
    let row: Row = { id: 'a', due: '2026-12-23', time: null };
    const undo = createUndoPatchPill<Row>(pill.show, {
      message: (n) => `${n} snoozed`,
      apply: (_id, patch) => {
        row = { ...row, ...patch };
      },
    });
    undo.run(row, { due: '2026-12-24' });
    undo.run(row, { due: '2026-12-31', time: '09:00' });
    expect(pill.labels().at(-1)).toBe('1 snoozed');
    pill.undo();
    expect(row).toEqual({ id: 'a', due: '2026-12-23', time: null });
  });
});

describe('revertPatch', () => {
  it('captures the current value of every patched key, and only those', () => {
    const row = { id: 'a', status: 'have', status_changed_at: '2026-10-01T00:00:00Z', name: 'Milk', snoozed: null as string | null };
    const patch = { status: 'needed', status_changed_at: '2026-10-18T00:00:00Z', snoozed: '2026-10-20' };
    expect(revertPatch(row, patch)).toEqual({ status: 'have', status_changed_at: '2026-10-01T00:00:00Z', snoozed: null });
  });

  it('round-trips: applying the patch then the revert restores the row', () => {
    const row = { id: 'a', done: false, completed_at: null as string | null };
    const patch = { done: true, completed_at: '2026-10-18T00:00:00Z' };
    const revert = revertPatch(row, patch);
    expect({ ...row, ...patch, ...revert }).toEqual(row);
  });
});
