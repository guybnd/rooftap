// HOUP-1118: every switched-on tile's lists reach the device, one at a time,
// also for pages nobody has opened here.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ALL_MODULE_IDS } from '../modules';
import { STORE_MIN_SCHEMA, STORE_MODULES } from '../store-modules';
import { WRONG_PERSON } from './row-writes';
import { resetReachForTests, setDeviceOnline } from './reach';
import { configureStoreEnvironment, type StoreEnvironment } from './store-environment';

const saved = vi.hoisted(() => ({ names: [] as string[], opened: 0, read: async (_name: string) => {} }));
vi.mock('./stores', async (actual) =>
  Object.fromEntries(
    Object.entries(await actual<Record<string, unknown>>()).map(([name, s]) =>
      typeof s === 'function' && 'collection' in s
        ? [
            name,
            Object.assign(() => void saved.opened++, {
              ...s,
              saveCopy: async () => {
                const table = (s as unknown as { collection: string }).collection;
                saved.names.push(table);
                await saved.read(table);
                return true;
              },
            }),
          ]
        : [name, s],
    ),
  ),
);
const { GROUP_STORES } = await import('./synced-stores');
const { SAVED_FOR_MS, listsToSave, saveEveryList: start } = await import('./save-lists');
const stops: (() => void)[] = [];
const saveEveryList: typeof start = (o) => {
  const stop = start(o);
  stops.push(stop);
  return stop;
};

const kv = new Map<string, string>();
let foreground = true;
let toForeground = () => {};
let toBackground = () => {};
const env = {
  saveCopy: async () => true,
  isForeground: () => foreground,
  subscribeForeground: (on: () => void, off: () => void) => {
    toForeground = on;
    toBackground = off;
    return () => {};
  },
  keyValue: { getItem: (k: string) => kv.get(k) ?? null, setItem: (k: string, v: string) => void kv.set(k, v) },
} as unknown as StoreEnvironment;

const every = new Set<string>(ALL_MODULE_IDS);
const base = { groupId: 'g', enabled: every, schema: '20990101000000_new', startAfterMs: 1000, stepMs: 100 };
const names = (o: Partial<typeof base> = {}) => listsToSave({ ...base, ...o }).map((s) => s.collection);

beforeEach(() => {
  vi.useFakeTimers();
  configureStoreEnvironment(env);
});
afterEach(() => {
  stops.splice(0).forEach((stop) => stop());
  vi.useRealTimers();
  saved.names.length = 0;
  saved.read = async () => {};
  kv.clear();
  foreground = true;
  resetReachForTests();
});

describe('listsToSave', () => {
  it('covers every synced table', () => {
    expect(names().sort()).toEqual(Object.keys(STORE_MODULES).sort());
  });

  it('leaves out switched-off tiles', () => {
    const got = names({ enabled: new Set([...every].filter((m) => m !== 'rewards')) });
    expect(got).not.toContain('reward_schemes');
    expect(got).toContain('household_tasks');
  });

  it('leaves out a list saved in the last day', () => {
    kv.set('legend:saved:reward_schemes:g', `${Date.now() - SAVED_FOR_MS + 1000}:rows`);
    kv.set('legend:saved:household_tasks:g', `${Date.now() - SAVED_FOR_MS}:empty`);
    expect(names()).not.toContain('reward_schemes');
    expect(names()).toContain('household_tasks');
  });

  it('leaves out a table the server is too old for, or not known to have', () => {
    const newer = Object.keys(STORE_MIN_SCHEMA);
    expect(newer).toContain('cook_sessions');
    for (const schema of ['20261020010000_documents_bucket_50mb', undefined]) {
      const got = listsToSave({ ...base, schema }).map((s) => s.collection);
      for (const t of newer) expect(got).not.toContain(t);
      expect(got).toContain('recipes');
    }
  });
});

describe('saveEveryList', () => {
  const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

  it('saves one list per step after the start wait, starts no store, then rests', async () => {
    saveEveryList(base);
    await pass(999);
    expect(saved.names).toHaveLength(0);
    await pass(1);
    expect(saved.names).toHaveLength(1);
    await pass(100);
    expect(saved.names).toHaveLength(2);
    await pass(60_000);
    expect(new Set(saved.names).size).toBe(GROUP_STORES.size);
    expect(saved.names).toHaveLength(GROUP_STORES.size);
    expect(saved.opened).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('asks a slow server for the next list only after the last answer', async () => {
    let answer = () => {};
    saved.read = () => new Promise<void>((r) => (answer = r));
    saveEveryList(base);
    await pass(20_000);
    expect(saved.names).toHaveLength(1);
    toForeground();
    await pass(20_000);
    expect(saved.names).toHaveLength(1);
    answer();
    await pass(100);
    expect(saved.names).toHaveLength(2);
  });

  it('a list that cannot be read keeps none of the others off the device', async () => {
    saved.read = async (name) => {
      if (name === saved.names[0]) throw new Error('refused');
    };
    saveEveryList(base);
    await pass(60_000);
    expect(new Set(saved.names).size).toBe(GROUP_STORES.size);
  });

  it('skips a list whose answer never comes, and tries it on the next return', async () => {
    let first = '';
    saved.read = (name) => {
      first ||= name;
      return name === first ? new Promise(() => {}) : Promise.resolve();
    };
    saveEveryList(base);
    await pass(1000);
    expect(saved.names).toHaveLength(1);
    await pass(60_000 + 60_000);
    expect(new Set(saved.names).size).toBe(GROUP_STORES.size);
    toForeground();
    await pass(1000);
    expect(saved.names.length).toBeGreaterThan(GROUP_STORES.size);
  });

  it('waits for a sign-in that ran out offline, with the same list', async () => {
    saved.read = async () => {
      throw new Error(WRONG_PERSON);
    };
    saveEveryList(base);
    await pass(40_000);
    expect(saved.names.length).toBeGreaterThan(1);
    expect(new Set(saved.names).size).toBe(1);
    saved.read = async () => {};
    await pass(60_000);
    expect(new Set(saved.names).size).toBe(GROUP_STORES.size);
  });

  it('looks again on a return to an app left open for a day', async () => {
    saveEveryList(base);
    await pass(60_000);
    toForeground();
    await pass(60_000);
    expect(saved.names).toHaveLength(GROUP_STORES.size);
    await pass(SAVED_FOR_MS);
    toForeground();
    await pass(60_000);
    expect(saved.names).toHaveLength(GROUP_STORES.size * 2);
  });

  it('waits while someone uses the app, and while the app is busy', async () => {
    let idle = false;
    saveEveryList({ ...base, idle: () => idle });
    await pass(5000);
    expect(saved.names).toHaveLength(0);
    idle = true;
    // The timer comes back half a second late: something else held the app.
    vi.setSystemTime(Date.now() + 500);
    await pass(100);
    expect(saved.names).toHaveLength(0);
    await pass(100);
    expect(saved.names).toHaveLength(1);
  });

  it('pauses in the background and with no connection, and goes on after', async () => {
    saveEveryList(base);
    await pass(1000);
    foreground = false;
    toBackground();
    await pass(5000);
    expect(saved.names).toHaveLength(1);
    foreground = true;
    toForeground();
    await pass(1000);
    expect(saved.names).toHaveLength(2);
    // The connection goes during a read: the same list is next once it is back.
    saved.read = async () => {
      setDeviceOnline(false);
      throw new Error('Network request failed');
    };
    await pass(100);
    expect(saved.names).toHaveLength(3);
    saved.read = async () => {};
    await pass(5000);
    expect(saved.names).toHaveLength(3);
    setDeviceOnline(true);
    await pass(1000);
    expect(saved.names[3]).toBe(saved.names[2]);
  });

  it('stops when told, and does nothing where a list can only be saved by opening it', async () => {
    saveEveryList(base)();
    configureStoreEnvironment({ ...env, saveCopy: undefined });
    saveEveryList(base);
    await pass(60_000);
    expect(saved.names).toHaveLength(0);
  });
});
