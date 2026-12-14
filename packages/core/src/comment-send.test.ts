import { describe, expect, it } from 'vitest';
import { COMMENT_SEND, commentFlyAt, commentKey, commentsOldestFirst } from './comment-send';
import { POP_SPRING } from './pop-motion';

const c = (id: string, at: string, extra = {}) => ({ id, user_id: 'u', content: id, created_at: at, ...extra });

describe('comment send (HOUP-920, mock values)', () => {
  it('keeps the mock values', () => {
    expect(COMMENT_SEND.fly).toEqual(POP_SPRING);
    expect(COMMENT_SEND.press.response).toBeCloseTo(0.36 * 0.6);
    expect(COMMENT_SEND.pressScale).toBe(0.88);
    expect(COMMENT_SEND.landHapticMs).toBe(200);
    expect(COMMENT_SEND.arriveFromPx).toBe(-46);
    expect(COMMENT_SEND.wiggleDeg).toEqual([0, -2, 1.6, -0.8, 0]);
    expect([COMMENT_SEND.wiggleDelayMs, COMMENT_SEND.wiggleMs]).toEqual([260, 320]);
  });

  it('puts the newest comment last, by the box', () => {
    const list = [c('b', '2026-12-14T02:00:00Z'), c('a', '2026-12-14T01:00:00Z'), c('c', '2026-12-14T03:00:00Z')];
    expect(commentsOldestFirst(list).map((x) => x.id)).toEqual(['a', 'b', 'c']);
    expect(list.map((x) => x.id)).toEqual(['b', 'a', 'c']);
  });

  it('keeps an optimistic comment on its first key once saved', () => {
    expect(commentKey(c('saved', 'x', { localKey: 'temp' }))).toBe('temp');
    expect(commentKey(c('saved', 'x'))).toBe('saved');
  });

  it('flies from the box to the bubble, radius 19 to 14', () => {
    const box = { x: 10, y: 400, width: 200, height: 38 };
    const bubble = { x: 12, y: 300, width: 280, height: 50 };
    expect(commentFlyAt(box, bubble, 0)).toEqual({ x: 10, y: 400, width: 200, radius: 19 });
    expect(commentFlyAt(box, bubble, 1)).toEqual({ x: 12, y: 300, width: 280, radius: 14 });
    // Past 1 while the spring overshoots, the radius stays at the bubble's.
    expect(commentFlyAt(box, bubble, 1.06).radius).toBe(14);
    expect(commentFlyAt(box, bubble, 1.06).y).toBeLessThan(300);
  });
});
