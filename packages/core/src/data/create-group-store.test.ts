import { afterEach, describe, expect, it, vi } from 'vitest';
import { observable } from '@legendapp/state';
import {
  createFallbackScheduler,
  createCatchUp,
  MAX_SERVER_ERROR_ATTEMPTS,
  reconcileDeletedRows,
  reconcileHiddenRows,
  whenPullsSettled,
  writeErrorAction,
  type GroupRecord,
  type SyncedRow,
} from './create-group-store';

interface Row extends SyncedRow {
  title: string;
}

function makeSupabaseMock(deletedIds: string[]) {
  const builder: Record<string, unknown> = {
    select: vi.fn(() => builder),
    eq: vi.fn(() => builder),
    then: (resolve: (v: unknown) => void, reject?: (e: unknown) => void) =>
      Promise.resolve({ data: deletedIds.map((id) => ({ id })), error: null }).then(resolve, reject),
  };
  return { from: vi.fn(() => builder) };
}

// HOUP-243: a delete missed while the realtime channel is briefly down gets
// stranded once ANY later row on the same collection is delivered — that
// event advances the shared `lastSync` watermark past the missed row's
// `updated_at`, and the fallback delta pull's `.gt(updated_at, lastSync)`
// then skips it forever. reconcileDeletedRows must remove a locally-cached
// row the server reports deleted WITHOUT consulting lastSync at all, so it
// converges regardless of where the watermark has drifted to.
describe('reconcileDeletedRows', () => {
  it('removes a locally-cached row the server reports as deleted, independent of any watermark', async () => {
    const store$ = observable<GroupRecord<Row>>({
      'task-a': { id: 'task-a', group_id: 'group-1', deleted: false, title: 'Buy milk' },
      'task-b': { id: 'task-b', group_id: 'group-1', deleted: false, title: 'Take out trash' },
    });
    const supabase = makeSupabaseMock(['task-a']);

    await reconcileDeletedRows({ supabase } as never, 'household_tasks', 'group-1', store$);

    expect(store$.peek()).toEqual({
      'task-b': { id: 'task-b', group_id: 'group-1', deleted: false, title: 'Take out trash' },
    });
  });

  it('is a no-op when the server reports no deleted rows for the group', async () => {
    const store$ = observable<GroupRecord<Row>>({
      'task-a': { id: 'task-a', group_id: 'group-1', deleted: false, title: 'Buy milk' },
    });
    const supabase = makeSupabaseMock([]);

    await reconcileDeletedRows({ supabase } as never, 'household_tasks', 'group-1', store$);

    expect(store$.peek()).toEqual({
      'task-a': { id: 'task-a', group_id: 'group-1', deleted: false, title: 'Buy milk' },
    });
  });

  it('ignores a deleted id the group has no local copy of', async () => {
    const store$ = observable<GroupRecord<Row>>({
      'task-a': { id: 'task-a', group_id: 'group-1', deleted: false, title: 'Buy milk' },
    });
    const supabase = makeSupabaseMock(['task-never-seen-locally']);

    await reconcileDeletedRows({ supabase } as never, 'household_tasks', 'group-1', store$);

    expect(store$.peek()).toEqual({
      'task-a': { id: 'task-a', group_id: 'group-1', deleted: false, title: 'Buy milk' },
    });
  });

  it('swallows query failures so a transient error never throws — the 24h reset pull remains the backstop', async () => {
    const store$ = observable<GroupRecord<Row>>({
      'task-a': { id: 'task-a', group_id: 'group-1', deleted: false, title: 'Buy milk' },
    });
    const supabase = { from: vi.fn(() => { throw new Error('network down'); }) };

    await expect(
      reconcileDeletedRows({ supabase } as never, 'household_tasks', 'group-1', store$),
    ).resolves.toBeUndefined();
    expect(store$.peek()).toEqual({
      'task-a': { id: 'task-a', group_id: 'group-1', deleted: false, title: 'Buy milk' },
    });
  });
});

// Stuck-sync fix: a write the server keeps refusing must not hold the outbox
// (and the "Syncing 1 pending change" banner) forever.
describe('writeErrorAction', () => {
  const online = { online: true, attempts: 1 };

  it('drops a permanent error at once', () => {
    expect(writeErrorAction({ message: 'violates row-level security', code: '42501' }, 403, online)).toBe('drop');
  });

  it('keeps retrying a request that got no answer, however many times it failed', () => {
    const error = { message: 'TypeError: Failed to fetch' };
    expect(writeErrorAction(error, 0, { online: true, attempts: 500 })).toBe('retry');
    expect(writeErrorAction(error, undefined, { online: true, attempts: 500 })).toBe('retry');
  });

  it('keeps retrying while offline', () => {
    expect(writeErrorAction({ message: 'server error' }, 503, { online: false, attempts: 500 })).toBe('retry');
  });

  it('retries a child row refused for a missing parent, then drops it', () => {
    const error = { message: 'violates foreign key constraint', code: '23503' };
    expect(writeErrorAction(error, 409, { online: true, attempts: 1 })).toBe('retry');
    expect(writeErrorAction(error, 409, { online: true, attempts: MAX_SERVER_ERROR_ATTEMPTS })).toBe('drop');
  });

  it('retries a server error a few times, then drops it', () => {
    const error = { message: 'canceling statement due to statement timeout', code: '57014' };
    expect(writeErrorAction(error, 500, { online: true, attempts: MAX_SERVER_ERROR_ATTEMPTS - 1 })).toBe('retry');
    expect(writeErrorAction(error, 500, { online: true, attempts: MAX_SERVER_ERROR_ATTEMPTS })).toBe('drop');
    expect(writeErrorAction({ message: 'JWT expired', code: 'PGRST301' }, 401, { online: true, attempts: MAX_SERVER_ERROR_ATTEMPTS })).toBe('drop');
  });
});

// The fallback pull only runs fast while realtime is down. A healthy channel
// already delivers every change, so polling each store every 20s on top of it
// only filled the hosted Supabase request logs.
describe('createFallbackScheduler', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  const intervals = { fast: 20_000, healthy: 300_000 };

  it('pulls fast until the channel joins, then slows to the safety net', () => {
    vi.useFakeTimers();
    const sync = vi.fn();
    const scheduler = createFallbackScheduler(sync, intervals);
    scheduler.start();
    vi.advanceTimersByTime(40_000);
    expect(sync).toHaveBeenCalledTimes(2);

    scheduler.onChannelStatus('SUBSCRIBED');
    expect(sync).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(299_000);
    expect(sync).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(1_000);
    expect(sync).toHaveBeenCalledTimes(3);
  });

  it('pulls at once on a channel failure, goes fast, and catches up on rejoin', () => {
    vi.useFakeTimers();
    const sync = vi.fn();
    const scheduler = createFallbackScheduler(sync, intervals);
    scheduler.start();
    scheduler.onChannelStatus('SUBSCRIBED');

    scheduler.onChannelStatus('CHANNEL_ERROR');
    expect(sync).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(20_000);
    expect(sync).toHaveBeenCalledTimes(2);

    scheduler.onChannelStatus('SUBSCRIBED');
    expect(sync).toHaveBeenCalledTimes(3);
    vi.advanceTimersByTime(60_000);
    expect(sync).toHaveBeenCalledTimes(3);
  });

  it('runs no timer while stopped (backgrounded)', () => {
    vi.useFakeTimers();
    const sync = vi.fn();
    const scheduler = createFallbackScheduler(sync, intervals);
    scheduler.start();
    scheduler.stop();
    scheduler.onChannelStatus('SUBSCRIBED');
    vi.advanceTimersByTime(600_000);
    expect(sync).not.toHaveBeenCalled();

    scheduler.start();
    vi.advanceTimersByTime(300_000);
    expect(sync).toHaveBeenCalledTimes(1);
  });
});

describe('whenPullsSettled', () => {
  it('waits for the store to load and for every pull in flight to finish', () => {
    const state$ = observable({ isLoaded: false, isGetting: true });
    const run = vi.fn();
    whenPullsSettled(state$, run);
    expect(run).not.toHaveBeenCalled();
    state$.isLoaded.set(true);
    expect(run).not.toHaveBeenCalled();
    state$.isGetting.set(false);
    expect(run).toHaveBeenCalledTimes(1);
    state$.isGetting.set(true);
    state$.isGetting.set(false);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('runs at once when nothing is in flight', () => {
    const run = vi.fn();
    whenPullsSettled(observable({ isLoaded: true, isGetting: false }), run);
    expect(run).toHaveBeenCalledTimes(1);
  });
});

// Coming back to the app fired a pull and a delete check for every mounted
// reader of a store, several times over (app active, network events, each
// channel rejoin). One store now shares one pull per burst.
describe('createCatchUp', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('runs the first request at once and folds a burst into one trailing pull', () => {
    vi.useFakeTimers();
    const state$ = observable({ isLoaded: true, isGetting: false });
    const pull = vi.fn(() => state$.isGetting.set(true));
    const request = createCatchUp(state$, pull, 1_000);

    request();
    expect(pull).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 50; i++) request();
    expect(pull).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(1_000);
    // Still waiting for the first pull to land.
    expect(pull).toHaveBeenCalledTimes(1);
    state$.isGetting.set(false);
    expect(pull).toHaveBeenCalledTimes(2);
  });

  it('waits out the gap even before Legend marks the pull as running', () => {
    vi.useFakeTimers();
    const state$ = observable({ isLoaded: true, isGetting: false });
    const pull = vi.fn();
    const request = createCatchUp(state$, pull, 1_000);

    request();
    request();
    request();
    expect(pull).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1_000);
    expect(pull).toHaveBeenCalledTimes(2);

    vi.advanceTimersByTime(5_000);
    request();
    expect(pull).toHaveBeenCalledTimes(3);
  });
});

// A row someone makes "Just me" is hidden from everyone else by row-level
// security, and no event tells their devices, so the old shared copy stayed
// on screen (Guy, Dec 1: Tegan still saw a to-do he made Just me).
describe('reconcileHiddenRows', () => {
  type Cached = Row & { created_at: string | null };
  function hiddenMock(visibleIds: string[], opts: { failIn?: boolean } = {}) {
    const calls: { inIds?: string[] }[] = [];
    const from = vi.fn(() => {
      const call: { head?: boolean; inIds?: string[] } = {};
      calls.push(call);
      const builder: Record<string, unknown> = {
        select: vi.fn((_c: string, o?: { head?: boolean }) => {
          call.head = !!o?.head;
          return builder;
        }),
        eq: vi.fn(() => builder),
        in: vi.fn((_c: string, ids: string[]) => {
          call.inIds = ids;
          return builder;
        }),
        then: (resolve: (v: unknown) => void, reject?: (e: unknown) => void) => {
          const value = call.head
            ? { count: visibleIds.length, error: null }
            : opts.failIn
              ? { data: null, error: { message: 'boom' } }
              : { data: visibleIds.filter((id) => call.inIds?.includes(id)).map((id) => ({ id })), error: null };
          return Promise.resolve(value).then(resolve, reject);
        },
      };
      return builder;
    });
    return { supabase: { from }, calls };
  }
  const row = (id: string, created_at: string | null = '2026-11-01T00:00:00Z'): Cached => ({
    id,
    group_id: 'group-1',
    deleted: false,
    title: id,
    created_at,
  });

  it('drops a cached row the server no longer shows this person', async () => {
    const store$ = observable<GroupRecord<Cached>>({ a: row('a'), b: row('b') });
    const { supabase } = hiddenMock(['a']);
    await reconcileHiddenRows({ supabase } as never, 'household_tasks', 'group-1', store$);
    expect(Object.keys(store$.peek())).toEqual(['a']);
  });

  it('only counts when nothing is missing', async () => {
    const store$ = observable<GroupRecord<Cached>>({ a: row('a') });
    const { supabase, calls } = hiddenMock(['a', 'z']);
    await reconcileHiddenRows({ supabase } as never, 'household_tasks', 'group-1', store$);
    expect(calls).toHaveLength(1);
    expect(Object.keys(store$.peek())).toEqual(['a']);
  });

  it('keeps a row made on this device that has not reached the server yet', async () => {
    const store$ = observable<GroupRecord<Cached>>({ a: row('a'), b: row('b'), fresh: row('fresh', null) });
    const { supabase } = hiddenMock(['a']);
    await reconcileHiddenRows({ supabase } as never, 'household_tasks', 'group-1', store$);
    expect(Object.keys(store$.peek()).sort()).toEqual(['a', 'fresh']);
  });

  it('removes nothing when the id check fails', async () => {
    const store$ = observable<GroupRecord<Cached>>({ a: row('a'), b: row('b') });
    const { supabase } = hiddenMock(['a'], { failIn: true });
    await reconcileHiddenRows({ supabase } as never, 'household_tasks', 'group-1', store$);
    expect(Object.keys(store$.peek()).sort()).toEqual(['a', 'b']);
  });
});
