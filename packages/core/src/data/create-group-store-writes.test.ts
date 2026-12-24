// The writes of one row against a slow server.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { syncState, when } from '@legendapp/state';
import { configureStoreEnvironment } from './store-environment';
import { resetCachePersonForTests, setCachePerson } from './cache-person';
import { createGroupStore, isDerivedId } from './create-group-store';
import { WRITE_TIME_LIMIT_MS } from './row-writes';
import { writeFailures$ } from './write-failures';
import { writeRows } from './write-rows';
import { deterministicId } from '../modules/checklists/checklists';

interface Row {
  id: string;
  group_id: string;
  title: string;
  notes?: string;
  tags?: string[];
  deleted: boolean;
  created_at: string | null;
  updated_at: string | null;
}

let rows: Map<string, Row>;
let clock: number;
// As Postgres writes it, and never the same twice.
let ticks = 0;
const now = () => new Date(clock).toISOString().replace('Z', `${String(ticks++ % 1000).padStart(3, '0')}+00:00`);
/** The requests on their way: each lands when `land` runs, and its answer comes back when `answer` does. */
let requests: { row: Partial<Row>; land: () => void; answer: () => void; fail: (message?: string, status?: number, code?: string) => void; empty: () => void }[];

/** Rows a housemate made theirs alone. */
let hidden: Set<string>;
/** The answers of reads and pulls that are held back, while a test asks for that. Each says what the server had when it was asked. */
let held: (() => void)[] | null;
/** Brings a row by realtime. */
let hear: (row: Row) => void;

/** A change on the server, from here or from someone else. */
function save(input: Partial<Row> & { id: string }): Row {
  const old = rows.get(input.id);
  rows.set(input.id, { ...old, ...input, created_at: old?.created_at ?? now(), updated_at: now() } as Row);
  return { ...rows.get(input.id)! };
}

function from() {
  let since = '';
  let deleted: boolean | null = null;
  let id: unknown = null;
  const read = {
    select: () => read,
    eq: (c: string, v: unknown) => ((c === 'deleted' ? (deleted = v as boolean) : c === 'id' ? (id = v) : null), read),
    gt: (_c: string, v: string) => ((since = v), read),
    or: () => read,
    order: () => read,
    limit: () => read,
    then: (resolve: (v: unknown) => unknown) => {
      const data = [...rows.values()].filter((r) => !hidden.has(r.id) && (deleted === null || r.deleted === deleted) && (id === null || r.id === id) && (!since || r.updated_at! > since));
      const answer = { data: data.map((r) => ({ ...r })), error: null };
      return new Promise((r) => (held ? held.push(() => r(answer)) : r(answer))).then(resolve);
    },
  };
  const write = (row: Partial<Row>, apply: () => Row | null) =>
    new Promise((resolve) => {
      let answer: unknown;
      requests.push({
        row: { ...row },
        land: () => {
          const saved = apply();
          answer = { data: saved ? [saved] : [], error: null, status: 200 };
        },
        answer: () => resolve(answer),
        fail: (message = 'TypeError: Failed to fetch', status = 0, code) => resolve({ data: null, error: { message, code }, status }),
        empty: () => resolve({ data: [], error: null, status: 200 }),
      });
    });
  return {
    select: () => read,
    // A new row is only added.
    upsert: (row: Row, options: { ignoreDuplicates?: boolean }) => ({
      select: () => write(row, () => (options.ignoreDuplicates && rows.has(row.id) ? null : save(row))),
    }),
    update: (patch: Partial<Row>) => {
      const where: Partial<Row> = {};
      const query = {
        eq: (column: 'id' | 'updated_at', value: string) => ((where[column] = value), query),
        select: () => write(patch, () => (!hidden.has(where.id!) && rows.get(where.id!)?.updated_at === where.updated_at ? save({ ...patch, id: where.id! }) : null)),
      };
      return query;
    },
  };
}

const channel = () => {
  const c = { on: (_e: string, _f: unknown, tell: (payload: unknown) => void) => ((hear = (row) => tell({ eventType: 'UPDATE', new: row, old: {} })), c), subscribe: () => c, unsubscribe: () => {} };
  return c;
};
const pass = () => new Promise((r) => setTimeout(r, 5));

let signedIn = 'ann';
const auth = { getSession: async () => ({ data: { session: { user: { id: signedIn } } } }) };

async function openStore(groupId: string, persist: object = {}) {
  configureStoreEnvironment({
    supabase: { from, channel, auth } as never,
    getPersistConfig: () => persist as never,
    isOnline: () => true,
    isForeground: () => true,
    subscribeReconnect: () => () => {},
    subscribeForeground: () => () => {},
    keyValue: { getItem: () => null, setItem: () => {} },
    randomUUID: () => 'id',
  });
  const store$ = createGroupStore<Row>({ collection: 'household_tasks', storageName: 'household_tasks' })(groupId);
  store$.get();
  await when(() => syncState(store$).isLoaded.get());
  return store$ as unknown as Record<string, { set: (v: Row) => void; assign: (v: Partial<Row>) => void; peek: () => Row | undefined }> & { peek: () => object };
}

beforeEach(() => {
  clock = Date.parse('2026-12-23T09:00:00Z');
  rows = new Map([['bins', { id: 'bins', group_id: 'g', title: 'Bins', deleted: false, created_at: now(), updated_at: now() }]]);
  requests = [];
  hidden = new Set();
  held = null;
  clock += 60 * 60_000;
});

describe('the writes of one row', () => {
  it('Undo of a delete whose answer is still on its way brings the row back on the server too', async () => {
    const store$ = await openStore('undo');
    store$.bins.assign({ deleted: true });
    await vi.waitFor(() => expect(requests).toHaveLength(1));
    requests[0].land();
    expect(rows.get('bins')!.deleted).toBe(true);

    clock += 3000;
    store$.bins.assign({ deleted: false });
    await pass();
    requests[0].answer();
    await vi.waitFor(() => expect(requests).toHaveLength(2));
    requests[1].land();
    requests[1].answer();
    await pass();
    expect(rows.get('bins')!.deleted).toBe(false);
    expect(store$.bins.peek()).toMatchObject({ title: 'Bins', deleted: false });
  });

  it('go out one at a time, so an earlier edit never lands on top of a later one', async () => {
    const store$ = await openStore('order');
    store$.bins.assign({ title: 'Bins out' });
    await vi.waitFor(() => expect(requests).toHaveLength(1));
    store$.bins.assign({ title: 'Bins out tonight' });
    await pass();
    expect(requests).toHaveLength(1);
    requests[0].land();
    requests[0].answer();
    await vi.waitFor(() => expect(requests).toHaveLength(2));
    expect(requests[1].row.title).toBe('Bins out tonight');
  });

  it('an edit does not bring back a row that someone else deleted', async () => {
    const store$ = await openStore('theirs');
    save({ id: 'bins', deleted: true });
    clock += 3000;
    store$.bins.assign({ title: 'Bins out' });
    await vi.waitFor(() => expect(requests).toHaveLength(1));
    requests[0].land();
    requests[0].answer();
    // What was typed is kept with the deleted row.
    await vi.waitFor(() => expect(requests).toHaveLength(2));
    requests[1].land();
    requests[1].answer();
    await pass();
    expect(rows.get('bins')).toMatchObject({ title: 'Bins out', deleted: true });
    expect(store$.bins.peek()?.deleted ?? true).toBe(true);
    expect(requests).toHaveLength(2);
    expect(Object.keys(syncState(store$ as never).getPendingChanges() ?? {})).toEqual([]);
  });

  it('an edit made offline leaves what someone else changed meanwhile alone', async () => {
    const store$ = await openStore('fields');
    save({ id: 'bins', group_id: 'g2' });
    store$.bins.assign({ title: 'Bins out' });
    await vi.waitFor(() => expect(requests).toHaveLength(1));
    requests[0].land();
    requests[0].answer();
    await vi.waitFor(() => expect(requests).toHaveLength(2));
    requests[1].land();
    requests[1].answer();
    await pass();
    expect(rows.get('bins')).toMatchObject({ title: 'Bins out', group_id: 'g2' });
    expect(store$.bins.peek()).toMatchObject({ title: 'Bins out', group_id: 'g2' });
  });

  // "Syncing 1" stayed up until a reload: the pull with the delete renames the waiting
  // change from the field to the whole row, and the finished write cleared the old name.
  it('nothing is left waiting when a delete by someone else arrives while the edit is on its way', async () => {
    const store$ = await openStore('waiting');
    const state$ = syncState(store$ as never);
    store$.bins.assign({ title: 'Bins out' });
    await vi.waitFor(() => expect(requests).toHaveLength(1));
    save({ id: 'bins', deleted: true });
    void state$.sync();
    await pass();
    for (let n = 0; n < requests.length; n++) {
      requests[n].land();
      requests[n].answer();
      await pass();
    }
    expect(rows.get('bins')!.deleted).toBe(true);
    expect(Object.keys(state$.getPendingChanges() ?? {})).toEqual([]);
  });
});

/** The next request reaches the server and is answered. */
async function serve(n: number) {
  await vi.advanceTimersByTimeAsync(5);
  expect(requests.length).toBeGreaterThan(n);
  requests[n].land();
  requests[n].answer();
  await vi.advanceTimersByTimeAsync(5);
}
const later = (ms: number) => ((clock += ms), vi.advanceTimersByTimeAsync(ms));
const waiting = (store$: unknown) => Object.keys(syncState(store$ as never).getPendingChanges() ?? {});

describe('a write that failed and is sent again', () => {
  beforeEach(() => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
  afterEach(() => void vi.useRealTimers());

  /** Two changes at once: the first fails, the second is saved. */
  async function firstFails(group: string, first: Partial<Row>, second: Partial<Row>) {
    const store$ = await openStore(group);
    store$.bins.assign(first);
    await vi.advanceTimersByTimeAsync(5);
    store$.bins.assign(second);
    await vi.advanceTimersByTimeAsync(5);
    requests[0].fail();
    await serve(1);
    return store$;
  }

  it('never lands on top of a newer edit', async () => {
    const store$ = await firstFails('edit-edit', { title: 'Bins out' }, { title: 'Bins out tonight' });
    await later(60_000);
    for (let n = 2; n < requests.length; n++) await serve(n);
    expect(rows.get('bins')!.title).toBe('Bins out tonight');
    expect(waiting(store$)).toEqual([]);
  });

  it('does not bring back a row deleted since (edit fails, edit saved, delete saved)', async () => {
    const store$ = await firstFails('edit-edit-delete', { title: 'Bins out' }, { title: 'Bins out tonight' });
    store$.bins.assign({ deleted: true });
    await serve(2);
    await later(60_000);
    for (let n = 3; n < requests.length; n++) await serve(n);
    expect(rows.get('bins')!.deleted).toBe(true);
    expect(waiting(store$)).toEqual([]);
  });

  it('does not undo an Undo (edit fails, delete saved, Undo saved)', async () => {
    const store$ = await firstFails('edit-delete-undo', { title: 'Bins out' }, { deleted: true });
    store$.bins.assign({ deleted: false });
    await serve(2);
    await later(60_000);
    for (let n = 3; n < requests.length; n++) await serve(n);
    expect(rows.get('bins')).toMatchObject({ title: 'Bins out', deleted: false });
    expect(store$.bins.peek()).toMatchObject({ title: 'Bins out', deleted: false });
    expect(waiting(store$)).toEqual([]);
  });

  it('still brings the row back when it is the Undo itself', async () => {
    const store$ = await openStore('undo-retry');
    store$.bins.assign({ deleted: true });
    await vi.advanceTimersByTimeAsync(5);
    store$.bins.assign({ deleted: false });
    clock += 3000;
    await serve(0);
    await vi.advanceTimersByTimeAsync(5);
    requests[1].fail();
    await later(10_000);
    await serve(2);
    expect(rows.get('bins')!.deleted).toBe(false);
    expect(store$.bins.peek()).toMatchObject({ deleted: false });
  });

  it('an Undo sent again does not bring back a row someone else deleted meanwhile', async () => {
    const store$ = await openStore('undo-theirs');
    store$.bins.assign({ deleted: true });
    await vi.advanceTimersByTimeAsync(5);
    store$.bins.assign({ deleted: false });
    await serve(0);
    await vi.advanceTimersByTimeAsync(5);
    requests[1].fail();
    clock += 5000;
    save({ id: 'bins', deleted: true });
    await later(10_000);
    await serve(2);
    expect(rows.get('bins')!.deleted).toBe(true);
  });

  it('leaves nothing waiting when the next change is made before the retry', async () => {
    const store$ = await openStore('between');
    store$.bins.assign({ title: 'Bins out' });
    await vi.advanceTimersByTimeAsync(5);
    requests[0].fail();
    await later(500);
    store$.bins.assign({ group_id: 'g2' });
    await serve(1);
    await later(60_000);
    expect(requests).toHaveLength(2);
    expect(rows.get('bins')).toMatchObject({ title: 'Bins out', group_id: 'g2' });
    expect(waiting(store$)).toEqual([]);
  });

  it('is sent once when both changes failed, with the newest content', async () => {
    const store$ = await openStore('both');
    store$.bins.assign({ title: 'Bins out' });
    await vi.advanceTimersByTimeAsync(5);
    store$.bins.assign({ title: 'Bins out tonight' });
    await vi.advanceTimersByTimeAsync(5);
    requests[0].fail();
    await vi.advanceTimersByTimeAsync(5);
    requests[1].fail();
    await later(3_000);
    await serve(2);
    await later(60_000);
    expect(requests).toHaveLength(3);
    expect(rows.get('bins')!.title).toBe('Bins out tonight');
    expect(waiting(store$)).toEqual([]);
  });

  it('a refused newer change does not take the older one down with it', async () => {
    const store$ = await openStore('refused');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    store$.bins.assign({ title: 'Bins out' });
    await vi.advanceTimersByTimeAsync(5);
    store$.bins.assign({ deleted: true });
    await vi.advanceTimersByTimeAsync(5);
    requests[0].fail();
    await vi.advanceTimersByTimeAsync(5);
    requests[1].fail('new row violates row-level security policy', 403);
    // Each goes again on its own.
    await serve(2);
    expect(requests[3].row).toEqual({ deleted: true });
    requests[3].fail('new row violates row-level security policy', 403);
    await later(5_000);
    expect(requests).toHaveLength(4);
    expect(rows.get('bins')).toMatchObject({ title: 'Bins out', deleted: false });
    expect(writeFailures$.peek().map((f) => f.id)).toContain('bins');
    expect(waiting(store$)).toEqual([]);
    vi.restoreAllMocks();
  });
});

describe('a request that never answers', () => {
  beforeEach(() => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
  afterEach(() => void vi.useRealTimers());

  /** The first request hangs; the change after it goes out once the time limit is over, and is saved. */
  async function firstHangs(group: string, first: Partial<Row>, second: Partial<Row>) {
    const store$ = await openStore(group);
    store$.bins.assign(first);
    await vi.advanceTimersByTimeAsync(5);
    store$.bins.assign(second);
    await later(WRITE_TIME_LIMIT_MS - 100);
    expect(requests).toHaveLength(1);
    await later(200);
    await serve(1);
    return store$;
  }

  it('gives way to the next change of its row', async () => {
    const store$ = await firstHangs('hangs', { title: 'Bins out' }, { title: 'Bins out tonight' });
    expect(rows.get('bins')!.title).toBe('Bins out tonight');
    await later(5_000);
    expect(requests).toHaveLength(2);
    expect(waiting(store$)).toEqual([]);
  });

  it.each([
    ['an edit', { title: 'Bins out' }, { title: 'Bins out tonight' }],
    ['a delete', { deleted: true }, { deleted: false }],
  ])('%s that lands late changes nothing any more', async (what, first, second) => {
    const store$ = await firstHangs(`late ${what}`, first, second);
    clock += 1000;
    requests[0].land();
    expect(rows.get('bins')).toMatchObject(second);
    await later(60_000);
    expect(store$.bins.peek()).toMatchObject(second);
    expect(requests).toHaveLength(2);
    expect(waiting(store$)).toEqual([]);
  });

  it('and lands before its retry is not sent twice, and does not hide what someone else changed after it', async () => {
    const store$ = await openStore('landed');
    store$.bins.assign({ title: 'Bins out' });
    await vi.advanceTimersByTimeAsync(5);
    requests[0].land();
    save({ id: 'bins', group_id: 'g2' });
    await later(WRITE_TIME_LIMIT_MS + 2_000);
    await serve(1);
    await later(60_000);
    expect(requests).toHaveLength(2);
    expect(store$.bins.peek()).toMatchObject({ title: 'Bins out', group_id: 'g2' });
    expect(waiting(store$)).toEqual([]);
  });

  it('does not count as a refusal, however often it happens', async () => {
    const store$ = await openStore('patient');
    store$.bins.assign({ title: 'Bins out' });
    for (let n = 0; n < 12; n++) await later(WRITE_TIME_LIMIT_MS + 30_000);
    await serve(requests.length - 1);
    expect(rows.get('bins')!.title).toBe('Bins out');
  });
});

describe('a new row whose answer never came', () => {
  beforeEach(() => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
  afterEach(() => void vi.useRealTimers());

  const milk = (): Row => ({ id: 'milk', group_id: 'g', title: 'Milk', deleted: false, created_at: null, updated_at: null });
  /** The row is made, and changed while its request is on its way; that request reached the server or not. */
  async function madeThen(group: string, change: Partial<Row>, landed: boolean) {
    const store$ = await openStore(group);
    store$.milk.set(milk());
    await vi.advanceTimersByTimeAsync(5);
    if (landed) requests[0].land();
    store$.milk.assign(change);
    await vi.advanceTimersByTimeAsync(5);
    requests[0].fail();
    await vi.advanceTimersByTimeAsync(5);
    for (let n = 1; n < requests.length; n++) await serve(n);
    await later(60_000);
    return store$;
  }

  it.each([
    ['had landed', true],
    ['was lost', false],
  ])('keeps the edit made since, when the first request %s', async (what, landed) => {
    const store$ = await madeThen(`new ${what}`, { title: 'Oat milk' }, landed);
    expect(rows.get('milk')).toMatchObject({ title: 'Oat milk', deleted: false });
    expect(store$.milk.peek()).toMatchObject({ title: 'Oat milk' });
    // The first request once more, late.
    requests[0].land();
    expect(rows.get('milk')!.title).toBe('Oat milk');
    expect(waiting(store$)).toEqual([]);
  });

  it.each([
    ['had landed', true],
    ['was lost', false],
  ])('stays deleted when it was deleted since, when the first request %s', async (what, landed) => {
    const store$ = await madeThen(`new deleted ${what}`, { deleted: true }, landed);
    expect(rows.get('milk')!.deleted).toBe(true);
    void syncState(store$ as never).sync();
    await vi.advanceTimersByTimeAsync(5);
    expect(store$.milk.peek()?.deleted ?? true).toBe(true);
    expect(waiting(store$)).toEqual([]);
  });

  it('keeps what someone else changed in it since', async () => {
    const store$ = await openStore('new theirs');
    store$.milk.set(milk());
    await vi.advanceTimersByTimeAsync(5);
    requests[0].land();
    save({ id: 'milk', title: 'Oat milk' });
    requests[0].fail();
    await later(2_000);
    await serve(1);
    expect(rows.get('milk')!.title).toBe('Oat milk');
    expect(store$.milk.peek()!.title).toBe('Oat milk');
    expect(waiting(store$)).toEqual([]);
  });
});

describe('a change the server does not take', () => {
  beforeEach(() => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
  afterEach(() => void (vi.useRealTimers(), vi.restoreAllMocks()));

  it.each([
    ['the sign-in ran out', 401, 'PGRST301'],
    ['too many requests', 429, undefined],
    ['the server is down', 503, undefined],
  ])('waits as long as it takes: %s', async (what, status, code) => {
    const store$ = await openStore(`wait ${what}`);
    store$.bins.assign({ title: 'Bins out' });
    await vi.advanceTimersByTimeAsync(5);
    for (let n = 0; n < 15; n++) {
      requests[n].fail(what, status, code);
      await later(31_000);
    }
    await serve(15);
    expect(rows.get('bins')!.title).toBe('Bins out');
    expect(waiting(store$)).toEqual([]);
  });

  it('is reported when the row may be read but not changed', async () => {
    const store$ = await openStore('read-only');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    store$.bins.assign({ title: 'Bins out' });
    await vi.advanceTimersByTimeAsync(5);
    // Row-level security answers an update of such a row with no rows and no error.
    requests[0].empty();
    await later(60_000);
    expect(requests).toHaveLength(1);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(waiting(store$)).toEqual([]);
  });
});

describe('a row deleted here', () => {
  it('stays deleted when someone else brought it back and deleted it again, whatever is typed in it here', async () => {
    const store$ = await openStore('revived');
    store$.bins.assign({ deleted: true });
    await vi.waitFor(() => expect(requests).toHaveLength(1));
    requests[0].land();
    requests[0].answer();
    await pass();
    clock += 2000;
    save({ id: 'bins', deleted: false });
    void syncState(store$ as never).sync();
    await vi.waitFor(() => expect(store$.bins.peek()?.deleted).toBe(false));
    clock += 60_000;
    save({ id: 'bins', deleted: true });
    store$.bins.assign({ title: 'Bins out' });
    await vi.waitFor(() => expect(requests).toHaveLength(2));
    requests[1].land();
    requests[1].answer();
    await pass();
    expect(rows.get('bins')!.deleted).toBe(true);
  });

  it('is back on both sides after an Undo when the server had refused the delete', async () => {
    const store$ = await openStore('refused-delete');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    store$.bins.assign({ deleted: true });
    await vi.waitFor(() => expect(requests).toHaveLength(1));
    requests[0].fail('new row violates row-level security policy', 403);
    await pass();
    store$.bins.assign({ deleted: false });
    await vi.waitFor(() => expect(requests).toHaveLength(2));
    requests[1].land();
    requests[1].answer();
    await pass();
    expect(rows.get('bins')!.deleted).toBe(false);
    expect(store$.bins.peek()!.deleted).toBe(false);
    expect(waiting(store$)).toEqual([]);
    vi.restoreAllMocks();
  });
});

it('a write that ends after someone else signed in leaves their copy alone', async () => {
  const noise = vi.fn();
  process.on('unhandledRejection', noise);
  setCachePerson('ann');
  const store$ = await openStore('shared-device');
  store$.bins.assign({ title: 'Bins out' });
  await vi.waitFor(() => expect(requests).toHaveLength(1));
  setCachePerson('ben');
  signedIn = 'ben';
  requests[0].land();
  requests[0].answer();
  await pass();
  await pass();
  process.off('unhandledRejection', noise);
  resetCachePersonForTests();
  expect(noise).not.toHaveBeenCalled();
});

/** Answers every request that is out, and those that follow, until it is quiet. */
async function serveAll(from = 0, most = 6) {
  await pass();
  for (let n = from; n < requests.length && n < most; n++) {
    requests[n].land();
    requests[n].answer();
    await pass();
  }
}
/** An app start on a saved copy: `about` is Legend's record of what waits. */
const savedCopy = (table: Record<string, Row>, about: object) =>
  ({
    name: 'household_tasks',
    retrySync: true,
    plugin: {
      getTable: () => table,
      getMetadata: () => about,
      set: () => {},
      setMetadata: (_table: string, now: object) => Object.assign(about, JSON.parse(JSON.stringify(now))),
      deleteTable: () => {},
      deleteMetadata: () => {},
    },
  });
const milk = (): Row => ({ id: 'milk', group_id: 'g', title: 'Milk', deleted: false, created_at: null, updated_at: null });

describe('a row this person can no longer read', () => {
  beforeEach(() => void vi.spyOn(console, 'warn').mockImplementation(() => {}));
  afterEach(() => void vi.restoreAllMocks());
  const isReported = (id: string) => writeFailures$.peek().some((f) => f.id === id);

  // The old copy went back to the server as a new row, and a trigger there copied its name and price for all to see.
  it('goes from this device with the change made in it, and is never added again', async () => {
    const store$ = await openStore('hidden');
    save({ id: 'bins' });
    hidden.add('bins');
    store$.bins.assign({ title: 'Bins out' });
    await serveAll();
    expect(requests.map((r) => r.row)).toEqual([{ title: 'Bins out' }]);
    expect(store$.bins.peek()).toBeUndefined();
    expect(isReported('bins')).toBe(true);
    expect(waiting(store$)).toEqual([]);
  });

  it('goes too when it was made here and the answer to that was lost', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const opened = openStore('hidden-new');
    await vi.advanceTimersByTimeAsync(5);
    const store$ = await opened;
    store$.milk.set(milk());
    await vi.advanceTimersByTimeAsync(5);
    requests[0].land();
    hear(rows.get('milk')!);
    hidden.add('milk');
    requests[0].fail();
    await later(60_000);
    vi.useRealTimers();
    // The row had been seen on the server: it is read, not added a second time.
    expect(requests).toHaveLength(1);
    expect(store$.milk.peek()).toBeUndefined();
  });
});

describe('an answer that is older than what this device knows', () => {
  afterEach(() => void vi.useRealTimers());

  it('to the read after a delete does not take the Undo made meanwhile with it', async () => {
    const store$ = await openStore('late-read');
    store$.bins.assign({ deleted: true });
    await vi.waitFor(() => expect(requests).toHaveLength(1));
    requests[0].land();
    // Realtime tells of a later save of the same row first, so the row is read again.
    save({ id: 'bins' });
    hear(rows.get('bins')!);
    held = [];
    requests[0].answer();
    await vi.waitFor(() => expect(held).toHaveLength(1));
    store$.bins.assign({ deleted: false });
    await pass();
    held.splice(0).forEach((answer) => answer());
    held = null;
    await serveAll(1);
    expect(rows.get('bins')!.deleted).toBe(false);
    expect(store$.bins.peek()?.deleted).toBe(false);
    expect(waiting(store$)).toEqual([]);
  });

  it('to a pull does not end the wait of a change back to what the row said before', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const opened = openStore('late-pull');
    await vi.advanceTimersByTimeAsync(5);
    const store$ = await opened;
    // The pull asks while the row still says "Bins", and is slow.
    held = [];
    void syncState(store$ as never).sync({ resetLastSync: true });
    await vi.advanceTimersByTimeAsync(5);
    store$.bins.assign({ title: 'Bins out' });
    await serve(0);
    store$.bins.assign({ title: 'Bins' });
    await vi.advanceTimersByTimeAsync(5);
    held.splice(0).forEach((answer) => answer());
    held = null;
    await vi.advanceTimersByTimeAsync(5);
    requests[1].fail();
    await vi.advanceTimersByTimeAsync(5);
    expect(waiting(store$)).toEqual(['bins/title']);
    await later(2000);
    await serve(2);
    vi.useRealTimers();
    expect(rows.get('bins')!.title).toBe('Bins');
    expect(store$.bins.peek()).toEqual(rows.get('bins'));
    expect(waiting(store$)).toEqual([]);
  });

  it('to a pull does not remove a row whose Undo was saved since', async () => {
    const store$ = await openStore('late-tombstone');
    clock += 1000;
    store$.bins.assign({ deleted: true });
    await serveAll();
    held = [];
    void syncState(store$ as never).sync();
    await vi.waitFor(() => expect(held).toHaveLength(1));
    clock += 1000;
    store$.bins.assign({ deleted: false });
    await serveAll(1);
    expect(rows.get('bins')!.deleted).toBe(false);
    held.splice(0).forEach((answer) => answer());
    held = null;
    await pass();
    expect(store$.bins.peek()).toEqual(rows.get('bins'));
  });
});

it('a server whose clock is behind gets a change twice at most', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const opened = openStore('clock');
  await vi.advanceTimersByTimeAsync(5);
  const store$ = await opened;
  clock -= 2 * 60 * 60_000;
  save({ id: 'bins', group_id: 'g2' });
  store$.bins.assign({ title: 'Bins out' });
  await vi.advanceTimersByTimeAsync(5);
  for (let n = 0; n < requests.length && n < 6; n++) {
    requests[n].land();
    requests[n].answer();
    await later(3000);
  }
  vi.useRealTimers();
  expect(requests.map((r) => r.row)).toEqual([{ title: 'Bins out' }, { title: 'Bins out' }]);
  expect(rows.get('bins')).toMatchObject({ title: 'Bins out', group_id: 'g2' });
  expect(store$.bins.peek()).toEqual(rows.get('bins'));
});

describe('a new row whose answer was lost, after an app restart', () => {
  /** The first run of the app: the row reaches the server, its answer does not reach the app. */
  async function lostCreate(group: string) {
    const about = {};
    const store$ = await openStore(group, savedCopy({}, about));
    store$.milk.set(milk());
    await vi.waitFor(() => expect(requests).toHaveLength(1));
    requests[0].land();
    await pass();
    requests = [];
    return JSON.parse(JSON.stringify(about)) as { pending: Record<string, { v: Row }> };
  }

  it('leaves what a housemate changed in it since', async () => {
    const about = await lostCreate('lost-create');
    save({ id: 'milk', title: 'Oat milk' });
    const store$ = await openStore('lost-create-2', savedCopy({ milk: milk() }, about));
    await serveAll();
    expect(rows.get('milk')!.title).toBe('Oat milk');
    expect(store$.milk.peek()).toEqual(rows.get('milk'));
    expect(waiting(store$)).toEqual([]);
  });

  it('still sends what was changed here after it was sent', async () => {
    const about = await lostCreate('edited-create');
    const edited = { ...milk(), title: 'Milk, 2 l' };
    about.pending.milk.v = edited;
    save({ id: 'milk', group_id: 'g2' });
    const store$ = await openStore('edited-create-2', savedCopy({ milk: edited }, about));
    await serveAll();
    expect(rows.get('milk')).toMatchObject({ title: 'Milk, 2 l', group_id: 'g2' });
    expect(store$.milk.peek()).toEqual(rows.get('milk'));
    expect(waiting(store$)).toEqual([]);
  });
});

describe('a saved change that someone changed before its answer came, after an app restart', () => {
  it.each([['an edit', 'bins'], ['a new row', 'milk']])('shows what they wrote, not %s from here', async (_what, id) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const about = {};
    const store$ = await openStore(`read-cut-${id}`, savedCopy({}, about));
    if (id === 'milk') store$.milk.set(milk());
    else store$.bins.assign({ title: 'Bins out' });
    await vi.waitFor(() => expect(requests).toHaveLength(1));
    requests[0].land();
    clock += 1000;
    save({ id, title: 'Theirs' });
    hear(rows.get(id)!);
    await pass();
    held = [];
    requests[0].answer();
    // The app ends while it reads which of the two won.
    await vi.waitFor(() => expect(held).toHaveLength(1));
    await pass();
    const table = JSON.parse(JSON.stringify(store$.peek())) as Record<string, Row>;
    const kept = JSON.parse(JSON.stringify(about)) as object;
    held = null;
    requests = [];
    const again$ = await openStore(`read-cut-${id}-2`, savedCopy(table, kept));
    await serveAll();
    expect(rows.get(id)!.title).toBe('Theirs');
    expect(again$[id].peek()).toEqual(rows.get(id));
    expect(waiting(again$)).toEqual([]);
    vi.restoreAllMocks();
  });
});

it('a change back to what a row said before a housemate changed it is saved, also while another change waits', async () => {
  const store$ = await openStore('back-again');
  store$.bins.assign({ deleted: true });
  await vi.waitFor(() => expect(requests).toHaveLength(1));
  save({ id: 'bins', title: 'Theirs' });
  hear(rows.get('bins')!);
  await pass();
  store$.bins.assign({ deleted: false, title: 'Bins' });
  await serveAll();
  expect(rows.get('bins')).toMatchObject({ title: 'Bins', deleted: false });
  expect(store$.bins.peek()).toEqual(rows.get('bins'));
  expect(waiting(store$)).toEqual([]);
});

// The next copy of a repeating to-do has an id worked out from the old one, so
// two people who finish it make the same row. One of them may have been offline.
describe('a row whose id another device can make too', () => {
  const id = deterministicId('next-task:bins');
  const copy: Row = { id, group_id: 'g', title: 'Bins', notes: '', deleted: false, created_at: null, updated_at: null };
  type Rows = Record<string, { assign: (v: Partial<Row>) => void; peek: () => Row | undefined }>;
  const add = (store$: Rows, from?: string) => writeRows(store$ as never, { save: [copy], patch: [], from });
  /** Answers every request until none is left. */
  const serveAll = async () => {
    for (let n = 0, quiet = 0; quiet < 4; quiet++) {
      await pass();
      for (; n < requests.length; n++, quiet = 0) {
        requests[n].land();
        requests[n].answer();
      }
    }
  };
  const theirs = (over: Partial<Row>) => {
    save({ ...copy, ...over });
    clock += 60 * 60_000;
  };

  it('tells such an id from a random one', () => {
    expect(isDerivedId(id)).toBe(true);
    expect(isDerivedId('0e4a4c6e-5b1f-4c57-9d2e-0b8a3f1f2a55')).toBe(false);
  });

  it('never lands over the one that is there, and shows that one', async () => {
    const store$ = await openStore('copy-live');
    theirs({ title: 'Bins and the glass' });
    add(store$);
    await serveAll();
    expect(rows.get(id)).toMatchObject({ title: 'Bins and the glass', deleted: false });
    expect(store$[id].peek()).toMatchObject({ title: 'Bins and the glass' });
    expect(waiting(store$)).toEqual([]);
  });

  it('does not bring back a copy someone deleted', async () => {
    const store$ = await openStore('copy-deleted');
    const readAt = rows.get('bins')!.updated_at!;
    theirs({});
    theirs({ deleted: true });
    add(store$, readAt);
    await serveAll();
    expect(rows.get(id)!.deleted).toBe(true);
    expect(store$[id].peek()).toBeUndefined();
    expect(waiting(store$)).toEqual([]);
  });

  it('comes back when it was made from a row read after the delete', async () => {
    const store$ = await openStore('copy-reopened');
    theirs({ deleted: true });
    add(store$, now());
    await serveAll();
    expect(rows.get(id)!.deleted).toBe(false);
  });

  it.each([['before', true], ['after', false]])('finish, undo, finish on one device leaves it there (%s the server answers)', async (when, atOnce) => {
    const store$ = await openStore(`copy-undo-${when}`);
    add(store$);
    if (!atOnce) await serveAll();
    store$[id].assign({ deleted: true });
    if (!atOnce) {
      requests = [];
      await serveAll();
      expect(rows.get(id)!.deleted).toBe(true);
      void syncState(store$ as never).sync();
      await pass();
    }
    requests = atOnce ? requests : [];
    add(store$);
    await serveAll();
    expect(rows.get(id)!.deleted).toBe(false);
    expect(store$[id].peek()).toMatchObject({ title: 'Bins', deleted: false });
  });

  it('an edit made here before the server answered goes over theirs, and nothing else does', async () => {
    const store$ = await openStore('copy-edited');
    theirs({ notes: 'Glass too' });
    add(store$);
    await vi.waitFor(() => expect(requests).toHaveLength(1));
    store$[id].assign({ title: 'Bins, both of them' });
    await serveAll();
    expect(rows.get(id)).toMatchObject({ title: 'Bins, both of them', notes: 'Glass too' });
    expect(store$[id].peek()).toMatchObject({ title: 'Bins, both of them', notes: 'Glass too' });
    expect(waiting(store$)).toEqual([]);
  });

  it('made again after a delete it is the new copy, not the old one with its changes', async () => {
    const store$ = await openStore('copy-fresh');
    theirs({ title: 'Bins and the glass', deleted: true });
    add(store$, now());
    await serveAll();
    expect(rows.get(id)).toMatchObject({ title: 'Bins', deleted: false });
    expect(store$[id].peek()).toEqual(rows.get(id));
  });

  it('stays deleted when it was made and deleted right after the row was read', async () => {
    const store$ = await openStore('copy-same-minute');
    const readAt = now();
    clock += 1000;
    save(copy);
    clock += 1000;
    save({ id, deleted: true });
    add(store$, readAt);
    await serveAll();
    expect(rows.get(id)!.deleted).toBe(true);
    expect(store$[id].peek()).toBeUndefined();
  });

  it('gives way after an app restart too, but for what was changed here', async () => {
    const about = {};
    const store$ = await openStore('copy-restart', savedCopy({}, about));
    add(store$);
    await vi.waitFor(() => expect(requests).toHaveLength(1));
    store$[id].assign({ notes: 'Before eight' });
    await pass();
    const table = JSON.parse(JSON.stringify(store$.peek())) as Record<string, Row>;
    const kept = JSON.parse(JSON.stringify(about)) as object;
    requests = [];
    theirs({ title: 'Bins and the glass' });
    const again$ = await openStore('copy-restart-2', savedCopy(table, kept));
    await serveAll();
    expect(rows.get(id)).toMatchObject({ title: 'Bins and the glass', notes: 'Before eight', deleted: false });
    expect(again$[id].peek()).toEqual(rows.get(id));
    expect(waiting(again$)).toEqual([]);
  });

  it('an Undo made before the server answered leaves a copy someone else changed, and takes back an unchanged one', async () => {
    for (const [group, title, gone] of [['undo-theirs', 'Bins and the glass', false], ['undo-same', 'Bins', true]] as const) {
      requests = [];
      const store$ = await openStore(group);
      rows.delete(id);
      theirs({ title });
      add(store$);
      await vi.waitFor(() => expect(requests).toHaveLength(1));
      store$[id].assign({ deleted: true });
      await serveAll();
      expect(rows.get(id)).toMatchObject({ title, deleted: gone });
      expect(waiting(store$)).toEqual([]);
    }
  });
});

// Documents crashed on the Undo of a tidied file: its emptied tag list became {}.
describe('a list that waits when a server row comes in', () => {
  for (const [name, had, wrote] of [
    ['emptied', ['car'], []],
    ['filled', [], ['car']],
    ['made shorter', ['car', 'rego'], ['rego']],
  ] as const) {
    it(`stays the list it is: ${name}, and heard of before the answer`, async () => {
      save({ id: 'bins', tags: [...had] });
      const store$ = await openStore(`list-${name}`);
      store$.bins.assign({ tags: [...wrote] });
      await vi.waitFor(() => expect(requests).toHaveLength(1));
      clock += 1000;
      requests[0].land();
      hear(rows.get('bins')!);
      await pass();
      expect(store$.bins.peek()?.tags).toEqual(wrote);
      requests[0].answer();
      await pass();
      expect(store$.bins.peek()).toEqual(rows.get('bins'));
      expect(waiting(store$)).toEqual([]);
    });

    it(`stays the list it is: ${name}, when a full pull comes in before the answer`, async () => {
      save({ id: 'bins', tags: [...had] });
      const store$ = await openStore(`list-pull-${name}`);
      store$.bins.assign({ tags: [...wrote] });
      await vi.waitFor(() => expect(requests).toHaveLength(1));
      clock += 1000;
      requests[0].land();
      await syncState(store$ as never).sync({ resetLastSync: true });
      await pass();
      expect(store$.bins.peek()?.tags).toEqual(wrote);
    });

    it(`stays the list it is: ${name}, over a change someone else made to it`, async () => {
      save({ id: 'bins', tags: [...had] });
      const store$ = await openStore(`list-theirs-${name}`);
      store$.bins.assign({ tags: [...wrote] });
      await vi.waitFor(() => expect(requests).toHaveLength(1));
      clock += 1000;
      hear(save({ id: 'bins', tags: ['theirs', 'too', 'many'] }));
      await pass();
      expect(store$.bins.peek()?.tags).toEqual(wrote);
    });
  }

  it('comes back as a list from a copy that was saved with it as {}', async () => {
    const saved = { bins: { ...rows.get('bins')!, tags: {} }, milk: { ...rows.get('bins')!, id: 'milk', tags: { 0: 'food' } } };
    held = [];
    class Saved {
      getTable = () => saved;
      getMetadata = () => ({});
      set = async () => {};
      setMetadata = async () => {};
      deleteTable = async () => {};
      deleteMetadata = async () => {};
    }
    configureStoreEnvironment({
      supabase: { from, channel, auth } as never,
      getPersistConfig: () => ({ name: 'saved-lists', plugin: Saved }) as never,
      isOnline: () => true,
      isForeground: () => true,
      subscribeReconnect: () => () => {},
      subscribeForeground: () => () => {},
      keyValue: { getItem: () => null, setItem: () => {} },
      randomUUID: () => 'id',
    });
    const store$ = createGroupStore<Row>({ collection: 'household_tasks', storageName: 'household_tasks' })('saved-lists');
    store$.get();
    expect(store$.peek().bins).toMatchObject({ title: 'Bins', tags: [] });
    expect(store$.peek().milk?.tags).toEqual(['food']);
  });
});
