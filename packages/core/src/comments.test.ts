import { describe, expect, it, vi } from 'vitest';
import {
  listEntityComments,
  postEntityComment,
  deleteEntityComment,
  commentDateLabel,
  writtenWhileWaiting,
  countEntityCommentsBulk,
  summarizeEntityCommentsBulk,
  type EntityCommentsTarget,
} from './comments';
import { fakeCappedServer } from './data/fake-capped-server';

type QueryResult = { data: unknown; error: unknown };

function makeQueryBuilder(result: QueryResult) {
  const builder: Record<string, unknown> = {
    select: vi.fn(() => builder),
    eq: vi.fn(() => builder),
    in: vi.fn(() => builder),
    order: vi.fn(() => Object.assign(Promise.resolve(result), builder)),
    limit: vi.fn(() => Promise.resolve(result)),
    insert: vi.fn(() => builder),
    delete: vi.fn(() => builder),
    single: vi.fn(() => Promise.resolve(result)),
  };
  return builder;
}

function makeFakeSupabase(result: QueryResult) {
  const from = vi.fn(() => makeQueryBuilder(result));
  return { from, __from: from };
}

const target: EntityCommentsTarget = {
  table: 'household_task_comments',
  fkColumn: 'household_task_id',
  entityId: 'task-1',
};

describe('listEntityComments', () => {
  it('scopes the query to the target table/fk/entity and returns rows', async () => {
    const rows = [{ id: 'c1', user_id: 'u1', content: 'hi', created_at: '2026-01-01T00:00:00Z' }];
    const supabase = makeFakeSupabase({ data: rows, error: null });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const result = await listEntityComments(supabase as any, target);
    expect(result).toEqual(rows);
    expect(supabase.__from).toHaveBeenCalledWith('household_task_comments');
  });

  it('returns an empty array when the query yields no data', async () => {
    const supabase = makeFakeSupabase({ data: null, error: null });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const result = await listEntityComments(supabase as any, target);
    expect(result).toEqual([]);
  });
});

describe('a read that fails', () => {
  it('throws, so an item with comments never says it has none', async () => {
    const failing = () => makeFakeSupabase({ data: null, error: new Error('Failed to fetch') }) as never;
    await expect(listEntityComments(failing(), target)).rejects.toThrow('Failed to fetch');
  });
});

describe('postEntityComment', () => {
  it('inserts with the fk column set to the entity id and returns the saved row', async () => {
    const saved = { id: 'c2', user_id: 'u1', content: 'new comment', created_at: '2026-01-02T00:00:00Z' };
    const supabase = makeFakeSupabase({ data: saved, error: null });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const result = await postEntityComment(supabase as any, target, 'u1', 'new comment');
    expect(result).toEqual(saved);
    const builder = supabase.__from.mock.results[0].value;
    expect(builder.insert).toHaveBeenCalledWith({
      household_task_id: 'task-1',
      user_id: 'u1',
      content: 'new comment',
    });
  });

  it('throws when the insert fails', async () => {
    const supabase = makeFakeSupabase({ data: null, error: new Error('insert failed') });
    await expect(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      postEntityComment(supabase as any, target, 'u1', 'new comment')
    ).rejects.toThrow('insert failed');
  });
});

describe('countEntityCommentsBulk', () => {
  it('tallies rows client-side into a per-entity count map', async () => {
    const rows = [
      { household_task_id: 'task-1' },
      { household_task_id: 'task-1' },
      { household_task_id: 'task-2' },
    ];
    const supabase = makeFakeSupabase({ data: rows, error: null });
    const result = await countEntityCommentsBulk(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase as any,
      'household_task_comments',
      'household_task_id',
      ['task-1', 'task-2', 'task-3']
    );
    expect(result).toEqual({ 'task-1': 2, 'task-2': 1 });
    expect(supabase.__from).toHaveBeenCalledWith('household_task_comments');
    const builder = supabase.__from.mock.results[0].value;
    expect(builder.in).toHaveBeenCalledWith('household_task_id', ['task-1', 'task-2', 'task-3']);
  });

  it('omits entities with zero comments from the result (not a 0 entry)', async () => {
    const supabase = makeFakeSupabase({ data: [{ household_task_id: 'task-1' }], error: null });
    const result = await countEntityCommentsBulk(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase as any,
      'household_task_comments',
      'household_task_id',
      ['task-1', 'task-2']
    );
    expect(result).toEqual({ 'task-1': 1 });
    expect('task-2' in result).toBe(false);
  });

  it('returns an empty map without querying when entityIds is empty', async () => {
    const supabase = makeFakeSupabase({ data: null, error: null });
    const result = await countEntityCommentsBulk(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase as any,
      'household_task_comments',
      'household_task_id',
      []
    );
    expect(result).toEqual({});
    expect(supabase.__from).not.toHaveBeenCalled();
  });
});

describe('deleteEntityComment', () => {
  it('deletes by id on the given table', async () => {
    const builder = makeQueryBuilder({ data: null, error: null });
    builder.eq = vi.fn(() => Promise.resolve({ data: null, error: null }));
    const supabase = { from: vi.fn(() => builder) };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await deleteEntityComment(supabase as any, 'household_task_comments', 'c1');
    expect(supabase.from).toHaveBeenCalledWith('household_task_comments');
    expect(builder.delete).toHaveBeenCalled();
    expect(builder.eq).toHaveBeenCalledWith('id', 'c1');
  });

  it('throws when the delete fails', async () => {
    const builder = makeQueryBuilder({ data: null, error: null });
    builder.eq = vi.fn(() => Promise.resolve({ data: null, error: new Error('delete failed') }));
    const supabase = { from: vi.fn(() => builder) };
    await expect(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      deleteEntityComment(supabase as any, 'household_task_comments', 'c1')
    ).rejects.toThrow('delete failed');
  });
});

describe('summarizeEntityCommentsBulk (HOUP-894)', () => {
  // A chain that resolves by what was asked: id-only rows, the capped newest
  // rows, or one item's newest with its exact count.
  function fake(all: { household_task_id: string; user_id: string; content: string; created_at: string }[], cap: number) {
    const newestFirst = [...all].sort((a, b) => b.created_at.localeCompare(a.created_at));
    return {
      from: () => {
        let cols = '';
        let one: string | null = null;
        let limit = Infinity;
        const chain: Record<string, unknown> = {
          select: (c: string) => ((cols = c), chain),
          in: () => chain,
          eq: (_c: string, v: string) => ((one = v), chain),
          order: () => chain,
          limit: (n: number) => ((limit = n), chain),
          then: (resolve: (v: unknown) => unknown) => {
            if (one) {
              const rows = newestFirst.filter((r) => r.household_task_id === one);
              return Promise.resolve({ data: rows.slice(0, limit), count: rows.length }).then(resolve);
            }
            if (cols === 'id, household_task_id') return Promise.resolve({ data: all.map((r, i) => ({ id: `c${i}`, household_task_id: r.household_task_id })) }).then(resolve);
            return Promise.resolve({ data: newestFirst.slice(0, Math.min(limit, cap)) }).then(resolve);
          },
        };
        return chain;
      },
    };
  }

  it('counts every comment and still names the newest of an item past the cap', async () => {
    const rows = [
      { household_task_id: 'busy', user_id: 'a', content: 'new 1', created_at: '2026-12-10T10:00:00Z' },
      { household_task_id: 'busy', user_id: 'a', content: 'new 2', created_at: '2026-12-10T09:00:00Z' },
      { household_task_id: 'quiet', user_id: 'b', content: 'old', created_at: '2026-11-01T09:00:00Z' },
    ];
    const out = await summarizeEntityCommentsBulk(fake(rows, 2) as never, 'household_task_comments', 'household_task_id', ['busy', 'quiet']);
    expect(out.busy).toEqual({ count: 2, latest: { user_id: 'a', content: 'new 1', created_at: '2026-12-10T10:00:00Z' } });
    expect(out.quiet).toMatchObject({ count: 1, latest: { user_id: 'b', content: 'old', created_at: '2026-11-01T09:00:00Z' } });
  });
});

describe('more comments than one answer holds', () => {
  const comments = Array.from({ length: 2300 }, (_, i) => ({
    id: `c${String(i).padStart(5, '0')}`,
    household_task_id: i < 2200 ? 'busy' : 'quiet',
    user_id: 'a',
    content: `note ${i}`,
    created_at: new Date(Date.UTC(2026, 11, 1) - i * 60_000).toISOString(),
  }));
  const server = () => fakeCappedServer({ household_task_comments: comments }).client as never;

  it('counts them all', async () => {
    expect(await countEntityCommentsBulk(server(), 'household_task_comments', 'household_task_id', ['busy', 'quiet'])).toEqual({ busy: 2200, quiet: 100 });
  });
  it('counts them all on the comment lines too', async () => {
    const out = await summarizeEntityCommentsBulk(server(), 'household_task_comments', 'household_task_id', ['busy', 'quiet']);
    expect(out.busy).toMatchObject({ count: 2200, latest: { content: 'note 0' } });
    expect(out.quiet).toMatchObject({ count: 100, latest: { content: 'note 2200' } });
  });
});

describe('update bylines (HOUP-837)', () => {
  const now = new Date(2026, 11, 11, 10);
  it('labels today, this year and another year', () => {
    expect(commentDateLabel(new Date(2026, 11, 11, 8).toISOString(), now)).toBe('today');
    expect(commentDateLabel(new Date(2026, 11, 2, 8).toISOString(), now)).toBe('Dec 2');
    expect(commentDateLabel(new Date(2025, 10, 20, 8).toISOString(), now)).toBe('Nov 20, 2025');
  });
  it('marks updates written while waiting', () => {
    expect(writtenWhileWaiting({ created_at: '2026-12-03T00:00:00Z' }, '2026-12-02T00:00:00Z')).toBe(true);
    expect(writtenWhileWaiting({ created_at: '2026-12-01T00:00:00Z' }, '2026-12-02T00:00:00Z')).toBe(false);
    expect(writtenWhileWaiting({ created_at: '2026-12-03T00:00:00Z' }, null)).toBe(false);
  });
});
