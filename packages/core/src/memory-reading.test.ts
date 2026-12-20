import { describe, expect, it } from 'vitest';
import { MEMORY_READING, formatBytes, readHeapStats, tableSizes } from './memory-reading';

describe('readHeapStats', () => {
  it('reads Hermes js_* stats', () => {
    expect(readHeapStats({ js_heapSize: 50_000_000, js_allocatedBytes: 30_000_000, js_mallocSizeEstimate: 4_000_000, js_numGCs: 12 })).toEqual({
      heapBytes: 50_000_000,
      usedBytes: 30_000_000,
      outsideBytes: 4_000_000,
      collections: 12,
    });
  });

  it('reads the older hermes_* names', () => {
    expect(readHeapStats({ hermes_heapSize: 10, hermes_allocatedBytes: 5 })?.heapBytes).toBe(10);
  });

  it('gives null when there is no Hermes or the stats are missing', () => {
    expect(readHeapStats(undefined)).toBeNull();
    expect(readHeapStats({})).toBeNull();
    expect(readHeapStats({ js_heapSize: 'big', js_allocatedBytes: 1 })).toBeNull();
  });
});

describe('tableSizes', () => {
  it('folds a table across groups and its metadata twin, biggest first', () => {
    const out = tableSizes([
      { key: 'household_tasks__g1', bytes: 300 },
      { key: 'household_tasks__g1__m', bytes: 20 },
      { key: 'household_tasks__g2', bytes: 100 },
      { key: 'groceries__g1', bytes: 900 },
      { key: 'homeup_dc_v1', bytes: 50 },
    ]);
    expect(out.totalBytes).toBe(1370);
    expect(out.tables).toEqual([
      { name: 'groceries', bytes: 900 },
      { name: 'household_tasks', bytes: 420 },
      { name: 'homeup_dc_v1', bytes: 50 },
    ]);
    expect(out.restBytes).toBe(0);
  });

  it('sums the tables past the top ones', () => {
    const entries = Array.from({ length: MEMORY_READING.topTables + 2 }, (_, i) => ({ key: `t${i}__g`, bytes: 100 - i }));
    const out = tableSizes(entries);
    expect(out.tables).toHaveLength(MEMORY_READING.topTables);
    expect(out.restBytes).toBe(100 - MEMORY_READING.topTables + (100 - MEMORY_READING.topTables - 1));
  });
});

describe('formatBytes', () => {
  it('picks a unit and keeps one decimal under 100', () => {
    expect(formatBytes(512)).toBe('512 bytes');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(12.4 * 1024 * 1024)).toBe('12.4 MB');
    expect(formatBytes(150 * 1024 * 1024)).toBe('150 MB');
    expect(formatBytes(2.1 * 1024 ** 3)).toBe('2.1 GB');
    expect(formatBytes(null)).toBe('–');
  });
});
