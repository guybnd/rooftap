// Reads the app's memory on this phone (core memory-reading.ts does the sums)
// for Settings > About > Memory: both JS heaps, the synced tables' stored
// sizes and the tab pages opened in this run. It also keeps the heaps from the last
// time the app went to the background, since that is what Android weighs when
// it picks an app to close. This run of the app only.
//
// Imported once at launch for its background listener (app/_layout.tsx).
import * as React from 'react';
import { AppState } from 'react-native';
import { runOnUISync } from 'react-native-worklets';
import { readHeapStats, tableSizes, type HeapReading } from '@homeup/core';
import { openPages } from '@/components/nav/tab-warmup';
import { localStoredSizes } from './legend/environment';

type Hermes = { getInstrumentedStats?: () => unknown };

export type HeapsReading = {
  /** The app's own JS runtime: screens, stores, data. */
  app: HeapReading | null;
  /** The UI runtime that runs animations and gestures. */
  ui: HeapReading | null;
  /** When it was read (Date.now()). */
  at: number;
};

export type MemoryReading = HeapsReading & {
  stored: ReturnType<typeof tableSizes>;
  pages: string[];
};

function appHeap(): HeapReading | null {
  try {
    return readHeapStats((globalThis as { HermesInternal?: Hermes }).HermesInternal?.getInstrumentedStats?.());
  } catch {
    return null;
  }
}

function uiHeap(): HeapReading | null {
  try {
    const raw = runOnUISync(() => {
      'worklet';
      const stats = (globalThis as { HermesInternal?: Hermes }).HermesInternal?.getInstrumentedStats?.();
      // Plain numbers only cross back to the app's runtime.
      return stats ? JSON.stringify(stats) : null;
    });
    return typeof raw === 'string' ? readHeapStats(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export function readHeaps(): HeapsReading {
  return { app: appHeap(), ui: uiHeap(), at: Date.now() };
}

/** Everything the panel shows. Stored sizes come from one SQLite query off the JS thread; no values are loaded. */
export async function readMemory(): Promise<MemoryReading> {
  // Heaps first, so nothing this reading makes is counted in them.
  const heaps = readHeaps();
  let stored: MemoryReading['stored'];
  try {
    stored = tableSizes(await localStoredSizes());
  } catch {
    stored = { totalBytes: 0, tables: [], restBytes: 0 };
  }
  return { ...heaps, stored, pages: openPages() };
}

let lastBackground: HeapsReading | null = null;
const listeners = new Set<() => void>();

AppState.addEventListener('change', (state) => {
  if (state !== 'background') return;
  lastBackground = readHeaps();
  listeners.forEach((l) => l());
});

/** The heaps when the app last went to the background, or null if it has not yet in this run. */
export function useLastBackgroundHeaps(): HeapsReading | null {
  return React.useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => lastBackground,
    () => lastBackground
  );
}
