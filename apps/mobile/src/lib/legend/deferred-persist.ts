// The phone's local copy of each synced list (Legend-State's persist plugin
// on expo-sqlite), with its writes taken off the JS thread.
//
// Legend's own expo-sqlite plugin turns every change into a JSON string of
// the WHOLE table and writes it with setItemSync, on the JS thread. A first
// visit opens a page's lists, each one pulls from the server, and each pulled
// batch wrote its whole table again while the page was trying to draw (and
// a tap waited behind it).
//
// This plugin keeps the same tables in the same keys (an install's cache
// carries over), but:
// - a change only marks its table dirty; the table is turned into a string
//   once per flush, however many changes came in (FLUSH_MS);
// - the write goes through expo-sqlite's setItemAsync, which runs on a
//   native thread, so the JS thread never waits on the disk;
// - a table's data is always written before its metadata (the last sync
//   time, pending changes), and metadata only once that data is on disk, so
//   a phone killed mid-flush never has metadata ahead of its rows (that would
//   make the next sync skip rows it thinks it has);
// - the app going to the background flushes at once.
//
// Reads stay synchronous: a store needs its rows on its first render, and
// each table is read once and then kept in memory, as before.
import { applyChanges, internal, type Change } from '@legendapp/state';
import type { ObservablePersistPlugin, PersistMetadata } from '@legendapp/state/sync';
import { reportError } from '@homeup/core';

const { safeParse, safeStringify } = internal;
const METADATA = '__m';

/** At most this long between a change and its write. */
export const FLUSH_MS = 300;
/** After a failed write, the next try waits twice as long each time, up to this. */
export const RETRY_MAX_MS = 30_000;

/** What this plugin needs from expo-sqlite's kv-store (SQLiteStorage). */
export type KvStorage = {
  getItemSync(key: string): string | null;
  setItemAsync(key: string, value: string): Promise<void>;
  removeItemAsync(key: string): Promise<unknown>;
};

export class DeferredPersistSqlite implements ObservablePersistPlugin {
  private data: Record<string, unknown> = {};
  private dirty = new Set<string>();
  /** Deleted, with the delete maybe not on disk yet: the old value on disk is not this table's any more. */
  private deleted = new Set<string>();
  /** The wait before the next flush after a failed write (0: no failure). */
  private retryMs = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** The flush under way: the next one starts after it, so writes never pass each other. */
  private chain: Promise<void> = Promise.resolve();

  constructor(
    private readonly storage: KvStorage,
    private readonly flushMs = FLUSH_MS
  ) {}

  getTable<T = unknown>(table: string, init: object): T {
    if (this.data[table] === undefined && this.deleted.has(table)) {
      if (init !== undefined) this.data[table] = init;
      return init as T;
    }
    if (this.data[table] === undefined) {
      try {
        const value = this.storage.getItemSync(table);
        this.data[table] = value ? safeParse(value) : init;
      } catch {
        reportError('legend persist: parse', table);
      }
    }
    return this.data[table] as T;
  }

  getMetadata(table: string): PersistMetadata {
    return this.getTable<PersistMetadata>(table + METADATA, {});
  }

  set(table: string, changes: Change[]): void {
    if (!this.data[table]) this.data[table] = {};
    this.data[table] = applyChanges(this.data[table] as object, changes);
    this.mark(table);
  }

  setMetadata(table: string, metadata: PersistMetadata): void {
    this.data[table + METADATA] = metadata;
    this.mark(table + METADATA);
  }

  deleteTable(table: string): undefined {
    delete this.data[table];
    this.deleted.add(table);
    // A delete is a write like any other: queued, so it lands after any write of this table before it.
    this.mark(table);
    return undefined;
  }

  deleteMetadata(table: string): void {
    this.deleteTable(table + METADATA);
  }

  /**
   * Puts a whole table on disk that no store holds, without keeping it in
   * memory. It waits its turn among the other writes. `free` is asked before
   * each write: once a store has read the table, its own copy counts.
   * Resolves true when rows and metadata are both on disk.
   */
  writeTable(table: string, rows: object, metadata: PersistMetadata, free: () => boolean): Promise<boolean> {
    const mine = () => free() && this.data[table] === undefined && !this.dirty.has(table) && !this.dirty.has(table + METADATA);
    const run = this.chain.then(async () => {
      if (!mine()) return false;
      await this.storage.setItemAsync(table, safeStringify(rows) as string);
      if (!mine()) return false;
      await this.storage.setItemAsync(table + METADATA, safeStringify(metadata) as string);
      if (!mine()) return false;
      // Read earlier to look for unsent changes: the next look reads the new one.
      delete this.data[table + METADATA];
      return true;
    });
    this.chain = run.then(
      () => {},
      () => {
        // The caller hears of it; the next write goes on.
      }
    );
    return run;
  }

  /** Writes every dirty table now. Resolves when they are on disk. */
  flush(): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (!this.dirty.size) return this.chain;
    const keys = [...this.dirty];
    this.dirty.clear();
    // Turned into strings now, from the tables as they are: a change after this marks its table again.
    const values = keys.map((key) => {
      const v = this.data[key];
      return { key, value: v === undefined || v === null ? null : (safeStringify(v) as string) };
    });
    const rows = values.filter((v) => !v.key.endsWith(METADATA));
    const meta = values.filter((v) => v.key.endsWith(METADATA));
    let failures = 0;
    const write = (v: { key: string; value: string | null }) =>
      (v.value === null ? this.storage.removeItemAsync(v.key) : this.storage.setItemAsync(v.key, v.value)).then(
        () => {
          if (!this.dirty.has(v.key)) this.deleted.delete(v.key);
        },
        (e: unknown) => {
          // The table stays in memory; marked, so a later flush tries again.
          if (!failures++) reportError('legend persist: write', v.key, e);
          this.dirty.add(v.key);
          throw e;
        }
      );
    this.chain = this.chain.then(async () => {
      await Promise.allSettled(rows.map(write));
      // Metadata only once its rows are on disk: a row still dirty (its write failed, in this flush or an
      // earlier one, or it changed again) holds its metadata back until a flush writes the row.
      const safe = meta.filter((m) => !this.dirty.has(m.key.slice(0, -METADATA.length)));
      meta.filter((m) => !safe.includes(m)).forEach((m) => this.dirty.add(m.key));
      await Promise.allSettled(safe.map(write));
      // A failing disk is tried again later and later, not every flush: each try stringifies the tables again.
      this.retryMs = failures ? Math.min(RETRY_MAX_MS, Math.max(this.flushMs, this.retryMs * 2)) : 0;
      if (this.dirty.size && !this.timer) this.timer = setTimeout(() => void this.flush(), this.retryMs || this.flushMs);
    });
    return this.chain;
  }

  private mark(key: string): void {
    this.dirty.add(key);
    if (!this.timer) this.timer = setTimeout(() => void this.flush(), this.retryMs || this.flushMs);
  }
}
