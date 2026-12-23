// HOUP-1118: a list is saved on the device without starting its store, and the
// store that opens later, with no connection, starts from that copy.
import { ObservablePersistLocalStorageBase } from '@legendapp/state/persist-plugins/local-storage';
import { syncState } from '@legendapp/state';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { createGroupStore, hasSavedCopy, savedCopyAt, type SyncedRow } from './create-group-store';
import { fakeCappedServer } from './fake-capped-server';
import { resetReachForTests, setDeviceOnline } from './reach';
import { configureStoreEnvironment, type StoreEnvironment } from './store-environment';

interface Row extends SyncedRow {
  title: string;
  created_at: string;
  updated_at: string;
}
const row = (id: string, day: number, more: Partial<Row> = {}): Row => ({
  id,
  group_id: 'g',
  title: id,
  deleted: false,
  created_at: `2026-10-0${day}T00:00:00Z`,
  updated_at: `2026-10-0${day}T00:00:00Z`,
  ...more,
});

const disk = new Map<string, string>();
const storage = {
  getItem: (k: string) => disk.get(k) ?? null,
  setItem: (k: string, v: string) => void disk.set(k, v),
  removeItem: (k: string) => void disk.delete(k),
};
const channel = () => {
  const c = { on: () => c, subscribe: () => c, unsubscribe: () => {} };
  return c;
};
let server = fakeCappedServer({ reward_schemes: [] as Row[] });
let writes = true;

beforeEach(() => {
  disk.clear();
  writes = true;
  server = fakeCappedServer({ reward_schemes: [row('a', 1), row('b', 3), row('gone', 4, { deleted: true })] });
  const plugin = new ObservablePersistLocalStorageBase(storage as unknown as Storage);
  configureStoreEnvironment({
    supabase: { from: (t: string) => server.client.from(t), channel } as never,
    getPersistConfig: (name: string, scope: string) => ({ name: `${name}__${scope}`, plugin }),
    saveCopy: async (name: string, scope: string, rows: object, lastSync: number, free: () => boolean) => {
      if (!free() || !writes) return false;
      storage.setItem(`${name}__${scope}`, JSON.stringify(rows));
      storage.setItem(`${name}__${scope}__m`, JSON.stringify(lastSync ? { lastSync } : {}));
      // As the phone's plugin does (deferred-persist.ts): what was read before is read again.
      delete (plugin as unknown as { data: Record<string, unknown> }).data[`${name}__${scope}__m`];
      return true;
    },
    isOnline: () => true,
    isForeground: () => true,
    subscribeReconnect: () => () => {},
    subscribeForeground: () => () => {},
    keyValue: storage,
    randomUUID: () => 'id',
  } as unknown as StoreEnvironment);
});
afterEach(() => resetReachForTests());

const make = () => createGroupStore<Row>({ collection: 'reward_schemes', storageName: 'reward_schemes' });
const yes = () => true;

it('a store opened later with no connection has the rows', async () => {
  const store = make();
  expect(await store.saveCopy('g', yes)).toBe(true);
  expect(savedCopyAt('reward_schemes', 'g')).toBeGreaterThan(0);

  setDeviceOnline(false);
  const store$ = store('g');
  expect(Object.keys(store$.get() ?? {})).toEqual(['a', 'b']);
  expect(hasSavedCopy(store$ as never)).toBe(true);
  expect(syncState(store$).lastSync.peek()).toBe(Date.parse('2026-10-03T00:00:00Z'));
});

it('an empty list is saved as empty, not as never read', async () => {
  server.tables.reward_schemes = [];
  const store = make();
  await store.saveCopy('g', yes);
  setDeviceOnline(false);
  const store$ = store('g');
  store$.get();
  expect(hasSavedCopy(store$ as never)).toBe(true);
});

it('is marked saved only when the rows reached the device', async () => {
  writes = false;
  expect(await make().saveCopy('g', yes)).toBe(false);
  expect(savedCopyAt('reward_schemes', 'g')).toBe(0);
});

it('leaves a running store, and one with unsent changes, alone', async () => {
  const running = make();
  running('g').get();
  expect(await running.saveCopy('g', yes)).toBe(false);
  const other = make();
  storage.setItem('reward_schemes__h__m', JSON.stringify({ pending: { x: { p: null } } }));
  expect(await other.saveCopy('h', yes)).toBe(false);
  // Opened while its rows were on their way.
  const late = make();
  const saving = late.saveCopy('k', yes);
  late('k').get();
  expect(await saving).toBe(false);
});
