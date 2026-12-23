// HOUP-96: unit coverage for the pure, device-independent seam members of
// `nativeStoreEnvironment` (environment.ts). Native modules it touches at
// import time (NetInfo, AppState, expo-sqlite/kv-store's SQLiteStorage,
// expo-crypto and the native Supabase
// client binding) are mocked below — no device/simulator needed.
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const netInfoListeners = new Set<(state: { isConnected: boolean | null }) => void>();
const appStateListeners = new Set<(state: string) => void>();
let mockAppStateCurrent = 'active';

vi.mock('@react-native-community/netinfo', () => ({
  default: {
    addEventListener: vi.fn((listener: (state: { isConnected: boolean | null }) => void) => {
      netInfoListeners.add(listener);
      return () => netInfoListeners.delete(listener);
    }),
  },
}));

vi.mock('react-native', () => ({
  AppState: {
    get currentState() {
      return mockAppStateCurrent;
    },
    addEventListener: vi.fn((_event: string, listener: (state: string) => void) => {
      appStateListeners.add(listener);
      return { remove: () => appStateListeners.delete(listener) };
    }),
  },
}));

const sqliteData = new Map<string, string>();
vi.mock('expo-sqlite/kv-store', () => ({
  SQLiteStorage: class {
    getItemSync(key: string) {
      return sqliteData.get(key) ?? null;
    }
    setItemSync(key: string, value: string) {
      sqliteData.set(key, value);
    }
  },
}));

// The Memory panel's size query (localStoredSizes): SQLite counts each value's UTF-8 bytes.
const sizeQueries: string[] = [];
vi.mock('expo-sqlite', () => ({
  openDatabaseSync: vi.fn(() => ({
    getAllAsync: async (sql: string) => {
      sizeQueries.push(sql);
      return [...sqliteData].map(([key, value]) => ({ key, bytes: Buffer.byteLength(value, 'utf8') }));
    },
  })),
}));


vi.mock('expo-crypto', () => ({
  randomUUID: vi.fn(() => 'mock-uuid'),
}));

vi.mock('../supabase-client', () => ({
  getCurrentSupabaseClient: vi.fn(() => ({ __client: 'mock-supabase' })),
}));

function fireNetInfo(isConnected: boolean | null) {
  for (const listener of netInfoListeners) listener({ isConnected });
}

function fireAppState(state: string) {
  mockAppStateCurrent = state;
  for (const listener of appStateListeners) listener(state);
}

describe('nativeStoreEnvironment', () => {
  // The first import of environment.ts transforms its whole dependency chain
  // (@homeup/core, supabase-js, Legend-State). On a busy CI runner that alone
  // can pass the 15 s test timeout, so pay it once here with its own budget;
  // later imports after vi.resetModules() reuse the transform cache.
  beforeAll(async () => {
    await import('./environment');
  });

  beforeEach(() => {
    vi.resetModules();
    netInfoListeners.clear();
    appStateListeners.clear();
    sqliteData.clear();
    mockAppStateCurrent = 'active';
  });

  it('getPersistConfig folds groupId into the persist name (HOUP-70 write-isolation boundary)', async () => {
    const { nativeStoreEnvironment } = await import('./environment');

    expect(nativeStoreEnvironment.getPersistConfig('household_tasks', 'group-a').name).toBe(
      'household_tasks__group-a'
    );
    expect(nativeStoreEnvironment.getPersistConfig('household_tasks', 'group-b').name).toBe(
      'household_tasks__group-b'
    );
  });

  it('keyValue.getItem/setItem round-trip synchronously against mocked SQLiteStorage', async () => {
    const { nativeStoreEnvironment } = await import('./environment');

    expect(nativeStoreEnvironment.keyValue.getItem('missing-key')).toBeNull();

    nativeStoreEnvironment.keyValue.setItem('sync-throttle', '12345');
    expect(nativeStoreEnvironment.keyValue.getItem('sync-throttle')).toBe('12345');
  });

  it('isOnline() reflects the most recent mocked NetInfo event', async () => {
    const { nativeStoreEnvironment } = await import('./environment');

    expect(nativeStoreEnvironment.isOnline()).toBe(true);

    fireNetInfo(false);
    expect(nativeStoreEnvironment.isOnline()).toBe(false);

    fireNetInfo(true);
    expect(nativeStoreEnvironment.isOnline()).toBe(true);

    // isConnected can be null (NetInfo still determining) — treated as offline.
    fireNetInfo(null);
    expect(nativeStoreEnvironment.isOnline()).toBe(false);
  });

  it('isForeground() reflects mocked AppState.currentState', async () => {
    const { nativeStoreEnvironment } = await import('./environment');

    expect(nativeStoreEnvironment.isForeground()).toBe(true);

    fireAppState('background');
    expect(nativeStoreEnvironment.isForeground()).toBe(false);

    fireAppState('active');
    expect(nativeStoreEnvironment.isForeground()).toBe(true);
  });

  it('randomUUID() delegates to expo-crypto', async () => {
    const { nativeStoreEnvironment } = await import('./environment');

    expect(nativeStoreEnvironment.randomUUID()).toBe('mock-uuid');
  });

  describe('subscribeReconnect', () => {
    it('calls sync() on a NetInfo reconnect event, through the catch-up queue', async () => {
      const { nativeStoreEnvironment } = await import('./environment');
      const sync = vi.fn();
      nativeStoreEnvironment.subscribeReconnect(sync);

      fireNetInfo(false);
      expect(sync).not.toHaveBeenCalled();

      fireNetInfo(true);
      expect(sync).not.toHaveBeenCalled();
      await vi.waitFor(() => expect(sync).toHaveBeenCalledTimes(1));
    });

    it('ignores NetInfo events that are not an offline-to-online change', async () => {
      const { nativeStoreEnvironment } = await import('./environment');
      const sync = vi.fn();
      nativeStoreEnvironment.subscribeReconnect(sync);

      // The first call NetInfo makes on subscribe, then reachability updates.
      fireNetInfo(true);
      fireNetInfo(true);
      fireNetInfo(true);
      expect(sync).not.toHaveBeenCalled();

      fireNetInfo(false);
      fireNetInfo(true);
      fireNetInfo(true);
      expect(sync).not.toHaveBeenCalled();
      await vi.waitFor(() => expect(sync).toHaveBeenCalledTimes(1));
    });

    it('calls sync() on an AppState transition to active, staggered after the page draws', async () => {
      vi.useFakeTimers();
      try {
        const { nativeStoreEnvironment } = await import('./environment');
        const { RESUME_FIRST_MS, RESUME_STEP_MS } = await import('@homeup/core');
        const sync = vi.fn();
        const other = vi.fn();
        nativeStoreEnvironment.subscribeReconnect(sync);
        nativeStoreEnvironment.subscribeReconnect(other);

        fireAppState('background');
        vi.advanceTimersByTime(RESUME_FIRST_MS * 2);
        expect(sync).not.toHaveBeenCalled();

        fireAppState('active');
        expect(sync).not.toHaveBeenCalled();
        vi.advanceTimersByTime(RESUME_FIRST_MS);
        expect(sync).toHaveBeenCalledTimes(1);
        expect(other).not.toHaveBeenCalled();
        vi.advanceTimersByTime(RESUME_STEP_MS);
        expect(other).toHaveBeenCalledTimes(1);
      } finally {
        vi.useRealTimers();
      }
    });

    it('disposer tears down both the NetInfo and AppState listeners', async () => {
      const { nativeStoreEnvironment } = await import('./environment');
      const sync = vi.fn();
      const dispose = nativeStoreEnvironment.subscribeReconnect(sync);

      dispose();

      vi.useFakeTimers();
      try {
        fireNetInfo(true);
        fireAppState('active');
        vi.advanceTimersByTime(5000);
        expect(sync).not.toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe('subscribeForeground', () => {
    it('routes an active AppState transition to onForeground', async () => {
      const { nativeStoreEnvironment } = await import('./environment');
      const onForeground = vi.fn();
      const onBackground = vi.fn();
      nativeStoreEnvironment.subscribeForeground(onForeground, onBackground);

      fireAppState('active');
      expect(onForeground).toHaveBeenCalledTimes(1);
      expect(onBackground).not.toHaveBeenCalled();
    });

    it('routes any non-active AppState transition to onBackground', async () => {
      const { nativeStoreEnvironment } = await import('./environment');
      const onForeground = vi.fn();
      const onBackground = vi.fn();
      nativeStoreEnvironment.subscribeForeground(onForeground, onBackground);

      fireAppState('background');
      expect(onBackground).toHaveBeenCalledTimes(1);

      fireAppState('inactive');
      expect(onBackground).toHaveBeenCalledTimes(2);
      expect(onForeground).not.toHaveBeenCalled();
    });

    it('disposer removes the AppState listener', async () => {
      const { nativeStoreEnvironment } = await import('./environment');
      const onForeground = vi.fn();
      const onBackground = vi.fn();
      const dispose = nativeStoreEnvironment.subscribeForeground(onForeground, onBackground);

      dispose();

      fireAppState('active');
      fireAppState('background');
      expect(onForeground).not.toHaveBeenCalled();
      expect(onBackground).not.toHaveBeenCalled();
    });
  });

  describe('shared NetInfo and AppState subscriptions', () => {
    it('many coordinators share one NetInfo and one AppState listener', async () => {
      const { nativeStoreEnvironment } = await import('./environment');
      // Module-level listeners: the isOnline cache (NetInfo) and the resume-stagger clear (AppState).
      const baseNet = netInfoListeners.size;
      const baseApp = appStateListeners.size;
      const disposers = Array.from({ length: 25 }, () => [
        nativeStoreEnvironment.subscribeReconnect(vi.fn(), 'household_tasks'),
        nativeStoreEnvironment.subscribeForeground(vi.fn(), vi.fn()),
      ]).flat();
      expect(netInfoListeners.size).toBe(baseNet + 1);
      expect(appStateListeners.size).toBe(baseApp + 1);

      // The last unsubscribe detaches; earlier ones leave the shared listener in place.
      for (const dispose of disposers.slice(1)) dispose();
      expect(netInfoListeners.size).toBe(baseNet + 1);
      expect(appStateListeners.size).toBe(baseApp + 1);
      disposers[0]();
      expect(netInfoListeners.size).toBe(baseNet);
      expect(appStateListeners.size).toBe(baseApp);
    });

    it("each unsubscribe removes only its own callback, and a second call does nothing", async () => {
      const { nativeStoreEnvironment } = await import('./environment');
      const a = { fg: vi.fn(), bg: vi.fn() };
      const b = { fg: vi.fn(), bg: vi.fn() };
      const disposeA = nativeStoreEnvironment.subscribeForeground(a.fg, a.bg);
      nativeStoreEnvironment.subscribeForeground(b.fg, b.bg);
      disposeA();
      disposeA();
      fireAppState('background');
      fireAppState('active');
      expect(a.bg).not.toHaveBeenCalled();
      expect(a.fg).not.toHaveBeenCalled();
      expect(b.bg).toHaveBeenCalledTimes(1);
      expect(b.fg).toHaveBeenCalledTimes(1);
    });

    it('the same callbacks added twice run twice, as two listeners did', async () => {
      const { nativeStoreEnvironment } = await import('./environment');
      const fg = vi.fn();
      const bg = vi.fn();
      const first = nativeStoreEnvironment.subscribeForeground(fg, bg);
      nativeStoreEnvironment.subscribeForeground(fg, bg);
      fireAppState('active');
      expect(fg).toHaveBeenCalledTimes(2);
      first();
      fireAppState('active');
      expect(fg).toHaveBeenCalledTimes(3);
    });

    it('a coordinator added while offline syncs on the next reconnect', async () => {
      const { nativeStoreEnvironment } = await import('./environment');
      const first = vi.fn();
      nativeStoreEnvironment.subscribeReconnect(first);
      fireNetInfo(false);
      // Joins after the offline event: NetInfo's own first call used to tell it so.
      const late = vi.fn();
      nativeStoreEnvironment.subscribeReconnect(late);
      fireNetInfo(true);
      await vi.waitFor(() => {
        expect(first).toHaveBeenCalledTimes(1);
        expect(late).toHaveBeenCalledTimes(1);
      });
    });

    it('a coordinator added while online does not sync on online events', async () => {
      const { nativeStoreEnvironment } = await import('./environment');
      nativeStoreEnvironment.subscribeReconnect(vi.fn());
      fireNetInfo(true);
      const late = vi.fn();
      nativeStoreEnvironment.subscribeReconnect(late);
      fireNetInfo(true);
      expect(late).not.toHaveBeenCalled();
    });

    it('after the last coordinator leaves, a new one starts from NetInfo again', async () => {
      const { nativeStoreEnvironment } = await import('./environment');
      const dispose = nativeStoreEnvironment.subscribeReconnect(vi.fn());
      fireNetInfo(false);
      dispose();
      const next = vi.fn();
      nativeStoreEnvironment.subscribeReconnect(next);
      // NetInfo's first call to the new shared listener: online, not a change it saw.
      fireNetInfo(true);
      expect(next).not.toHaveBeenCalled();
      fireNetInfo(false);
      fireNetInfo(true);
      await vi.waitFor(() => expect(next).toHaveBeenCalledTimes(1));
    });
  });

  it('localStoredSizes counts stored bytes in SQLite, without loading the values', async () => {
    const { localStoredSizes } = await import('./environment');
    sqliteData.clear();
    sqliteData.set('household_tasks__g1', '{"a":"é"}');
    expect(await localStoredSizes()).toEqual([{ key: 'household_tasks__g1', bytes: 10 }]);
    expect(sizeQueries.at(-1)).toMatch(/length\(CAST\(value AS BLOB\)\)/);
  });
});
