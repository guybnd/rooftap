// Saves every switched-on tile's lists on the phone, also for pages nobody
// has opened here (HOUP-1118). A list used to reach the phone only when its
// page opened, so with no connection a first visit to Rewards or Insurance
// had nothing to show.
//
// While the app sits idle this reads the lists one at a time, in the resume
// order, and writes each one's copy to the device (GroupStore.saveCopy). The
// store itself is not started: 47 running stores would each hold a live
// connection and every row in memory for pages nobody looks at. A list the
// server answered for in the last day is left alone, so most launches read
// few or none, and a phone left open looks again on a return to the app.
// Lists with unsent changes run from the start (synced-stores.ts), and the
// web opens every list there.

import { reportError } from '../report';
import type { ServerSchema } from '../server-features';
import { isStoreOnServer, isStoreSynced } from '../store-modules';
import { savedCopyAt, type GroupStore, type SyncedRow } from './create-group-store';
import { isReachable, onReachAgain } from './reach';
import { resumeRank } from './resume-stagger';
import { WRONG_PERSON } from './row-writes';
import { getStoreEnvironment } from './store-environment';
import { GROUP_STORES } from './synced-stores';

/** A list the server answered for within this time is not read again just to save it. */
export const SAVED_FOR_MS = 24 * 60 * 60 * 1000;

export interface SaveListsPace {
  /** The first list is read this long after the start. */
  startAfterMs: number;
  /** The gap after a list is saved. */
  stepMs: number;
}
/** The phone: well after launch and the warmed tabs (warm-tabs.ts), with a second between two. */
export const SAVE_LISTS_PHONE: SaveListsPace = { startAfterMs: 12_000, stepMs: 1_000 };

export interface SaveListsOptions extends SaveListsPace {
  groupId: string;
  enabled: ReadonlySet<string>;
  /** The server's version: a list whose table an older server lacks is left out. */
  schema: ServerSchema;
  /** False while someone is using the app: the step waits for the next one. */
  idle?: () => boolean;
}

/** After a full round, a return to the app looks for lists that are due again at most this often. */
const LOOK_AGAIN_MS = 60 * 60 * 1000;
/** A list with no answer by then is skipped: on a dead connection a request can hang for ever. */
const LIST_LIMIT_MS = 60_000;
/** Nobody signed in, as far as the app can tell: it looks again after this. */
const SIGN_IN_WAIT_MS = 15_000;
/** A timer this late means the app is busy: it waits one more step. */
const LATE_MS = 120;

/** The lists to save, in order. */
export function listsToSave({ groupId, enabled, schema }: Pick<SaveListsOptions, 'groupId' | 'enabled' | 'schema'>, now = Date.now()): GroupStore<SyncedRow>[] {
  return [...GROUP_STORES.values()]
    .filter((s) => isStoreSynced(s.collection, enabled) && isStoreOnServer(s.collection, schema))
    .filter((s) => now - savedCopyAt(s.collection, groupId) >= SAVED_FOR_MS)
    .map((store) => ({ store, rank: resumeRank(store.collection) }))
    .sort((a, b) => a.rank - b.rank)
    .map((s) => s.store);
}

/** Starts saving. Returns a stop. */
export function saveEveryList(options: SaveListsOptions): () => void {
  const { groupId, idle, startAfterMs, stepMs } = options;
  const env = getStoreEnvironment();
  if (!env.saveCopy) return () => {};
  let queue: GroupStore<SyncedRow>[] | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let reading = false;
  let stopped = false;
  let failed = false;
  let finishedAt = -Infinity;

  const canRun = () => !stopped && env.isForeground() && isReachable();
  const pause = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };
  const wait = (ms: number) => {
    pause();
    // One list at a time: a slow server gets the next question only after the last answer.
    if (reading || !canRun() || Date.now() - finishedAt < LOOK_AGAIN_MS) return;
    const due = Date.now() + ms;
    timer = setTimeout(() => void step(due), ms);
  };
  const step = async (due: number) => {
    timer = null;
    if (!canRun()) return;
    if (Date.now() - due > LATE_MS || (idle && !idle())) return wait(stepMs);
    queue ??= listsToSave(options);
    const next = queue[0];
    if (!next) {
      queue = null;
      // With a list still missing, the next return to the app looks again at once.
      if (!failed) finishedAt = Date.now();
      failed = false;
      return;
    }
    reading = true;
    let result: 'done' | 'failed' | 'later' = 'done';
    // Too late to write once its time is up.
    let current = true;
    let limit: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        next.saveCopy(groupId, () => current && !stopped),
        new Promise((_, reject) => {
          limit = setTimeout(() => reject(new Error('No answer in time')), LIST_LIMIT_MS);
        }),
      ]);
    } catch (error) {
      // Out of reach, or a sign-in that ran out offline and is not renewed yet: no list can be read now.
      result = isReachable() && (error as Error | undefined)?.message !== WRONG_PERSON ? 'failed' : 'later';
      if (result === 'failed' && !stopped) reportError('Saving a list failed:', error);
    }
    clearTimeout(limit);
    current = false;
    reading = false;
    if (result === 'later') return wait(SIGN_IN_WAIT_MS);
    // One list that can't be read must not keep the others off the device.
    queue.shift();
    failed ||= result === 'failed';
    wait(stepMs);
  };
  // In the background, or with no connection, nothing runs; it goes on when that ends.
  const offForeground = env.subscribeForeground(() => wait(startAfterMs), pause);
  const offReach = onReachAgain(() => wait(startAfterMs));
  wait(startAfterMs);
  return () => {
    stopped = true;
    pause();
    offForeground();
    offReach();
  };
}
