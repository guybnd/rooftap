// The start-up list of synced stores is the stores folder, so it can't miss
// one, and a phone starts just the stores that still hold unsent changes.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ALL_MODULE_IDS, type ModuleId } from '../modules';
import { STORE_MODULES } from '../store-modules';
import { configureStoreEnvironment } from './store-environment';
import { cacheScope, resetCachePersonForTests, setCachePerson } from './cache-person';
import { GROUP_STORES, startSyncedStores } from './synced-stores';

const allOn = new Set<string>(ALL_MODULE_IDS);
const allOnBut = (off: ModuleId) => new Set<string>(ALL_MODULE_IDS.filter((m) => m !== off));

let pulled: Set<string>;
let pending: Record<string, Record<string, unknown>>;
let queue: { run: () => void; collection: string }[];
let returnToApp: () => void;
let groupId: string;
let stop: (() => void) | undefined;
let n = 0;

beforeEach(() => {
  pulled = new Set();
  pending = {};
  queue = [];
  returnToApp = () => {};
  groupId = `group-${++n}`;
  const channel = () => {
    const c = { on: () => c, subscribe: () => c, unsubscribe: () => {} };
    return c;
  };
  configureStoreEnvironment({
    supabase: {
      from: (table: string) => {
        pulled.add(table);
        const q: Record<string, unknown> = { then: (resolve: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(resolve) };
        for (const m of ['select', 'eq', 'gt', 'order', 'limit']) q[m] = () => q;
        return q;
      },
      channel,
    } as never,
    // The saved copy a store left behind, as the phone's plugin hands it back.
    getPersistConfig: (storageName, group) => ({
      name: `${storageName}__${group}`,
      plugin: { getMetadata: (table: string) => ({ pending: pending[table] }), getTable: (_t: string, init: unknown) => init, set: () => {}, setMetadata: () => {}, deleteMetadata: () => {} },
    }),
    isOnline: () => true,
    isForeground: () => true,
    subscribeReconnect: () => () => {},
    subscribeForeground: (onForeground) => {
      returnToApp = onForeground;
      return () => {};
    },
    staggerCatchUp: (run, collection) => queue.push({ run, collection }),
    cancelCatchUp: (run) => {
      queue = queue.filter((q) => q.run !== run);
    },
    keyValue: { getItem: () => null, setItem: () => {} },
    randomUUID: () => 'id',
  });
});
afterEach(() => stop?.());

const runQueue = () => queue.splice(0).forEach((q) => q.run());

describe('GROUP_STORES', () => {
  it('holds a store for every synced table of the module manifests', () => {
    expect([...GROUP_STORES.keys()].sort()).toEqual(Object.keys(STORE_MODULES).sort());
  });
});

describe('startSyncedStores', () => {
  it('starts every store, each in its own turn of the catch-up queue', () => {
    stop = startSyncedStores(groupId, allOn);
    expect(pulled.size).toBe(0);
    expect(queue.map((q) => q.collection).sort()).toEqual([...GROUP_STORES.keys()].sort());
  });

  it('leaves a switched-off tile alone', () => {
    stop = startSyncedStores(groupId, allOnBut('groceries'));
    expect(queue.map((q) => q.collection)).not.toContain('grocery_items');
    expect(queue.map((q) => q.collection)).toContain('places');
  });

  it('queues what had not started again after the app was left', () => {
    stop = startSyncedStores(groupId, allOn);
    queue.splice(0, 10);
    queue.length = 0;
    returnToApp();
    expect(queue).toHaveLength(GROUP_STORES.size);
    stop();
    expect(queue).toHaveLength(0);
  });

  it('starts only the stores with unsent changes when asked: a place added offline goes out without opening Places', async () => {
    pending[`places__${groupId}`] = { 'p1': { p: null, v: { id: 'p1' }, t: ['object'] } };
    pending[`contacts__${groupId}`] = {};
    stop = startSyncedStores(groupId, allOn, { unsentOnly: true });
    expect(queue).toHaveLength(1);
    runQueue();
    await Promise.resolve();
    expect([...pulled]).toEqual(['places']);
  });

  it('finds the unsent changes in the copy of the person who is signed in, not in the first one\'s', () => {
    setCachePerson('ann');
    setCachePerson('ben');
    pending[`places__${cacheScope(groupId)}`] = { 'p1': { p: null, v: { id: 'p1' }, t: ['object'] } };
    expect(cacheScope(groupId)).not.toBe(groupId);
    stop = startSyncedStores(groupId, allOn, { unsentOnly: true });
    runQueue();
    expect([...pulled]).toEqual(['places']);
    resetCachePersonForTests();
  });
});
