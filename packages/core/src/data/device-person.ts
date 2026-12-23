// What happens to a device when someone signs out of it or arrives on it
// (HOUP-1086). It used to keep sending the last person's notifications and to
// answer the next one from their saved server answers. Two steps, for both apps:
// - signing out (leaveDevice) turns this device's notifications off and
//   forgets every saved server answer. Their own choices on this device are
//   put away until they return (local-prefs.ts settleLocalPrefs);
// - someone else arriving without a sign-out before them (an expired session)
//   does the same clean-up first (arriveOnDevice).
// A fetch still running at the sign-out answers for someone who has left: the
// apps drop it (hasLeftDevice), or it would put everything back.
//
// The lists themselves stay, each person's own copy apart (cache-person.ts).
// Each app plugs in the parts only it can do (configureDevicePerson). An app
// ends a session, or shows a fetched household, only next to these calls
// (device-person.guard.test.ts).

import { clearThreadCache } from '../modules/assistant/assistant-thread';
import { clearUpOverviewCache } from '../modules/costs/up-overview';
import { settleLocalPrefs } from '../local-prefs';
import { cachePerson, hasLeftDevice, readDeviceKey as read, returnToDevice, setCachePerson, setLeftDevice, settleCacheOwner, snapshotPerson, writeDeviceKey as write } from './cache-person';
import { clearServerReads } from './use-server-read';

export { hasLeftDevice };

const PERSON_KEY = 'rooftap.device-person';
const PUSH_PEOPLE_KEY = 'rooftap.push-people';
/** A sign-out never waits longer than this on the network. */
export const LEAVE_LIMIT_MS = 4_000;

export interface DevicePersonHost {
  /**
   * Stops notifications to this device. `other`: the push address was
   * registered by someone else than the person signed in now. Answers whether
   * there was one; throws when it could not be removed.
   */
  pushOff(other: boolean): Promise<boolean>;
  /** Forgets saved server answers outside core: the snapshot, offline copies, page caches. */
  clearAnswers(): Promise<void> | void;
}

let host: DevicePersonHost | null = null;
/** This run of the app drew for someone else than the person signed in now. */
let drewForAnother = false;
/** Whose clean-up this run of the app has already tried and not finished. */
let unfinished: string | null = null;
export function configureDevicePerson(next: DevicePersonHost | null): void {
  host = next;
}

function clearMemory(): void {
  clearThreadCache();
  clearUpOverviewCache();
  clearServerReads();
}

function within<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Took too long')), ms);
  });
  return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}

async function cleanUp(other: boolean): Promise<{ hadPush: boolean; done: boolean }> {
  clearMemory();
  const [push, answers] = await Promise.allSettled([
    within(Promise.resolve().then(() => host?.pushOff(other) ?? false), LEAVE_LIMIT_MS),
    within(Promise.resolve().then(() => host?.clearAnswers()), LEAVE_LIMIT_MS),
  ]);
  // Again: the app was still up and reading meanwhile.
  clearMemory();
  return {
    hadPush: push.status === 'fulfilled' && push.value,
    done: push.status === 'fulfilled' && answers.status === 'fulfilled',
  };
}

function pushPeople(): string[] {
  try {
    const ids = JSON.parse(read(PUSH_PEOPLE_KEY) ?? '[]') as unknown;
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function rememberPush(who: string | null): void {
  if (who) write(PUSH_PEOPLE_KEY, JSON.stringify([...new Set([...pushPeople(), who])]));
}

/** Whether this person had notifications on here when they left. Answers yes once, so the caller turns them back on. */
export function takePushBack(who: string): boolean {
  const people = pushPeople();
  if (!people.includes(who)) return false;
  write(PUSH_PEOPLE_KEY, JSON.stringify(people.filter((id) => id !== who)));
  return true;
}

/** Whether the device is this person's, with no clean-up of the last person's push address still to do. */
export function isDeviceOf(who: string): boolean {
  return read(PERSON_KEY) === who;
}

/** Call after push is turned on here: the address is this person's now, so an unfinished clean-up must not end it. */
export function pushIsOn(): void {
  const who = cachePerson();
  if (who) write(PERSON_KEY, who);
}

/**
 * Call at once when the session turns out to be this person's: the lists on
 * screen stop syncing for anyone else. True when they were someone else's.
 * arriveOnDevice does the rest. `event` is the auth event that said so: only a
 * sign-in brings back someone who signed out here, not a refreshed token.
 */
export function sessionStarted(who: string, event?: string): boolean {
  if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION') returnToDevice(who);
  if (hasLeftDevice(who)) return false;
  const before = read(PERSON_KEY) ?? snapshotPerson();
  const other = setCachePerson(who);
  settleLocalPrefs(who, before);
  drewForAnother ||= other;
  return other;
}

/**
 * Before a sign-out, while the session still works. Never throws and never
 * holds the sign-out up for long. What could not be done (offline) is done
 * when the next person arrives.
 */
export async function leaveDevice(): Promise<void> {
  const who = cachePerson();
  if (who) setLeftDevice(who, false);
  settleCacheOwner();
  const { hadPush, done } = await cleanUp(false);
  if (hadPush) rememberPush(who);
  settleLocalPrefs(null, who);
  write(PERSON_KEY, done ? '' : (who ?? ''));
  if (who) setLeftDevice(who, true);
}

/**
 * Call with the signed-in person before their household is shown or saved.
 * True when the device was someone else's until now: a page that already drew
 * for that person must start again. Does nothing for someone who has left:
 * check hasLeftDevice after it.
 */
export async function arriveOnDevice(who: string): Promise<boolean> {
  if (hasLeftDevice(who)) return false;
  const before = read(PERSON_KEY) ?? snapshotPerson();
  sessionStarted(who);
  const startAgain = drewForAnother;
  drewForAnother = false;
  if (!before || before === who) {
    // Another tab settled the device already, but what this one opened on is
    // someone else's: gone first, or the next start opens on it again.
    if (startAgain) {
      await within(Promise.resolve().then(() => host?.clearAnswers()), LEAVE_LIMIT_MS).catch(() => {
        // Storage off: the start after this one tries again.
      });
      if (hasLeftDevice(who)) return false;
    }
    write(PERSON_KEY, who);
    return startAgain;
  }
  const { hadPush, done } = await cleanUp(true);
  if (hadPush) rememberPush(before);
  if (hasLeftDevice(who)) return false;
  // Not all of it (offline): the last person's name stays, so the next fetch tries again.
  write(PERSON_KEY, done ? who : before);
  const firstTry = unfinished !== before;
  unfinished = done ? null : before;
  return startAgain || (done && firstTry);
}
