// Memory readings on a real phone, with no computer attached: Settings > About
// > Memory shows how much the app's JavaScript holds and how big each synced
// table's local copy is (phone lib/memory-reading.ts reads, this file does
// the sums). Android closes apps in the background biggest first, so this is
// the number that decides whether a cold start comes back.
//
// What it can see from JavaScript alone:
// - Each JS runtime's heap (Hermes `getInstrumentedStats`): the app's own
//   runtime, and the UI runtime that runs the animations (worklets).
// - Each synced table's stored size. The persist plugin keeps a parsed copy
//   of every table it opened in memory, and the store keeps another, so the
//   stored size is a floor on what the data costs in the heap.
// Native views, images and graphics memory need Android's own reading
// (Debug.getMemoryInfo), which only a native module can give.
import { formatNumber } from './locale';
import { compareStrings } from './sort';

/** One JS runtime's heap, in bytes. */
export type HeapReading = {
  /** Bytes the heap has taken from the system. */
  heapBytes: number;
  /** Bytes live objects use inside it. */
  usedBytes: number;
  /** Bytes held outside the heap for strings, arrays and buffers (an estimate). */
  outsideBytes: number;
  /** Garbage collections so far. */
  collections: number;
};

/** Hermes `getInstrumentedStats()` names its fields `js_*` (older builds `hermes_*`). */
export function readHeapStats(raw: unknown): HeapReading | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const num = (name: string): number | null => {
    const v = r[`js_${name}`] ?? r[`hermes_${name}`];
    return typeof v === 'number' && Number.isFinite(v) ? v : null;
  };
  const heapBytes = num('heapSize');
  const usedBytes = num('allocatedBytes');
  if (heapBytes === null || usedBytes === null) return null;
  return { heapBytes, usedBytes, outsideBytes: num('mallocSizeEstimate') ?? 0, collections: num('numGCs') ?? 0 };
}

export const MEMORY_READING = {
  /** Tables the panel lists by name; the rest are summed. */
  topTables: 8,
} as const;

export type TableSize = { name: string; bytes: number };

/**
 * Stored sizes by table, biggest first. Keys are `<table>__<group id>` with a
 * `__m` metadata twin (phone lib/legend/environment.ts); a table's groups and
 * its metadata count as one. Keys with no group are app settings and caches.
 */
export function tableSizes(entries: readonly { key: string; bytes: number }[]): {
  totalBytes: number;
  tables: TableSize[];
  restBytes: number;
} {
  const byName = new Map<string, number>();
  let totalBytes = 0;
  for (const { key, bytes } of entries) {
    totalBytes += bytes;
    const name = key.replace(/__m$/, '').split('__')[0] || key;
    byName.set(name, (byName.get(name) ?? 0) + bytes);
  }
  const all = [...byName].map(([name, bytes]) => ({ name, bytes })).sort((a, b) => b.bytes - a.bytes || compareStrings(a.name, b.name));
  const tables = all.slice(0, MEMORY_READING.topTables);
  const restBytes = all.slice(MEMORY_READING.topTables).reduce((s, t) => s + t.bytes, 0);
  return { totalBytes, tables, restBytes };
}

/** A size for people: "840 KB", "12.4 MB", "1.2 GB", or a dash for none. */
export function formatBytes(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes)) return '–';
  const units = ['bytes', 'KB', 'MB', 'GB'] as const;
  let v = bytes;
  let u = 0;
  while (v >= 1024 && u < units.length - 1) {
    v /= 1024;
    u++;
  }
  const digits = u === 0 || v >= 100 ? 0 : 1;
  return `${formatNumber(v, { maximumFractionDigits: digits, minimumFractionDigits: 0 })} ${units[u]}`;
}
