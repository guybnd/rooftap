import { afterEach, describe, expect, it, vi } from 'vitest';
import { observable } from '@legendapp/state';
import {
  createFallbackScheduler,
  createCatchUp,
  MAX_SERVER_ERROR_ATTEMPTS,
  reconcileDeletedRows,
  reconcileHiddenRows,
  RECONCILE_ID_BATCH,
  watchdogBinding,
  WATCHDOG_GROUP_ID,
  whenPullsSettled,
  writeErrorAction,
  type GroupRecord,
  type SyncedRow,
} from './create-group-store';

interface Row extends SyncedRow {
  title: string;
}

// Answers like the server would: of the ids a request names in `.in('id', ...)`,
// the ones that are tombstoned. Records every request so a test can check what
// was asked.
function makeSupabaseMock(deletedIds: string[], opts: { failBatch?: number } = {}) {
  const requests: { eqs: [string, unknown][]; inIds?: string[] }[] = [];
  const from = vi.fn(() => {
    const req: { eqs: [string, unknown][]; inIds?: string[] } = { eqs: [] };
    const index = requests.length;
    requests.push(req);
    const builder: Record<string, unknown> = {
      select: vi.fn(() => builder),
      eq: vi.fn((col: string, val: unknown) => {
        req.eqs.push([col, val]);
        return builder;
      }),
      in: vi.fn((_col: string, ids: string[]) => {
        req.inIds = ids;
        return builder;
      }),
      then: (resolve: (v: unknown) => void, reject?: (e: unknown) => void) => {
        if (opts.failBatch === index) {
          return Promise.resolve({ data: null, error: { message: 'boom' } }).then(resolve, reject);
        }
        const asked = req.inIds ?? deletedIds;
        const data = deletedIds.filter((id) => asked.includes(id)).map((id) => ({ id }));
        return Promise.resolve({ data, error: null }).then(resolve, reject);
      },
    };
    return builder;
  });
  return { supabase: { from }, requests };
}

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const A = uid(1);
const B = uid(2);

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
      [A]: { id: A, group_id: 'group-1', deleted: false, title: 'Buy milk' },
      [B]: { id: B, group_id: 'group-1', deleted: false, title: 'Take out trash' },
    });
    const { supabase } = makeSupabaseMock([A]);

    await reconcileDeletedRows({ supabase } as never, 'household_tasks', 'group-1', store$);

    expect(store$.peek()).toEqual({
      [B]: { id: B, group_id: 'group-1', deleted: false, title: 'Take out trash' },
    });
  });

  it('is a no-op when the server reports no deleted rows for the group', async () => {
    const store$ = observable<GroupRecord<Row>>({
      [A]: { id: A, group_id: 'group-1', deleted: false, title: 'Buy milk' },
    });
    const { supabase } = makeSupabaseMock([]);

    await reconcileDeletedRows({ supabase } as never, 'household_tasks', 'group-1', store$);

    expect(store$.peek()).toEqual({
      [A]: { id: A, group_id: 'group-1', deleted: false, title: 'Buy milk' },
    });
  });

  it('ignores a deleted id the group has no local copy of', async () => {
    const store$ = observable<GroupRecord<Row>>({
      [A]: { id: A, group_id: 'group-1', deleted: false, title: 'Buy milk' },
    });
    const { supabase } = makeSupabaseMock([uid(99)]);

    await reconcileDeletedRows({ supabase } as never, 'household_tasks', 'group-1', store$);

    expect(store$.peek()).toEqual({
      [A]: { id: A, group_id: 'group-1', deleted: false, title: 'Buy milk' },
    });
  });

  it('swallows query failures so a transient error never throws — the 24h reset pull remains the backstop', async () => {
    const store$ = observable<GroupRecord<Row>>({
      [A]: { id: A, group_id: 'group-1', deleted: false, title: 'Buy milk' },
    });
    const supabase = { from: vi.fn(() => { throw new Error('network down'); }) };

    await expect(
      reconcileDeletedRows({ supabase } as never, 'household_tasks', 'group-1', store$),
    ).resolves.toBeUndefined();
    expect(store$.peek()).toEqual({
      [A]: { id: A, group_id: 'group-1', deleted: false, title: 'Buy milk' },
    });
  });

  // Deletes are soft, so a group's tombstones only pile up. Each catch-up
  // used to download every one of them for every store.
  it('asks only about the ids it holds, never for every tombstone in the group', async () => {
    const store$ = observable<GroupRecord<Row>>({
      [A]: { id: A, group_id: 'group-1', deleted: false, title: 'Buy milk' },
      [B]: { id: B, group_id: 'group-1', deleted: false, title: 'Take out trash' },
    });
    const graveyard = Array.from({ length: 500 }, (_, i) => uid(1000 + i));
    const { supabase, requests } = makeSupabaseMock([...graveyard, B]);

    await reconcileDeletedRows({ supabase } as never, 'household_tasks', 'group-1', store$);
    await reconcileDeletedRows({ supabase } as never, 'household_tasks', 'group-1', store$);

    expect(requests).toHaveLength(2);
    expect(requests[0]).toEqual({ eqs: [['group_id', 'group-1'], ['deleted', true]], inIds: [A, B] });
    // The second pass only names the row still held.
    expect(requests[1].inIds).toEqual([A]);
    expect(Object.keys(store$.peek())).toEqual([A]);
  });

  it('sends nothing for a store that holds no rows', async () => {
    const { supabase, requests } = makeSupabaseMock([A]);
    await reconcileDeletedRows({ supabase } as never, 'household_tasks', 'group-1', observable<GroupRecord<Row>>({}));
    expect(requests).toHaveLength(0);
  });

  it('splits a large store into batches and still removes rows a failed batch did not cover', async () => {
    const rows: GroupRecord<Row> = {};
    for (let i = 0; i < RECONCILE_ID_BATCH * 2 + 5; i++) {
      rows[uid(i)] = { id: uid(i), group_id: 'group-1', deleted: false, title: `Row ${i}` };
    }
    const store$ = observable<GroupRecord<Row>>(rows);
    const inFirst = uid(3);
    const inSecond = uid(RECONCILE_ID_BATCH + 3);
    const inThird = uid(RECONCILE_ID_BATCH * 2 + 1);
    const { supabase, requests } = makeSupabaseMock([inFirst, inSecond, inThird], { failBatch: 1 });

    await reconcileDeletedRows({ supabase } as never, 'household_tasks', 'group-1', store$);

    expect(requests.map((r) => r.inIds?.length)).toEqual([RECONCILE_ID_BATCH, RECONCILE_ID_BATCH, 5]);
    const left = store$.peek();
    expect(inFirst in left).toBe(false);
    expect(inThird in left).toBe(false);
    // Its batch failed, so nothing proves it deleted yet: it stays for the next pass.
    expect(inSecond in left).toBe(true);
    expect(Object.keys(left)).toHaveLength(RECONCILE_ID_BATCH * 2 + 3);
  });

  it('sends the batches one after another, never more than one request at a time', async () => {
    const rows: GroupRecord<Row> = {};
    for (let i = 0; i < RECONCILE_ID_BATCH * 3; i++) {
      rows[uid(i)] = { id: uid(i), group_id: 'group-1', deleted: false, title: `Row ${i}` };
    }
    const store$ = observable<GroupRecord<Row>>(rows);
    let open = 0;
    let most = 0;
    const builder = (): Record<string, unknown> => {
      const b: Record<string, unknown> = {
        select: () => b,
        eq: () => b,
        in: () => b,
        then: (resolve: (v: unknown) => void) => {
          open++;
          most = Math.max(most, open);
          return new Promise((r) => setTimeout(r, 5)).then(() => {
            open--;
            return resolve({ data: [], error: null });
          });
        },
      };
      return b;
    };
    const from = vi.fn(builder);

    await reconcileDeletedRows({ supabase: { from } } as never, 'household_tasks', 'group-1', store$);

    expect(from).toHaveBeenCalledTimes(3);
    expect(most).toBe(1);
  });

  it('never names a key that is not a uuid, which would make the server refuse the batch', async () => {
    const store$ = observable<GroupRecord<Row>>({
      [A]: { id: A, group_id: 'group-1', deleted: false, title: 'Buy milk' },
      'not-a-uuid': { id: 'not-a-uuid', group_id: 'group-1', deleted: false, title: 'Odd' },
    });
    const { supabase, requests } = makeSupabaseMock([A]);

    await reconcileDeletedRows({ supabase } as never, 'household_tasks', 'group-1', store$);

    expect(requests[0].inIds).toEqual([A]);
    expect(Object.keys(store$.peek())).toEqual(['not-a-uuid']);
  });
});

// The watchdog only watches channel health. Filtering on the real group made
// every row change arrive twice, once here and once on Legend's channel.
describe('watchdogBinding', () => {
  it('joins the same table and column as Legend but on a group no row has', () => {
    expect(watchdogBinding('grocery_items')).toEqual({
      event: '*',
      schema: 'public',
      table: 'grocery_items',
      filter: 'group_id=eq.00000000-0000-0000-0000-000000000000',
    });
    expect(WATCHDOG_GROUP_ID).toMatch(/^0{8}-0{4}-0{4}-0{4}-0{12}$/);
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

  it('waits as long as it takes for a server that is down or busy, or a new sign-in', () => {
    const late = { online: true, attempts: 500 };
    expect(writeErrorAction({ message: 'JWT expired', code: 'PGRST301' }, 401, late)).toBe('retry');
    expect(writeErrorAction({ message: 'Too many requests' }, 429, late)).toBe('retry');
    expect(writeErrorAction({ message: 'Bad gateway' }, 502, late)).toBe('retry');
    expect(writeErrorAction({ message: 'too many connections', code: '53300' }, 503, late)).toBe('retry');
  });

  it('retries a row the database itself fails on a few times, then drops it', () => {
    const error = { message: 'canceling statement due to statement timeout', code: '57014' };
    expect(writeErrorAction(error, 500, { online: true, attempts: MAX_SERVER_ERROR_ATTEMPTS - 1 })).toBe('retry');
    expect(writeErrorAction(error, 500, { online: true, attempts: MAX_SERVER_ERROR_ATTEMPTS })).toBe('drop');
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
