'use client';

// The Graffiti switch (pick page "Texture and graffiti", control A, Guy Dec 11):
// a device choice under Pop in Appearance, on until changed. Same shape as the
// keyword pictures switch, so both can move into one "tune this theme" group.
import { useSyncExternalStore } from 'react';
import { deviceKeyValue } from './data/store-environment';
import { localPrefKey } from './local-prefs';

const KEY = localPrefKey('pop.graffiti');
let current: boolean | null = null;
const listeners = new Set<() => void>();

export function getPopGraffiti(): boolean {
  if (current === null) {
    let stored: string | null = null;
    try {
      stored = deviceKeyValue()?.getItem(KEY) ?? null;
    } catch {
      // Store unavailable: the default holds.
    }
    if (!deviceKeyValue()) return stored !== 'off';
    current = stored !== 'off';
  }
  return current;
}

export function setPopGraffiti(on: boolean): void {
  current = on;
  try {
    deviceKeyValue()?.setItem(KEY, on ? 'on' : 'off');
  } catch {
    // Store unavailable: the choice holds for this session.
  }
  listeners.forEach((listener) => listener());
}

export function subscribePopGraffiti(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Whether this device draws graffiti behind pages under Pop. */
export function usePopGraffiti(): boolean {
  return useSyncExternalStore(subscribePopGraffiti, getPopGraffiti, () => true);
}

/** For tests: forget the cached choice. */
export function resetPopGraffitiForTests(): void {
  current = null;
}
