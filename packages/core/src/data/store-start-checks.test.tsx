// @vitest-environment jsdom
// A store's start-up checks (the delete check, the private-rows check and the
// daily full re-pull) go through the app's one catch-up queue, never straight
// out. On a cold start every store Home reads starts in the same frame, and
// their checks all at once queued the first pulls behind them and landed
// their replies on the JS thread as the first page drew.
//
// Guard: the delete check (an `id` query sent at once when it runs) must not
// go out at mount. Start-up work added to the coordinator goes through
// `staggerCatchUp` the same way; this test sees it only if it queries `id`
// before its first await.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderHook } from '@testing-library/react';
import { onChangeRemote } from '@legendapp/state/sync';
import { configureStoreEnvironment, type StoreEnvironment } from './store-environment';
import { createGroupStore, useReconnectSync } from './create-group-store';

interface Row {
  id: string;
  group_id: string;
  title: string;
  deleted: boolean;
  created_at: string;
  updated_at: string;
}

/** Every `select(...)` argument the store sent, in order. */
const selects: unknown[] = [];

function query() {
  const builder = {
    select: (cols?: unknown) => {
      selects.push(cols ?? '*');
      return builder;
    },
    eq: () => builder,
    gt: () => builder,
    in: () => builder,
    then: (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) =>
      Promise.resolve({ data: [], error: null, count: 0 }).then(resolve, reject),
  };
  return builder;
}

const channel = () => {
  const c = { on: () => c, subscribe: () => c, unsubscribe: () => {} };
  return c;
};

const queued: { run: () => void; collection: string }[] = [];

const env: StoreEnvironment = {
  supabase: { from: query, channel, removeChannel: async () => {} } as never,
  getPersistConfig: () => ({}),
  isOnline: () => true,
  isForeground: () => true,
  subscribeReconnect: () => () => {},
  subscribeForeground: () => () => {},
  staggerCatchUp: (run, collection) => {
    queued.push({ run, collection });
  },
  cancelCatchUp: (run) => {
    const i = queued.findIndex((q) => q.run === run);
    if (i >= 0) queued.splice(i, 1);
  },
  keyValue: { getItem: () => null, setItem: () => {} },
  randomUUID: () => 'id',
};

afterEach(() => {
  cleanup();
  queued.length = 0;
  selects.length = 0;
});

/** A row this device holds, put in as if it came from the server (the delete check asks only about held ids). */
function hold(store$: unknown) {
  const id = '11111111-2222-4333-8444-555555555555';
  const row: Row = { id, group_id: 'g1', title: 'Bins', deleted: false, created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z' };
  onChangeRemote(() => (store$ as Record<string, { set(v: Row): void }>)[id].set(row));
}

/** The checks query only ids; Legend's own pull asks for whole rows. */
const idQueries = () => selects.filter((s) => s === 'id').length;

describe('store start-up checks', () => {
  it('queue on the catch-up queue with their table, and send nothing until it runs them', async () => {
    configureStoreEnvironment(env);
    const store = createGroupStore<Row>({ collection: 'household_tasks', storageName: 'start-checks-a' } as never);
    const store$ = store('g1');
    hold(store$);
    renderHook(() => useReconnectSync(store$ as never));

    expect(queued.map((q) => q.collection)).toEqual(['household_tasks']);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(idQueries()).toBe(0);

    queued[0].run();
    // The delete check.
    await vi.waitFor(() => expect(idQueries()).toBeGreaterThanOrEqual(1));
  });

  it('drops a queued check when its store stops before the queue reaches it', () => {
    configureStoreEnvironment(env);
    const store = createGroupStore<Row>({ collection: 'grocery_items', storageName: 'start-checks-b' } as never);
    const store$ = store('g1');
    const view = renderHook(() => useReconnectSync(store$ as never));
    expect(queued).toHaveLength(1);
    view.unmount();
    expect(queued).toHaveLength(0);
  });

  it('runs the checks at once on an app with no queue', async () => {
    const { staggerCatchUp: _s, cancelCatchUp: _c, ...plain } = env;
    configureStoreEnvironment(plain);
    const store = createGroupStore<Row>({ collection: 'cost_items', storageName: 'start-checks-c' } as never);
    const store$ = store('g1');
    hold(store$);
    renderHook(() => useReconnectSync(store$ as never));
    expect(queued).toHaveLength(0);
    await vi.waitFor(() => expect(idQueries()).toBeGreaterThanOrEqual(1));
  });
});
