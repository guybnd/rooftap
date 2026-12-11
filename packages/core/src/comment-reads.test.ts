import { describe, expect, it } from 'vitest';
import { newCommentsSince, toUnreadComments } from './comment-reads';

const row = (kind: string, id: string, at: string, n: number | string = 1) => ({
  kind,
  entity_id: id,
  title: `Item ${id}`,
  is_private: kind === 'task' ? true : null,
  owner_id: kind === 'task' ? 'u-ava' : null,
  last_comment_id: `c-${id}`,
  last_user_id: 'u-noa',
  last_content: 'Monday works',
  last_at: at,
  unread_count: n,
});

describe('toUnreadComments (HOUP-893)', () => {
  it('sorts newest first, keeps the privacy and counts bigint strings', () => {
    const out = toUnreadComments([row('cost', 'c1', '2026-12-10T09:00:00Z', '3'), row('task', 't1', '2026-12-11T09:00:00Z')]);
    expect(out.map((i) => i.entityId)).toEqual(['t1', 'c1']);
    expect(out[0].privacy).toEqual({ private: true, owner: 'u-ava' });
    expect(out[1].privacy).toEqual({ private: false, owner: null });
    expect(out[1].count).toBe(3);
  });

  it('drops kinds this app does not know', () => {
    expect(toUnreadComments([row('policy', 'p1', '2026-12-11T09:00:00Z')])).toEqual([]);
    expect(toUnreadComments(null)).toEqual([]);
  });
});

describe('newCommentsSince (HOUP-893)', () => {
  it('uses my mark, or with none the 30-day window of the Home card', () => {
    expect(newCommentsSince('2026-12-11T08:00:00.000Z')).toBe('2026-12-11T08:00:00.000Z');
    expect(newCommentsSince(null, Date.parse('2026-12-31T00:00:00.000Z'))).toBe('2026-12-01T00:00:00.000Z');
  });
});
