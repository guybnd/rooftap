// Records page switch timings on this phone (core switch-times.ts does the
// sums): the tab bar calls switchTapped at the finger-down, DeferredScene
// says when a first visit mounts and when it has drawn, and a frame loop
// follows the switch until the page settles. Kept for this run of the app
// only; Settings > About > Page switches shows them.
import * as React from 'react';
import { SwitchRecorder, keepSwitch, type SwitchTime } from '@homeup/core';

let list: SwitchTime[] = [];
const listeners = new Set<() => void>();
let current: { rec: SwitchRecorder; drawn: boolean; run: number } | null = null;
let runs = 0;

/** The tab bar: a tap that goes to `page`. */
export function switchTapped(page: string): void {
  const run = ++runs;
  current = { rec: new SwitchRecorder(page, performance.now()), drawn: false, run };
  const tick = () => {
    const now = current;
    if (!now || now.run !== run) return; // a newer tap took over
    const done = now.rec.frame(performance.now(), now.drawn);
    if (!done) {
      requestAnimationFrame(tick);
      return;
    }
    current = null;
    list = keepSwitch(list, done);
    listeners.forEach((l) => l());
  };
  requestAnimationFrame(tick);
}

/**
 * DeferredScene: the page of the switch under way mounts now (it was not open
 * yet). Returns the switch's id for switchDrawn, or 0 when no switch is under way.
 */
export function switchMounting(): number {
  if (!current) return 0;
  current.rec.mounting();
  return current.run;
}

/** DeferredScene: the page that switchMounting named has mounted its screen. A later tap's switch is not this page's. */
export function switchDrawn(id: number): void {
  if (current && id !== 0 && current.run === id) current.drawn = true;
}

/** Newest first. */
export function useSwitchTimes(): readonly SwitchTime[] {
  return React.useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => list,
    () => list
  );
}
