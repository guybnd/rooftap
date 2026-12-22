import { describe, expect, it } from 'vitest';
import { nowStackHeight, nowStackPlace, nowStackQueueAt, nowStackRankWindow, nowStackSameCard, nowStackScrubQueue, NOW_STACK_NO_RANK } from './now-stack';

describe('nowStackPlace', () => {
  it('is how far down the stack a card is, wrapped round the queue', () => {
    expect(nowStackPlace(0, 0, 4)).toBe(0);
    expect(nowStackPlace(1, 0, 4)).toBe(1);
    expect(nowStackPlace(1, 0.25, 4)).toBe(0.75);
    // The card before the top one is past count - 1: off the left edge, coming in as pos goes back.
    expect(nowStackPlace(-1, 0, 4)).toBe(3);
    expect(nowStackPlace(-1, -0.5, 4)).toBe(3.5);
    // The flicked card is before the top one at once, and at the back once the stack has stepped.
    expect(nowStackPlace(0, 0.5, 4)).toBe(3.5);
    expect(nowStackPlace(0, 1, 4)).toBe(3);
    // Whole turns of the queue are the same card.
    expect(nowStackPlace(9, 1, 4)).toBe(0);
  });
  it('leaves one card where it is', () => {
    expect(nowStackPlace(3, 3, 1)).toBe(0);
  });
});

describe('nowStackSameCard and nowStackQueueAt', () => {
  it('never matches an empty slot to a card, for any queue length (round 12: rank 2 of 6 stood as coming back)', () => {
    for (let n = 1; n <= 40; n++)
      for (let r = -2 * n; r <= 2 * n; r++) {
        expect(nowStackSameCard(-1e9, r, n)).toBe(false);
        expect(nowStackSameCard(r, -1e9, n)).toBe(false);
      }
    expect(NOW_STACK_NO_RANK).toBe(-1e9);
  });
  it('count whole turns as the same card', () => {
    expect(nowStackSameCard(2, 10, 4)).toBe(true);
    expect(nowStackSameCard(2, 9, 4)).toBe(false);
    expect(nowStackSameCard(2, 2, 0)).toBe(false);
    expect(nowStackQueueAt(-1, 0, 4)).toBe(3);
    expect(nowStackQueueAt(7, 5, 4)).toBe(2);
  });
});

describe('nowStackHeight', () => {
  const h = [200, 120, 160];
  it('is the top card height at rest and eases to the next card height as the stack steps', () => {
    expect(nowStackHeight(0, 0, h, -1e9, 0)).toBe(200);
    expect(nowStackHeight(0.5, 0, h, -1e9, 0)).toBe(160);
    expect(nowStackHeight(1, 0, h, -1e9, 0)).toBe(120);
  });
  it('eases to a shorter card before it on a pull back, with no jump at the end (Guy: "super janky until it settles")', () => {
    // On 0 (200 tall), pulling back to -1 = queue place 2 (160 tall).
    expect(nowStackHeight(-0.5, 0, h, -1e9, 0)).toBe(180);
    expect(nowStackHeight(-1, 0, h, -1e9, 0)).toBe(160);
  });
  it('uses a leaving card height on its rank, and a neighbour for a card not measured yet', () => {
    expect(nowStackHeight(4, 5, [100, 0], 4, 300)).toBe(300);
    expect(nowStackHeight(4.5, 5, [100, 0], 4, 300)).toBe(200);
    expect(nowStackHeight(0.5, 0, [100, 0], -1e9, 0)).toBe(100);
  });
});

describe('nowStackScrubQueue', () => {
  it('puts the stack between two cards while the finger is between their segments', () => {
    // Queue places 0..2 sit on bar segments 1, 2 and 5 (0, 3 and 4 are done).
    const segs = [1, 2, 5];
    expect(nowStackScrubQueue(1, segs)).toBe(0);
    expect(nowStackScrubQueue(1.5, segs)).toBe(0.5);
    expect(nowStackScrubQueue(3.5, segs)).toBe(1.5);
    expect(nowStackScrubQueue(5, segs)).toBe(2);
  });
  it('stays on the end cards past them, skips cards off the bar, and is -1 with none on it', () => {
    expect(nowStackScrubQueue(0, [1, 2])).toBe(0);
    expect(nowStackScrubQueue(6, [1, 2])).toBe(1);
    expect(nowStackScrubQueue(2, [1, -1, 3])).toBe(1);
    expect(nowStackScrubQueue(2, [-1, -1])).toBe(-1);
  });
  it('snaps to the nearest card when the bar is not in queue order', () => {
    expect(nowStackScrubQueue(2.2, [4, 2, 0])).toBe(1);
  });
});

describe('nowStackRankWindow', () => {
  it('gives the card at each rank for whole turns round the origin', () => {
    const w = nowStackRankWindow(['a', 'b', 'c'], 0, null);
    expect(w.rank0).toBe(-3);
    expect(w.ids).toHaveLength(13);
    expect(w.ids.slice(2, 6)).toEqual(['c', 'a', 'b', 'c']);
  });
  it('puts a leaving card on top with the queue after it', () => {
    expect(nowStackRankWindow(['b', 'c'], 1, { id: 'a', rank: 0 })).toEqual({ rank0: -1, ids: [null, 'a', 'b', 'c', 'b'] });
    expect(nowStackRankWindow([], 0, { id: 'a', rank: 0 })).toEqual({ rank0: -1, ids: [null, 'a'] });
  });
});
