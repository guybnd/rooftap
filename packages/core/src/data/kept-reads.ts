// Server reads that no synced store holds, kept on this device so they are
// still there offline (HOUP-1117). A read used to drop its error and answer
// with an empty list, so with no connection a card said it had no files, no
// comments and no custom aisles. Now a read function:
// - takes its rows through `answered`, which throws when the read failed;
// - wraps the read in `keptRead`, which keeps the answer and hands it back
//   when the server is out of reach. With nothing kept it throws, so the
//   caller can say that it could not load.
// dropped-read-errors.test.ts fails a read that ignores its error.
//
// useServerRead does the same for a page's own reads. No hook here: server
// code loads the read functions too. There no storage is set, so nothing is
// kept and each call reads.
import { readLocalPref, readLocalPrefJson, removeLocalPref, writeLocalPref, writeLocalPrefJson } from '../local-prefs';
import { cachePerson, onCachePersonChange } from './cache-person';
import { isReachable } from './reach';

/** How many answers stay on the device, and how many entries in a kept map; the ones longest unused go first. */
export const KEPT_ITEM_READS = 300;

/** The rows of a Supabase answer. Throws when the read failed. */
export function answered<T>(result: { data: unknown; error: { message: string } | null }): T[] {
  if (result.error) throw Object.assign(new Error(result.error.message), result.error);
  return (result.data ?? []) as T[];
}

// Two people can use one device. Each kept answer is filed under the person it
// was for, and one that was asked for before a sign-out, or before someone
// else arrived, is not kept when it lands.
let generation = 0;
onCachePersonChange(() => void (generation += 1));

/** Call as a read starts. The answer may be kept only while this returns true. */
export function keepingFor(): () => boolean {
  const started = generation;
  return () => started === generation;
}

const ownKey = (key: string): string => `${cachePerson() ?? ''}|${key}`;

let asked = 0;
const newest = new Map<string, number>();

/**
 * Keeps an answer on this device. True when it differs from the one kept
 * before. Call it too after a change made here: a read that was already on its
 * way then gives this answer, not the one from before the change.
 */
export function keepAnswer(key: string, data: unknown): boolean {
  newest.set(key, ++asked);
  return store(key, data);
}

function store(key: string, data: unknown): boolean {
  const own = ownKey(key);
  const json = JSON.stringify(data) ?? 'null';
  const changed = readLocalPref('reads.item', own) !== json;
  const keys = readLocalPrefJson<string[]>('reads.items') ?? [];
  const at = keys.indexOf(own);
  // Moved to the end now and then, not on each write.
  if (at < 0 || at < keys.length - KEPT_ITEM_READS / 2) {
    const next = [...keys.filter((k) => k !== own), own];
    for (const old of next.splice(0, Math.max(0, next.length - KEPT_ITEM_READS))) removeLocalPref('reads.item', old);
    writeLocalPrefJson('reads.items', next);
  }
  if (changed) writeLocalPref('reads.item', json, own);
  return changed;
}

/** The kept answer, or undefined when this device has none. */
export function keptAnswer<T>(key: string): T | undefined {
  const raw = readLocalPref('reads.item', ownKey(key));
  if (raw == null) return undefined;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return undefined;
  }
}

const refreshListeners = new Set<(key: string) => void>();

/** Runs with the key when a newer answer replaced one that a reader was handed from the device (useReadAgain). */
export function onKeptRefresh(run: (key: string) => void): () => void {
  refreshListeners.add(run);
  return () => refreshListeners.delete(run);
}

interface KeptHow<T> {
  held: () => T | undefined;
  read: () => Promise<T>;
  keep: (data: T) => boolean;
}

/** Asks the server and keeps the answer. */
async function askServer<T>(key: string, how: KeptHow<T>): Promise<{ data: T; changed: boolean }> {
  const mayKeep = keepingFor();
  const mine = ++asked;
  const data = await how.read();
  if (!mayKeep()) return { data, changed: false };
  // Reads of one key can land out of order: the last one asked wins, on screen too.
  if (mine < (newest.get(key) ?? 0)) return { data: how.held() ?? data, changed: false };
  newest.set(key, mine);
  return { data, changed: how.keep(data) };
}

/**
 * The rule every kept read follows, wherever its answer is kept (`held`,
 * `keep`): out of reach it answers from the device and still asks, so a newer
 * answer reaches the screen; a failed read answers from the device too, and
 * throws when nothing is kept.
 */
export async function readOrKept<T>(key: string, how: KeptHow<T>): Promise<T> {
  if (!isReachable()) {
    const held = how.held();
    if (held !== undefined) {
      askServer(key, how).then(
        ({ changed }) => {
          if (changed) for (const run of [...refreshListeners]) run(key);
        },
        () => {
          // Still out of reach: the kept answer stands.
        },
      );
      return held;
    }
  }
  try {
    return (await askServer(key, how)).data;
  } catch (error) {
    const held = how.held();
    if (held !== undefined) return held;
    throw error;
  }
}

const keptHow = <T>(key: string, read: () => Promise<T>): KeptHow<T> => ({ held: () => keptAnswer<T>(key), read, keep: (data) => store(key, data) });

/** Reads and keeps the answer. Out of reach, or when the read fails, answers with the last one kept here. */
export function keptRead<T>(key: string, read: () => Promise<T>): Promise<T> {
  return readOrKept(key, keptHow(key, read));
}

/** Reads and keeps the answer, for a caller that must know it is the server's: throws when the read fails. */
export async function freshRead<T>(key: string, read: () => Promise<T>): Promise<T> {
  return (await askServer(key, keptHow(key, read))).data;
}

/** Adds to a kept map with one entry per item (a comment count, a photo link). True when an entry changed. */
export function keepEntries<V>(key: string, entries: Readonly<Record<string, V>>): boolean {
  const all = new Map(Object.entries(keptAnswer<Record<string, V>>(key) ?? {}));
  let changed = false;
  for (const [id, value] of Object.entries(entries)) {
    if (JSON.stringify(all.get(id)) !== JSON.stringify(value)) changed = true;
    all.delete(id);
    all.set(id, value);
  }
  // With room left the order says nothing yet, so the same entries need no write.
  if (changed || all.size > KEPT_ITEM_READS / 2) store(key, Object.fromEntries([...all].slice(-KEPT_ITEM_READS)));
  return changed;
}

/** The kept entries for these ids; an id never kept is left out. */
export function keptEntries<V>(key: string, ids: readonly string[]): Record<string, V> {
  const all = keptAnswer<Record<string, V>>(key) ?? {};
  return Object.fromEntries(ids.filter((id) => id in all).map((id) => [id, all[id]]));
}

/** Forgets every kept answer, everyone's (sign-out, through clearServerReads). A read still on its way is not kept. */
export function clearKeptAnswers(): void {
  generation += 1;
  newest.clear();
  for (const key of readLocalPrefJson<string[]>('reads.items') ?? []) removeLocalPref('reads.item', key);
  removeLocalPref('reads.items');
}
