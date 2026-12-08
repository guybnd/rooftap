import { afterEach, describe, expect, it, vi } from 'vitest';
import { PENDING_DONE_MS, clearPendingDone, countPendingDone, notePendingDone, pendingDoneIds, subscribePendingDone } from './pending-done';

afterEach(() => {
  vi.useRealTimers();
  [...pendingDoneIds()].forEach(clearPendingDone);
});

describe('pending done', () => {
  it('tells its listeners once per change and hands out a new set', () => {
    const seen: number[] = [];
    const stop = subscribePendingDone(() => seen.push(pendingDoneIds().size));
    const before = pendingDoneIds();
    notePendingDone('a');
    notePendingDone('a');
    expect(pendingDoneIds()).not.toBe(before);
    clearPendingDone('a');
    clearPendingDone('a');
    stop();
    notePendingDone('b');
    expect(seen).toEqual([1, 0]);
  });

  it('counts only the open ids that are finished on screen', () => {
    notePendingDone('a');
    notePendingDone('z');
    expect(countPendingDone(['a', 'b', 'c'])).toBe(1);
  });

  it('lets an id go on its own, so a write that never lands cannot hide a row', () => {
    vi.useFakeTimers();
    notePendingDone('a');
    vi.advanceTimersByTime(PENDING_DONE_MS - 1);
    expect(pendingDoneIds().has('a')).toBe(true);
    vi.advanceTimersByTime(1);
    expect(pendingDoneIds().has('a')).toBe(false);
  });
});
