// How long a cold start takes, step by step (startup timeline). The phone
// records a time at each point below on every cold start and keeps the last
// few starts, so Settings > About shows where the wait goes on a real phone,
// with no emulator or computer attached.
//
// Times are milliseconds on the JS clock (performance.now()). The first two
// points come from React Native's own startup timing (performance.rnStartupTiming),
// on the same clock; a phone that does not report them shows the rest.

import { formatNumber } from './locale';

/** The points a cold start passes, in order. */
export const BOOT_MARKS = [
  /**
   * React Native began to run the bundle (performance.rnStartupTiming.startTime).
   * On Android this is set just before the bundle runs, so the process start and
   * the native setup before it are not counted.
   */
  'appStart',
  /** The app's code began to run. */
  'codeStart',
  /** The root layout's code is loaded (every module it imports has run). */
  'codeLoaded',
  /** The fonts are ready and the app shell can draw. */
  'fontsReady',
  /** The app knows where to open (Home, sign-in or the server picker). */
  'routeDecided',
  /**
   * Home's code is loaded (Home's route file and every module it imports has run).
   * The phone loads it early, while the fonts load, so this mark often comes before the ones above it.
   */
  'homeCode',
  /** Home's screen starts to build: the move to Home and the tab pages around it are done. */
  'homeBuild',
  /** Home has drawn with the household. */
  'homeDrawn',
  /** Home's lists have their rows. */
  'homeFilled',
  /** The JS thread was free again for a while: Home answers a tap at once. */
  'settled',
] as const;

export type BootMark = (typeof BOOT_MARKS)[number];
export type BootMarks = Partial<Record<BootMark, number>>;

/** One step of a start: from the mark before it to its own mark. */
export const BOOT_STEPS: readonly { id: BootMark; label: string; early?: boolean }[] = [
  { id: 'codeStart', label: 'Start the code' },
  { id: 'codeLoaded', label: 'Load the code' },
  { id: 'fontsReady', label: 'Load the fonts' },
  { id: 'routeDecided', label: 'Check sign-in' },
  // Loaded while the fonts load: 0 when it was done before sign-in was checked.
  { id: 'homeCode', label: "Load Home's code", early: true },
  { id: 'homeBuild', label: 'Go to Home' },
  { id: 'homeDrawn', label: 'Draw Home' },
  { id: 'homeFilled', label: 'Fill the lists' },
  { id: 'settled', label: 'Settle' },
];

/** The JS thread counts as free once no frame came this late for SETTLE_QUIET_MS. */
export const SETTLE_LATE_FRAME_MS = 50;
export const SETTLE_QUIET_MS = 500;
/** A start that has not settled by then is kept as it is. */
export const SETTLE_GIVE_UP_MS = 20_000;
/** A start that has not drawn Home this long after its code began is not kept (a background start, or sign-in on the way). */
export const BOOT_STALE_MS = 30_000;
/** After settling, how long a start waits for Home's lists before it is kept without them. */
export const FILL_WAIT_MS = 10_000;
/** How many starts the phone keeps. */
export const BOOT_HISTORY_SIZE = 5;

export interface BootRecord {
  /** When the start happened (ISO). */
  at: string;
  marks: BootMarks;
}

export interface BootStep {
  id: BootMark;
  label: string;
  /** Null when either end of the step was not recorded. */
  ms: number | null;
}

const valid = (n: number | undefined): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0;

/**
 * Each step's length. A step starts at the latest earlier mark that was recorded.
 * A step with a missing end has no length, and so has one that runs backwards,
 * unless it may run early (its work was done during an earlier step): that one is 0.
 */
export function bootSteps(marks: BootMarks): BootStep[] {
  return BOOT_STEPS.map((step) => {
    const i = BOOT_MARKS.indexOf(step.id);
    const end = marks[step.id];
    // Settle runs from Home drawn: the lists may fill before or after it.
    let start: number | undefined = step.id === 'settled' && valid(marks.homeDrawn) ? marks.homeDrawn : undefined;
    if (start === undefined) {
      for (let j = 0; j < i; j++) {
        const m = marks[BOOT_MARKS[j]];
        if (valid(m) && (start === undefined || m > start)) start = m;
      }
    }
    let ms: number | null = null;
    if (valid(end) && valid(start)) ms = end >= start ? Math.round(end - start) : step.early ? 0 : null;
    return { id: step.id, label: step.label, ms };
  });
}

/** From the first recorded mark to `until` (Home drawn by default): the wait a person sees. */
export function bootTotalMs(marks: BootMarks, until: BootMark = 'homeDrawn'): number | null {
  const end = marks[until];
  const first = BOOT_MARKS.map((m) => marks[m]).find(valid);
  if (!valid(end) || first === undefined || end < first) return null;
  return Math.round(end - first);
}

/** "1.4 s" from 1,400 ms; "320 ms" under a second. */
export function formatBootMs(ms: number | null): string {
  if (ms === null) return '–';
  if (ms < 1000) return `${formatNumber(ms)} ms`;
  return `${formatNumber(ms / 1000, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} s`;
}

/** Adds a start to the kept history, newest first, and keeps the last BOOT_HISTORY_SIZE. */
export function addBootRecord(history: readonly BootRecord[] | null, record: BootRecord): BootRecord[] {
  return [record, ...(history ?? []).filter(isBootRecord)].slice(0, BOOT_HISTORY_SIZE);
}

/** The kept starts that read as starts, newest first. */
export function cleanBootHistory(history: unknown): BootRecord[] {
  return Array.isArray(history) ? history.filter(isBootRecord) : [];
}

export function isBootRecord(value: unknown): value is BootRecord {
  if (!value || typeof value !== 'object') return false;
  const r = value as Partial<BootRecord>;
  return typeof r.at === 'string' && !!r.marks && typeof r.marks === 'object';
}

/** The middle value of the kept starts' totals, so one odd start does not mislead. */
export function medianBootTotalMs(history: readonly BootRecord[]): number | null {
  const totals = history.map((r) => bootTotalMs(r.marks)).filter((n): n is number => n !== null).sort((a, b) => a - b);
  if (totals.length === 0) return null;
  const mid = Math.floor(totals.length / 2);
  return totals.length % 2 ? totals[mid] : Math.round((totals[mid - 1] + totals[mid]) / 2);
}

/**
 * A recorder for one start. Each mark keeps its first time only, so a screen
 * that draws twice does not move it. `onDone` runs once, when `settled` is
 * marked or the recorder gives up.
 */
export function createBootRecorder(now: () => number, onDone: (marks: BootMarks) => void) {
  const marks: BootMarks = {};
  let done = false;
  return {
    mark(name: BootMark, at: number = now()) {
      if (done || marks[name] !== undefined || !valid(at)) return;
      marks[name] = at;
      if (name === 'settled') {
        done = true;
        onDone({ ...marks });
      }
    },
    /** Ends the start without a settle mark (gave up) and keeps it. */
    finish() {
      if (done) return;
      done = true;
      onDone({ ...marks });
    },
    /** Ends the start without keeping it (it did not go to Home, or the app left the screen). */
    discard() {
      done = true;
    },
    get done() {
      return done;
    },
    marks: (): BootMarks => ({ ...marks }),
  };
}

/**
 * Watches frame gaps after Home draws: calls `onSettled(t)` with the time of
 * the first frame that ends SETTLE_QUIET_MS with no frame later than
 * SETTLE_LATE_FRAME_MS. Returns a stop function.
 */
export function watchSettle(
  now: () => number,
  nextFrame: (cb: () => void) => unknown,
  onSettled: (at: number | null) => void,
  started: number = now()
): () => void {
  let stopped = false;
  let last = started;
  let quietSince = started;
  const tick = () => {
    if (stopped) return;
    const t = now();
    if (t - last > SETTLE_LATE_FRAME_MS) quietSince = t;
    last = t;
    if (t - quietSince >= SETTLE_QUIET_MS) {
      stopped = true;
      onSettled(quietSince);
      return;
    }
    if (t - started >= SETTLE_GIVE_UP_MS) {
      stopped = true;
      onSettled(null);
      return;
    }
    nextFrame(tick);
  };
  nextFrame(tick);
  return () => {
    stopped = true;
  };
}
