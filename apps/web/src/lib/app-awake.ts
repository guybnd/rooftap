'use client';

// The web half of core's awake rule (hooks/use-awake-interval.ts, HOUP-1029):
// the app is "in front" while its browser tab is visible. Timers started with
// useAwakeInterval hold while the tab is hidden and run once when it shows
// again. Registers itself on import; app/layout.tsx imports it once, early.
import { setAppAwakeSource } from '@homeup/core';

if (typeof document !== 'undefined') {
  setAppAwakeSource({
    read: () => document.visibilityState !== 'hidden',
    subscribe: (listener) => {
      document.addEventListener('visibilitychange', listener);
      return () => document.removeEventListener('visibilitychange', listener);
    },
  });
}
