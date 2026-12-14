'use client';

// HOUP-921: the Sounds switch for a settings row, on web and phone.
import { useSyncExternalStore } from 'react';
import { setSoundsEnabled, soundsEnabled, subscribeSounds } from '../sound';

/** The server has no device prefs: it renders the default (on), the client then reads the real value. */
const serverSnapshot = () => true;

export function useSoundsSwitch(): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(subscribeSounds, soundsEnabled, serverSnapshot);
  return [on, setSoundsEnabled];
}
