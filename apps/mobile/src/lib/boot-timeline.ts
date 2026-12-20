// The phone's startup timeline (core boot-timeline.ts): records each step of
// a cold start and keeps the last few in local prefs, for Settings > About.
// Every launch records it; the cost is a few clock reads and one small write
// once Home has settled.
//
// Only a start that opens on Home while the app is on screen is kept. A start
// that goes to sign-in or the server picker, a background start (the widget,
// a notification task) that the person opens later, and a start the person
// leaves before it settles are dropped, so their numbers never mislead.
import {
  addBootRecord,
  BOOT_STALE_MS,
  cleanBootHistory,
  createBootRecorder,
  FILL_WAIT_MS,
  readLocalPrefJson,
  watchSettle,
  writeLocalPrefJson,
  type BootMark as BootMarkName,
  type BootRecord,
} from '@homeup/core';
import * as React from 'react';
import { AppState } from 'react-native';
import './local-prefs';
import { markLaunchReady } from './launch-ready';

const now = () => performance.now();

const recorder = createBootRecorder(now, (marks) => {
  try {
    writeLocalPrefJson('boot.recent', addBootRecord(cleanBootHistory(readLocalPrefJson('boot.recent')), { at: new Date().toISOString(), marks }));
  } catch {
    // Storage off: the timeline is only a diagnostic.
  }
});

// React Native's own start of the bundle (performance.rnStartupTiming), on the JS clock.
try {
  const timing = (performance as { rnStartupTiming?: { startTime?: number | null } }).rnStartupTiming;
  if (typeof timing?.startTime === 'number') recorder.mark('appStart', timing.startTime);
} catch {
  // Older runtimes have no startup timing: the steps after it still show.
}
const codeStart = (globalThis as { __rooftapCodeStart?: number }).__rooftapCodeStart;
if (typeof codeStart === 'number') recorder.mark('codeStart', codeStart);
const startedAt = typeof codeStart === 'number' ? codeStart : now();

// A start the person leaves before it settles is not a cold start any more.
const appStateSub = AppState.addEventListener('change', (state) => {
  if (state === 'active') return;
  recorder.discard();
  appStateSub.remove();
});

/** Notes a point of this start. Later calls for the same point are ignored. */
export function markBoot(name: BootMarkName): void {
  if (recorder.done) return;
  // A start whose code began long ago woke in the background, or waited on sign-in.
  if (recorder.marks().homeDrawn === undefined && now() - startedAt > BOOT_STALE_MS) {
    recorder.discard();
    return;
  }
  recorder.mark(name);
  if (name === 'homeFilled' && settledAt !== null) recorder.mark('settled', settledAt);
}

/** The app opens somewhere other than Home: this start is not kept. */
export function discardBoot(): void {
  recorder.discard();
}

let watching = false;
let settledAt: number | null = null;

/** Home has drawn with the household: note it and watch for the JS thread to go quiet. */
export function markHomeDrawn(): void {
  if (recorder.done || watching) return;
  markBoot('homeDrawn');
  if (recorder.done) return;
  watching = true;
  watchSettle(now, requestAnimationFrame, (at) => {
    if (at === null) {
      recorder.finish();
      return;
    }
    if (recorder.marks().homeFilled !== undefined) {
      recorder.mark('settled', at);
      return;
    }
    // The lists are still on their way: keep the settle time and wait for them a while.
    settledAt = at;
    setTimeout(() => recorder.mark('settled', at), FILL_WAIT_MS);
  });
}

/** Renders nothing; notes `name` after its first commit (when `when` is true). */
export function BootMark({ name, when = true }: { name: BootMarkName; when?: boolean }) {
  React.useEffect(() => {
    if (!when) return;
    if (name === 'homeDrawn') {
      markHomeDrawn();
      // The launch logo lets go now (lib/launch-ready.ts), whether or not this start is timed.
      markLaunchReady();
    } else markBoot(name);
  }, [name, when]);
  return null;
}

/** The kept starts, newest first. */
export function readBootHistory(): BootRecord[] {
  return cleanBootHistory(readLocalPrefJson('boot.recent'));
}
