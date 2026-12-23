// The phone's half of signing out and arriving (core data/device-person.ts,
// HOUP-1086): its push token and its first-paint snapshot. Importing this file
// plugs it in; data-cache.tsx, which wraps every screen, does.
import { configureDevicePerson } from '@homeup/core';
import { writeDataCacheSnapshot } from './legend/data-cache-snapshot';
import { endPush } from './push-registration';

configureDevicePerson({
  pushOff: endPush,
  clearAnswers() {
    writeDataCacheSnapshot({ group: null, userSettings: null, currentUserId: null });
  },
});

export { arriveOnDevice, hasLeftDevice, sessionStarted } from '@homeup/core';
