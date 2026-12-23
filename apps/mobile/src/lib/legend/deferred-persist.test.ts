// The lists' local copy on the phone writes off the JS thread: changes mark a
// table, one flush stringifies it once and writes it with the async kv-store,
// rows before their metadata (deferred-persist.ts).
import { describe, expect, it, vi } from 'vitest';
import type { Change } from '@legendapp/state';
import { DeferredPersistSqlite, type KvStorage } from './deferred-persist';

function fakeStorage(start: Record<string, string> = {}) {
  const disk = new Map(Object.entries(start));
  const log: string[] = [];
  let fail: string | null = null;
  const storage: KvStorage & { disk: Map<string, string>; log: string[]; failNext: (key: string) => void } = {
    disk,
    log,
    failNext: (key) => {
      fail = key;
    },
    getItemSync: vi.fn((key: string) => disk.get(key) ?? null),
    setItemAsync: vi.fn(async (key: string, value: string) => {
      await Promise.resolve();
      if (fail === key) {
        fail = null;
        throw new Error('disk full');
      }
      log.push(`set ${key}`);
      disk.set(key, value);
    }),
    removeItemAsync: vi.fn(async (key: string) => {
      await Promise.resolve();
      log.push(`remove ${key}`);
      disk.delete(key);
    }),
  };
  return storage;
}

const add = (id: string, title: string): Change[] => [{ path: [id], pathTypes: ['object'], valueAtPath: { id, title }, prevAtPath: undefined }];

describe('DeferredPersistSqlite', () => {
  it('reads a table from disk once, synchronously', () => {
    const storage = fakeStorage({ tasks: JSON.stringify({ a: { id: 'a', title: 'Bins' } }) });
    const plugin = new DeferredPersistSqlite(storage);
    expect(plugin.getTable('tasks', {})).toEqual({ a: { id: 'a', title: 'Bins' } });
    plugin.getTable('tasks', {});
    expect(storage.getItemSync).toHaveBeenCalledTimes(1);
  });

  it('writes a table once per flush however many changes came in, and never with setItemSync', async () => {
    vi.useFakeTimers();
    const storage = fakeStorage();
    const plugin = new DeferredPersistSqlite(storage, 300);
    plugin.getTable('tasks', {});
    for (let i = 0; i < 50; i++) plugin.set('tasks', add(`t${i}`, `To-do ${i}`));
    expect(storage.setItemAsync).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(300);
    vi.useRealTimers();
    expect(storage.setItemAsync).toHaveBeenCalledTimes(1);
    expect(Object.keys(JSON.parse(storage.disk.get('tasks')!))).toHaveLength(50);
  });

  it('writes rows before their metadata, and metadata only once the rows are on disk', async () => {
    const storage = fakeStorage();
    const plugin = new DeferredPersistSqlite(storage);
    plugin.setMetadata('tasks', { lastSync: 100 });
    plugin.set('tasks', add('a', 'Bins'));
    await plugin.flush();
    expect(storage.log).toEqual(['set tasks', 'set tasks__m']);
  });

  it('holds metadata back when its rows failed to write, and writes both on the next flush', async () => {
    const storage = fakeStorage();
    const plugin = new DeferredPersistSqlite(storage);
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    storage.failNext('tasks');
    plugin.set('tasks', add('a', 'Bins'));
    plugin.setMetadata('tasks', { lastSync: 100 });
    await plugin.flush();
    expect(storage.disk.has('tasks__m')).toBe(false);
    await plugin.flush();
    expect(storage.log).toEqual(['set tasks', 'set tasks__m']);
    error.mockRestore();
  });

  it('a deleted table reads as empty at once, before the delete is on disk, and the delete lands after earlier writes', async () => {
    const storage = fakeStorage({ tasks: JSON.stringify({ a: { id: 'a' } }) });
    const plugin = new DeferredPersistSqlite(storage);
    plugin.set('tasks', add('b', 'Shop'));
    void plugin.flush();
    plugin.deleteTable('tasks');
    expect(plugin.getTable('tasks', {})).toEqual({});
    await plugin.flush();
    expect(storage.log).toEqual(['set tasks', 'set tasks']);
    expect(JSON.parse(storage.disk.get('tasks')!)).toEqual({});
  });

  it('a deleted table read with no init stays empty, not the old rows on disk', () => {
    const storage = fakeStorage({ tasks: JSON.stringify({ a: { id: 'a' } }) });
    const plugin = new DeferredPersistSqlite(storage);
    plugin.deleteTable('tasks');
    expect(plugin.getTable('tasks', undefined as unknown as object)).toBeUndefined();
    expect(plugin.getTable('tasks', undefined as unknown as object)).toBeUndefined();
    expect(storage.getItemSync).not.toHaveBeenCalled();
  });

  it('metadata waits for rows whose write failed in an earlier flush', async () => {
    const storage = fakeStorage();
    const plugin = new DeferredPersistSqlite(storage);
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    storage.failNext('tasks');
    plugin.set('tasks', add('a', 'Bins'));
    const first = plugin.flush();
    // Taken while the rows' write is still under way: only the metadata is in this flush.
    plugin.setMetadata('tasks', { lastSync: 100 });
    const second = plugin.flush();
    await first;
    await second;
    expect(storage.disk.has('tasks__m')).toBe(false);
    await plugin.flush();
    expect(storage.log).toEqual(['set tasks', 'set tasks__m']);
    error.mockRestore();
  });

  it('a disk that keeps failing is tried again later and later, not every flush', async () => {
    vi.useFakeTimers();
    const storage = fakeStorage();
    storage.setItemAsync = vi.fn(async () => {
      throw new Error('disk full');
    });
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const plugin = new DeferredPersistSqlite(storage, 300);
    plugin.set('tasks', add('a', 'Bins'));
    await vi.advanceTimersByTimeAsync(10_000);
    // 300 ms, then 600, 1,200, 2,400, 4,800: five tries in ten seconds, not thirty.
    expect((storage.setItemAsync as ReturnType<typeof vi.fn>).mock.calls.length).toBeLessThanOrEqual(6);
    vi.useRealTimers();
    error.mockRestore();
  });

  it('a delete with nothing read after it removes the key', async () => {
    const storage = fakeStorage({ tasks: '{}' });
    const plugin = new DeferredPersistSqlite(storage);
    plugin.deleteMetadata('tasks');
    await plugin.flush();
    expect(storage.log).toEqual(['remove tasks__m']);
  });

  it('writes a table no store holds straight to disk, rows first, and keeps it out of memory', async () => {
    const storage = fakeStorage();
    const plugin = new DeferredPersistSqlite(storage);
    // A look for unsent changes came first: the old metadata must not stay.
    expect(plugin.getMetadata('cars')).toEqual({});
    expect(await plugin.writeTable('cars', { a: { id: 'a' } }, { lastSync: 5 }, () => true)).toBe(true);
    expect(storage.log).toEqual(['set cars', 'set cars__m']);
    expect((plugin as unknown as { data: object }).data).toEqual({});
    expect(plugin.getMetadata('cars')).toEqual({ lastSync: 5 });
    expect(plugin.getTable('cars', {})).toEqual({ a: { id: 'a' } });
    // Read by a store now: that copy counts.
    expect(await plugin.writeTable('cars', {}, {}, () => true)).toBe(false);
  });

  it('stops between rows and metadata when a store opens, and says so when the disk fails', async () => {
    const storage = fakeStorage();
    const plugin = new DeferredPersistSqlite(storage);
    let asked = 0;
    expect(await plugin.writeTable('cars', { a: 1 }, { lastSync: 5 }, () => ++asked < 2)).toBe(false);
    expect(storage.disk.has('cars__m')).toBe(false);
    storage.failNext('bins');
    await expect(plugin.writeTable('bins', { a: 1 }, { lastSync: 5 }, () => true)).rejects.toThrow('disk full');
    expect(storage.disk.has('bins__m')).toBe(false);
    expect(await plugin.writeTable('bins', { a: 1 }, { lastSync: 5 }, () => true)).toBe(true);
  });
});
