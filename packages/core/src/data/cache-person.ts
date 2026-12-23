// Whose saved copy a device opens (HOUP-1084). Two people of one home can use
// the same browser or phone, and what it keeps used to be filed by household
// only: the second person opened on the first one's Just me items and missed
// their own. Each person now has their own copy of a household's lists, with
// their own unsent changes. createGroupStore names every copy, pull stamp and
// sync coordinator through cacheScope, so no store can go around it.
// device-person.ts holds what happens when someone signs out or arrives.

import { authGateway, type AuthClient } from '../auth/gateway';
import { deviceKeyValue } from './store-environment';

/** Where both apps keep their first-paint snapshot of the household and the person. */
export const DATA_SNAPSHOT_KEY = 'homeup_dc_v1';
const CACHE_OWNER_KEY = 'rooftap.cache-owner';

/** A device key's value; null when it is empty or storage is off. */
export function readDeviceKey(key: string): string | null {
  try {
    return deviceKeyValue()?.getItem(key) || null;
  } catch {
    return null;
  }
}

export function writeDeviceKey(key: string, value: string): void {
  try {
    deviceKeyValue()?.setItem(key, value);
  } catch {
    // Storage off: then nothing of the last person was kept either.
  }
}

/** The person the saved household belongs to, as the app starts. */
export function snapshotPerson(): string | null {
  try {
    const id = (JSON.parse(readDeviceKey(DATA_SNAPSHOT_KEY) ?? 'null') as { currentUserId?: unknown } | null)?.currentUserId;
    return typeof id === 'string' ? id : null;
  } catch {
    return null;
  }
}

let person: string | null = null;
const changeListeners = new Set<() => void>();

/** Whose copies the stores use now: the person who arrived, before that the snapshot's. */
export function cachePerson(): string | null {
  return (person ??= snapshotPerson());
}

/**
 * Whose the copies filed by household alone are: they date from before each
 * person had their own. The person on the device when it updated keeps them,
 * so nothing they had not sent yet is lost.
 */
function cacheOwner(): string {
  const known = readDeviceKey(CACHE_OWNER_KEY);
  if (known) return known;
  const owner = snapshotPerson() ?? 'none';
  writeDeviceKey(CACHE_OWNER_KEY, owner);
  return owner;
}

/** Notes the owner while the old snapshot is still there. Call before a snapshot is cleared or replaced. */
export function settleCacheOwner(): void {
  cacheOwner();
}

/** Moves the stores to this person's copies. True when they were on someone else's. */
export function setCachePerson(who: string): boolean {
  settleCacheOwner();
  const live = cachePerson();
  person = who;
  if (!live || live === who) return false;
  for (const run of [...changeListeners]) run();
  return true;
}

/** The name a household's saved copy goes by for the person on this device. No "/": IndexedDB splits on it. */
export function cacheScope(groupId: string): string {
  const who = cachePerson();
  return !who || cacheOwner() === who ? groupId : `${groupId}.${who}`;
}

/** Runs when a different person takes over while the app is open. */
export function onCachePersonChange(run: () => void): () => void {
  changeListeners.add(run);
  return () => changeListeners.delete(run);
}

// One look at the session for everything asked in the same moment.
const sessionLooks = new WeakMap<object, Promise<string | null>>();

/** Who is signed in right now. The session changes before this app hears of it: another tab, a sign-in under way. */
function sessionPerson(client: AuthClient): Promise<string | null> {
  let look = sessionLooks.get(client);
  if (!look) {
    look = Promise.resolve(authGateway.getSession(client))
      .then(({ data }) => data.session?.user.id ?? null)
      .finally(() => sessionLooks.delete(client));
    sessionLooks.set(client, look);
  }
  return look;
}

/**
 * Whether requests made now go out as the person a saved copy belongs to.
 * Signed out answers no: such a request would be refused, and a change that is
 * refused often enough is dropped. `who` null is a copy opened before anyone
 * was known; it becomes that of the first person who arrives.
 */
export async function sessionIsFor(client: AuthClient, who: string | null): Promise<boolean> {
  return !who || (await sessionPerson(client)) === who;
}

// Who signed out of this run of the app, from the press on. A fetch that was
// still running answers for them later, while the session works or after it.
let left: { who: string; cleaned: boolean } | null = null;

/** Whether this person signed out here and has not signed in again: nothing of theirs is shown or kept. */
export function hasLeftDevice(who: string): boolean {
  return left?.who === who;
}

/** `cleaned`: the clean-up is over, so the next sign-in of theirs is a new one. */
export function setLeftDevice(who: string, cleaned: boolean): void {
  left = { who, cleaned };
}

/** They signed in again. An event heard while the device is still being cleaned is about the old session. */
export function returnToDevice(who: string): void {
  if (left?.who === who && left.cleaned) left = null;
}

/** Tests start from an unused device. */
export function resetCachePersonForTests(): void {
  person = null;
  left = null;
}
