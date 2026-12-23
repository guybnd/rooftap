// How a changed row reaches the server. Every synced list goes through here.
//
// The rule: a change only ever goes onto the server row it was made on. A
// request says which fields changed and carries the time stamp of the server
// row on this device, and the server takes it only while its row still has
// that stamp. Otherwise the device reads the row, lays the waiting changes over
// it and sends them again. One request per row at a time, until the server has
// the change or refuses it. So nothing needs ordering or repair afterwards: a
// retry, or a request given up on that lands minutes later, finds another
// stamp and changes nothing.
//
// What keeps that true:
// - What waits is decided here (RowWrites). Legend's waiting list is only the
//   copy that brings it back after a restart: Legend forgets a field once any
//   row says the same.
// - Of two server rows, the one asked for later is the newer one. A row that
//   came in while a request was on its way makes its answer doubtful, and the
//   row is read again. Time stamps are compared for "the same row", never for
//   "newer": a server's clock can step back.
// - A change that may be on the server already (it was sent and no answer came)
//   is not sent over a value nobody here knows: someone changed the field after
//   it (`under`).
// - A new row has no stamp yet, so it is only ever added. A row that had one
//   and can't be read any more was deleted or hidden from this person. It goes
//   from here too, and is never added again.
// - A row with an id that another device can work out too (isDerivedId) may be
//   there already, made by someone else. So what it is made with counts as sent
//   from the start: only what was changed here after that goes over theirs.
//
// Legend hands over each change once and gets its answer when the server took
// or refused it, never an error: its own retries keep a copy per change and
// lose each other's timers.

import { onChangeRemote } from '@legendapp/state/sync';
import { stampOf } from './newer-rows';

type Row = Record<string, unknown>;
interface ServerError {
  message?: string;
  code?: string;
}
interface Answer {
  data?: Row[] | null;
  error?: ServerError | null;
  status?: number;
}

// FLUX-263: classify write failures. Anything that can succeed on a later
// attempt must be sent again. A swallowed transient error drops the row
// server-side while it stays visible in the local cache (the "recipe shows 2
// of 12 ingredients on every other device" bug). Only genuinely permanent
// errors (RLS, constraint, schema) may be dropped.
const FOREIGN_KEY_VIOLATION = '23503';
const TRANSIENT_HTTP_STATUS = new Set([401, 408, 425, 429]);
const TRANSIENT_MESSAGE =
  /failed to fetch|fetch failed|networkerror|network request failed|load failed|timed? ?out|aborted/i;

function isTransientWriteError(error: ServerError, status?: number): boolean {
  if (typeof status === 'number' && (status >= 500 || TRANSIENT_HTTP_STATUS.has(status))) return true;
  if (TRANSIENT_MESSAGE.test(String(error.message ?? ''))) return true;
  const code = String(error.code ?? '');
  // PGRST301 = JWT expired/invalid: succeeds once the auth client refreshes.
  if (code === 'PGRST301') return true;
  // 23503 = foreign key violation. Each table's store pushes on its own, so a
  // child row (a checklist's items, a recipe's ingredients) can reach the
  // server before the parent written in the same tap. The parent lands a
  // moment later, so this is retried like a server error (capped by
  // writeErrorAction) instead of dropping every child at once.
  return code === FOREIGN_KEY_VIOLATION;
}

// Stuck-sync fix: a row the database itself fails on every time (a missing
// parent, a statement timeout) used to be retried forever and kept the
// "Syncing 1 pending change" banner up for good. It gets this many attempts
// (about a minute and a half with the backoff below), then it is dropped and
// reported like a permanent error. A server that is down, busy or wants a new
// sign-in says nothing about the row, so the change waits as long as it takes.
export const MAX_SERVER_ERROR_ATTEMPTS = 8;
const DATABASE_ERROR_CODE = /^[0-9A-Z]{5}$/;

export type WriteErrorAction = 'retry' | 'drop';

export function writeErrorAction(
  error: ServerError,
  status: number | undefined,
  context: { online: boolean; attempts: number },
): WriteErrorAction {
  if (!isTransientWriteError(error, status)) return 'drop';
  // No HTTP status means the request never got an answer.
  if (!context.online || !status) return 'retry';
  const aboutTheRow = DATABASE_ERROR_CODE.test(String(error.code ?? '')) && status !== 401 && status !== 503;
  return !aboutTheRow || context.attempts < MAX_SERVER_ERROR_ATTEMPTS ? 'retry' : 'drop';
}

/**
 * How long one attempt may take. A request that never answers would hold back
 * every later change of its row. Longer than the server works on a request
 * (its statement timeout is 8 s).
 */
export const WRITE_TIME_LIMIT_MS = 20_000;
const FIRST_RETRY_MS = 1000;
const LAST_RETRY_MS = 30_000;
const NO_ANSWER = 'The request timed out';
/** The server left the row as it was, without an error: this person may see it, not change it. */
const NOT_ALLOWED: ServerError = { message: 'This row may not be changed', code: '42501' };
const GONE: ServerError = { message: 'This row was removed or is no longer shared' };
const OVERTAKEN: ServerError = { message: 'Someone else changed this at the same time' };
export const WRONG_PERSON = 'This copy belongs to someone who is not signed in now';

/** Runs one attempt; past the limit it is aborted and fails like a dropped connection. */
async function withTimeLimit<R>(run: (signal: AbortSignal) => Promise<R>): Promise<R> {
  // AbortController and a timer, not AbortSignal.timeout, which React Native's AbortSignal lacks.
  const stop = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(NO_ANSWER));
      stop.abort();
    }, WRITE_TIME_LIMIT_MS);
  });
  try {
    return await Promise.race([run(stop.signal), limit]);
  } finally {
    clearTimeout(timer);
  }
}

const TIME_SHAPE = /^\d{4}-\d\d-\d\d[T ]\d\d:\d\d/;

/** Equal as the database sees it: a time in either notation, an object's keys in any order. */
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a === 'string' && typeof b === 'string') return TIME_SHAPE.test(a) && TIME_SHAPE.test(b) && Date.parse(a) === Date.parse(b);
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => same((a as Row)[k], (b as Row)[k]));
}

const isStamp = (field: string) => field === 'created_at' || field === 'updated_at';
const fieldsOf = (row: Row) => Object.keys(row).filter((field) => !isStamp(field));
const copyOf = (row: Row): Row => JSON.parse(JSON.stringify(row)) as Row;
const timeOf = (stamp: unknown) => Date.parse(String(stamp ?? '')) || 0;

/**
 * Whether an id was worked out from another row's (core deterministicId), not
 * drawn at random: a repeating to-do's next copy, its checklist and items, the
 * to-do of a dated list. Another device can make the very same row.
 */
export const isDerivedId = (id: string): boolean => /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
/** The rows a change writes go out side by side, so their server times differ by a little. */
const SAME_CHANGE_MS = 60_000;

/** An entry of Legend's waiting list: the value before (`p`) and after (`v`). `under` is ours, see RowWrites. */
interface Pending {
  p?: unknown;
  t?: unknown;
  v?: unknown;
  under?: unknown;
}
const waitingField = (value: unknown): Pending => ({ p: null, t: ['object', 'object'], v: value });

/** One change as Legend handed it over. */
interface Edit {
  /** The whole row as it was then. */
  row: Row;
  /** What the change was about. */
  fields: string[];
  /** The server took it, but another row came in before its answer: it waits for the read that says what the server has now, and never goes out again. */
  saved?: boolean;
}
const changesOf = (edits: Edit[]): Row => Object.fromEntries(edits.flatMap(({ row, fields }) => fields.map((field) => [field, row[field]])));

interface RowWrites {
  /** Not yet taken or refused by the server, oldest first. */
  waiting: Edit[];
  /** The row as it was last handed over: what the next change differs from. */
  latest?: Row;
  /**
   * For each waiting field, the values the server can hold without anyone else
   * having changed it: the one the change was made on (undefined for a new
   * row), then each one that went out and got no answer. Kept with Legend's
   * waiting list, so a restart does not forget what was sent.
   */
  under: Record<string, unknown[]>;
  /** The stamp of the server row the waiting changes lie on. Another one on screen: a row came in since. */
  base: unknown;
  /** Read the row before anything else is sent. */
  unsure: boolean;
  /** The server said it has this new row: read it, don't add it. */
  there: boolean;
  /** The stamp of the row while it is deleted, and the delete was from here. */
  tombstone?: unknown;
  /**
   * Tells Legend its changes are done with, once nothing waits: it forgets a
   * new row's waiting record with the first change of it that ends, and the
   * next server row to come in would then wipe the later ones.
   */
  done: (() => void)[];
  busy: boolean;
  /** Attempts without success, and those the server answered with an error, since the last good answer or new change. */
  tries: number;
  refusals: number;
  /** How often in a row the server's row was another one. The first time the changes go again at once. */
  conflicts: number;
  /** Ends the pause before the next attempt. */
  wake?: () => void;
  /** The server refused several changes sent as one: each now goes on its own. */
  single: boolean;
  /** What the last answer was about, for clearPending. */
  handled: Row[];
}

/** One of the client's requests. */
type Request = PromiseLike<unknown> & { abortSignal?: (signal: AbortSignal) => PromiseLike<unknown> };

export interface RowWriterOptions {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  store: () => any;
  /** The table's query builder. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  table: () => any;
  /** Legend's waiting changes of the store, by path ("id/title"). */
  pending: () => Record<string, Pending> | undefined;
  savePending: () => void;
  /** Whether the store's person is the one signed in now. */
  mine: () => Promise<boolean>;
  /** False once the device moved on to another person's stores. */
  active: () => boolean;
  isOnline: () => boolean;
  normalizeRow?: (row: Row) => Row;
  /** A change the server refused for good. */
  onRefused: (id: string, error: ServerError) => void;
}

export interface RowWriter {
  /** Legend's `create` and `update`. */
  push: (input: Row) => Promise<{ data: null; error: null }>;
  /** To be told of every server row that comes in by a pull or by realtime. */
  cameIn: (row: Row) => void;
  /** Legend's `onAfterSet`. */
  clearPending: () => void;
}

export function createRowWriter(options: RowWriterOptions): RowWriter {
  const { store, table, pending, mine, active } = options;
  const rows = new Map<string, RowWrites>();
  const normalize = options.normalizeRow ?? ((row: Row) => row);

  const onScreen = (id: string): Row | undefined => {
    const row: unknown = store().peek()?.[id];
    return row && typeof row === 'object' ? copyOf(row as Row) : undefined;
  };
  // Saved once for all rows that have news: a list of 200 new rows would write the whole list out for each.
  const once = (later: (run: () => void) => unknown) => {
    let due = false;
    return () => {
      if (due) return;
      due = true;
      later(() => {
        due = false;
        if (active()) options.savePending();
      });
    };
  };
  const saveNow = once(queueMicrotask);
  const saveSoon = once((run) => setTimeout(run, 100));

  /** The stamp of the last server row that came in. A new row on screen has none, so for it that is kept here. */
  const cameUnderNew = new Map<string, unknown>();
  const versionOf = (id: string) => stampOf(onScreen(id)) ?? cameUnderNew.get(id) ?? null;
  const cameIn: RowWriter['cameIn'] = (row) => {
    const shown = store().peek()?.[String(row.id)] as Row | undefined;
    if (shown && !shown.created_at) cameUnderNew.set(String(row.id), row.updated_at);
  };
  const namesOf = (id: string) => Object.keys(pending() ?? {}).filter((name) => name === id || name.startsWith(`${id}/`));

  /** Whether Legend holds a field of the row waiting: on its own, in part, or with the whole row. */
  const waitsIn = (id: string) => {
    const names = namesOf(id);
    return (field: string) => names.includes(id) || names.some((name) => `${name}/`.startsWith(`${id}/${field}/`));
  };

  /**
   * A delete made elsewhere came in under a waiting change, in a copy saved
   * before underWaiting (newer-rows) kept those out: Legend made the whole row
   * wait, with nothing before it, and the old row stayed on screen.
   */
  const underTombstone = (id: string): boolean => {
    const whole = pending()?.[id];
    return !!whole && whole.p == null && !!(whole.v as Row | null | undefined)?.created_at;
  };

  /** What a change is about: the fields Legend holds waiting, less those that say what they said before it. */
  const changedFields = (id: string, row: Row, last: Row | undefined, waiting: Row): string[] => {
    // After a restart nothing tells the change from the rest of the row, and the row was deleted elsewhere.
    if (!last && underTombstone(id)) return [];
    const waits = waitsIn(id);
    const was = pending()?.[id]?.p;
    // A new row is all change, whatever Legend found on the server since.
    const before = last ?? (row.created_at && was && typeof was === 'object' ? (was as Row) : undefined);
    // Back to what it said before a housemate's change that came in since is a change too.
    const undoesTheirs = (field: string) => {
      const entry = last && !(field in waiting) ? pending()?.[`${id}/${field}`] : undefined;
      return !!entry && !same(entry.p ?? null, row[field] ?? null);
    };
    return fieldsOf(row).filter((field) => waits(field) && (!(before && same(before[field], row[field])) || undoesTheirs(field)));
  };

  /** What `under` starts with, from Legend's waiting list. Nothing when that can't tell. */
  const valuesUnder = (id: string, field: string, isNew: boolean): unknown[] | undefined => {
    const list = pending() ?? {};
    const [entry, whole] = [list[`${id}/${field}`], list[id]];
    const kept = entry?.under ?? (whole?.under as RowWrites['under'] | undefined)?.[field];
    // Saved as JSON, the undefined of a new row comes back as null, which a server row can hold.
    if (Array.isArray(kept)) return isNew ? [undefined, ...(kept as unknown[]).slice(1)] : (kept as unknown[]);
    if (isNew) return [undefined];
    if (entry) return [entry.p];
    return whole?.p && typeof whole.p === 'object' ? [(whole.p as Row)[field]] : undefined;
  };

  const push: RowWriter['push'] = (input) =>
    new Promise((resolve) => {
      const id = String(input.id);
      let row = rows.get(id);
      if (!row) {
        row = { waiting: [], under: {}, base: null, unsure: underTombstone(id), there: false, done: [], busy: false, tries: 0, refusals: 0, conflicts: 0, single: false, handled: [] };
        rows.set(id, row);
      }
      const copy = copyOf(input);
      const fields = changedFields(id, copy, row.waiting.length ? row.latest : undefined, changesOf(row.waiting));
      const twin = !copy.created_at && isDerivedId(id) && !row.waiting.length && !pending()?.[id]?.under;
      if (!row.waiting.length) row.base = stampOf(onScreen(id));
      for (const field of fields) {
        if (row.under[field]) continue;
        const values = valuesUnder(id, field, !copy.created_at);
        if (values) row.under[field] = values;
        // From before a restart: sent already, or another value came in under it since (Legend's `p`).
        const entry = pending()?.[`${id}/${field}`];
        if (values && (values.length > 1 || (entry && !same(values[0] ?? null, entry.p ?? null)))) row.unsure = true;
        // Nobody makes a deleted row: that is an Undo from right after.
        if (values && twin) values.push(field === 'deleted' ? false : copy[field]);
      }
      // Nothing for Legend to write back: the row on screen is already right (lay).
      row.done.push(() => resolve({ data: null, error: null }));
      row.waiting.push({ row: copy, fields });
      row.latest = copy;
      if (twin) {
        hold(id, row);
        saveNow();
      }
      row.tries = row.refusals = row.conflicts = 0;
      row.wake?.();
      if (!row.busy) void flush(id, row);
    });

  /** Whether a waiting value is back at what it was made on, and never went out: nothing to say. */
  const unchanged = (row: RowWrites, field: string, value: unknown) => row.under[field]?.length === 1 && same(row.under[field][0], value);

  /**
   * What becomes of a waiting value, now that the server's row turned out to be
   * `found`. `newest` is false for a value that a later change here replaces.
   */
  const fateOf = (row: RowWrites, field: string, value: unknown, found: Row, newest: boolean): 'send' | 'over' | 'lost' => {
    const under = row.under[field] ?? [];
    const sent = under.slice(1);
    // It says so already, unless a request that is still on its way can change that.
    if (same(value, found[field])) return found.updated_at === row.base && sent.some((one) => !same(one, value)) ? 'send' : 'over';
    if (unchanged(row, field, value)) return 'over';
    if (!(newest ? sent.slice(-1) : sent).some((one) => same(one, value))) return 'send';
    // It may have been on the server already, so only over a value from before
    // it. "Deleted" is no such value by itself: only the delete sent from here.
    const known = field === 'deleted' && found.deleted ? sent : under;
    return known.some((before) => same(before, found[field])) ? 'send' : 'lost';
  };

  /** Notes what goes out, for the case that no answer comes. Returns the way back, for an answer that says it was not taken. */
  const note = (id: string, row: RowWrites, sent: Row): (() => void) => {
    const added = fieldsOf(sent)
      .map((field) => [row.under[field], sent[field]] as const)
      .filter(([under, value]) => under && (under.length === 1 || !same(under[under.length - 1], value)));
    if (!added.length) return () => {};
    for (const [under, value] of added) under.push(value);
    hold(id, row);
    saveNow();
    // A new row that is there already came from an attempt sent earlier, noted or not.
    return () => added.forEach(([under]) => (under[0] !== undefined || under.length > 2) && under.pop());
  };

  const flush = async (id: string, row: RowWrites): Promise<void> => {
    row.busy = true;
    // Another person's stores took over: what waits stays in this person's
    // copy until they are back, so its changes are never called done here.
    while ((row.waiting.length || row.unsure) && active()) {
      const went = await attempt(id, row);
      saveSoon();
      if (!went) await pause(row);
    }
    row.busy = false;
  };

  const pause = (row: RowWrites): Promise<void> =>
    new Promise((resolve) => {
      const go = () => {
        clearTimeout(timer);
        row.wake = undefined;
        resolve();
      };
      const timer = setTimeout(go, Math.min(FIRST_RETRY_MS * 2 ** (row.tries - 1), LAST_RETRY_MS));
      row.wake = go;
    });

  /** One request, and a read when the server's row turned out to be another one. False when it has to go again after a pause. */
  const attempt = async (id: string, row: RowWrites): Promise<boolean> => {
    // What this device showed when the last request left.
    let left = onScreen(id);
    let version = versionOf(id);
    let asked = row.single ? row.waiting.slice(0, 1) : [...row.waiting];
    const took = asked;
    const stamp = stampOf(left);
    const adds = took.length > 0 && ![left, ...took.map((edit) => edit.row)].some((one) => one?.created_at);
    const look = row.there || (adds ? version !== null : row.unsure || !stamp || stamp !== row.base);
    const changes = Object.entries(changesOf(took)).filter(([field, value]) => !unchanged(row, field, value));
    if (!look && !changes.length) {
      settle(id, row, took);
      return true;
    }
    const sent: Row | undefined = look ? undefined : adds ? { ...took[took.length - 1].row, updated_at: null } : Object.fromEntries(changes);
    let answer: Answer | undefined;
    let found: Row | null | undefined;
    try {
      await withTimeLimit(async (signal) => {
        const ask = async (request: Request): Promise<Answer> => {
          const got = (await (request.abortSignal ? request.abortSignal(signal) : request)) as Answer;
          if (signal.aborted) throw new Error(NO_ANSWER);
          return got;
        };
        // Another person's session must not send this one's unsent change (HOUP-1084).
        if (!(await mine())) throw new Error(WRONG_PERSON);
        if (sent) {
          // Offline, a request never leaves.
          const forget = options.isOnline() ? note(id, row, sent) : () => {};
          const got = await ask(
            adds
              ? table().upsert(sent, { onConflict: 'id', ignoreDuplicates: true }).select()
              : table().update(sent).eq('id', id).eq('updated_at', stamp).select(),
          );
          if (!got.error || (got.status && got.status < 500)) forget();
          // Refused because the session changed under it: not this change's fault, so it stays.
          if (got.error && !(await mine())) throw new Error(WRONG_PERSON);
          answer = got;
          if (got.error || got.data?.length) return;
          row.there = adds;
        }
        left = onScreen(id);
        version = versionOf(id);
        asked = [...row.waiting];
        const read = await ask(table().select().eq('id', id).limit(1));
        if (read.error) throw new Error(String(read.error.message ?? read.error));
        found = read.data?.[0] ?? null;
        // Signed out, a read finds nothing: that says nothing about the row.
        if (!found && !(await mine())) throw new Error(WRONG_PERSON);
      });
    } catch {
      found = undefined;
      if (!answer?.error) answer = undefined;
    }
    const error = answer?.error;
    if (error && writeErrorAction(error, answer?.status, { online: options.isOnline(), attempts: row.refusals + 1 }) === 'drop') {
      refuse(id, row, took, error);
      return true;
    }
    if (!error && found === undefined && answer?.data?.length) {
      row.unsure = overtaken(id, version, answer.data[0]);
      return accept(id, row, took, left, answer.data[0]);
    }
    if (found === undefined) {
      row.tries++;
      if (answer?.status) row.refusals++;
      // A change made meanwhile does not wait for the pause of the one that failed.
      return !!sent && !row.single && row.waiting.length > took.length;
    }
    if (!found) {
      gone(id, row);
      return true;
    }
    if (sent && !adds && found.updated_at === stamp) {
      refuse(id, row, took, NOT_ALLOWED);
      return true;
    }
    row.unsure = overtaken(id, version, found);
    return meet(id, row, left, found, asked, adds);
  };

  /** Whether another server row came in since a request left (`then`), so its answer can be the older of the two. */
  const overtaken = (id: string, then: unknown, got: Row): boolean => {
    const now = versionOf(id);
    return now !== then && now !== stampOf(got);
  };

  /** Per waiting field, whether the server took its last change. */
  const savedFields = (row: RowWrites) => new Map(row.waiting.flatMap((edit) => edit.fields.map((field) => [field, !!edit.saved] as const)));

  /** The server took the changes. */
  const accept = (id: string, row: RowWrites, took: Edit[], left: Row | undefined, saved: Row): boolean => {
    row.tries = row.refusals = row.conflicts = 0;
    row.tombstone = saved.deleted && (changesOf(took).deleted || row.tombstone) ? saved.updated_at : undefined;
    if (!row.unsure) {
      settle(id, row, took, left, saved);
      lieOn(id, row, saved);
      lay(id, row, left, saved);
      return true;
    }
    // Which of the two rows is on the server now, only a read tells. The
    // changes wait for it as sent ones do, so an app start in between reads too.
    for (const [field, value] of Object.entries(changesOf(took))) {
      const under = row.under[field];
      if (under && !(under.length > 1 && same(under[under.length - 1], value))) under.push(value);
    }
    for (const edit of took) edit.saved = true;
    if (!stampOf(left)) {
      // Once a new row has its stamp it is never added again. As a new one it no longer waits, only its fields do.
      delete pending()?.[id];
      lay(id, row, left, saved);
    }
    hold(id, row);
    return true;
  };

  /**
   * Whether a row that turned out to be deleted was deleted before this one was
   * made: a to-do reopened and finished again. The delete was this device's
   * own, or the row that this one was made from (`updated_at` of a new row, see
   * writeRows) was saved with it or after it. A row added after that one was
   * read comes from the same change as this one, so its delete is newer.
   */
  const madeAgain = (row: RowWrites, found: Row): boolean => {
    if (stampOf(found) === row.tombstone) return true;
    const from = timeOf(row.waiting[0]?.row.updated_at);
    return from >= timeOf(found.created_at) && from >= timeOf(found.updated_at) - SAME_CHANGE_MS;
  };

  /** Whether the server's row holds something this device never gave it. */
  const isTheirs = (row: RowWrites, found: Row): boolean =>
    Object.entries(row.under).some(([field, values]) => field !== 'deleted' && !values.some((value) => same(value, found[field])));

  /** The server's row is not the one these changes were made on: keep those that still go over it. */
  const meet = (id: string, row: RowWrites, left: Row | undefined, found: Row, asked: Edit[], adds: boolean): boolean => {
    row.refusals = 0;
    row.tries = row.conflicts++;
    if (row.unsure) return !row.tries;
    row.there = false;
    const waits = changesOf(row.waiting);
    const saved = savedFields(row);
    const twin = adds && isDerivedId(id);
    // Made again: all of it is a change to the deleted row.
    if (twin && found.deleted && !waits.deleted && madeAgain(row, found)) row.under = Object.fromEntries(Object.keys(waits).map((field) => [field, [found[field]]]));
    // An Undo takes back what was made here, not what someone else made or changed.
    const leave = twin && !!waits.deleted && isTheirs(row, found);
    row.tombstone = found.deleted && (waits.deleted || (!adds && row.tombstone)) ? found.updated_at : undefined;
    const fates = Object.keys(waits).map((field) => [field, saved.get(field) || (leave && field === 'deleted') ? 'over' : fateOf(row, field, waits[field], found, true)] as const);
    // Not lost: a field Legend forgot was seen on the server, and what a new row was first sent with was saved with it.
    const waiting = waitsIn(id);
    const lost = fates.some(([field, fate]) => fate === 'lost' && waiting(field) && (!adds || row.under[field].length > 2));
    // What the server has, or had, of a later change ends the wait of the
    // earlier ones too. A change made since the read left was made on what it brings.
    const toSend = new Set(fates.filter(([, fate]) => fate === 'send').map(([field]) => field));
    for (const edit of [...asked].reverse()) {
      for (const field of edit.fields) {
        if (!same(edit.row[field], waits[field]) && fateOf(row, field, edit.row[field], found, false) !== 'send') toSend.delete(field);
      }
      edit.fields = edit.fields.filter((field) => toSend.has(field));
    }
    settle(id, row, row.waiting.filter((edit) => !edit.fields.length), left, found);
    lieOn(id, row, found);
    if (found.deleted && !row.waiting.length && !onScreen(id)?.deleted) remove(id);
    else lay(id, row, left, found);
    if (lost) options.onRefused(id, OVERTAKEN);
    return !row.waiting.length || row.conflicts <= 1;
  };

  /** Deleted for good, or hidden from this person since. */
  const gone = (id: string, row: RowWrites): void => {
    const waits = changesOf(row.waiting);
    const saved = savedFields(row);
    const lost = !waits.deleted && Object.keys(waits).some((field) => !saved.get(field) && !unchanged(row, field, waits[field]));
    row.unsure = row.there = false;
    settle(id, row, [...row.waiting]);
    remove(id);
    if (lost) options.onRefused(id, GONE);
  };

  const remove = (id: string): void => {
    cameUnderNew.delete(id);
    if (onScreen(id)) onChangeRemote(() => store()[id].delete());
  };

  const refuse = (id: string, row: RowWrites, took: Edit[], error: ServerError): void => {
    row.tries = row.refusals = row.conflicts = 0;
    if (took.length === 1) {
      settle(id, row, took);
      options.onRefused(id, error);
    }
    row.single = row.waiting.length > 0;
  };

  const settle = (id: string, row: RowWrites, took: Edit[], ...seen: (Row | undefined)[]): void => {
    row.waiting = row.waiting.filter((edit) => !took.includes(edit));
    row.single &&= row.waiting.length > 0;
    const waits = changesOf(row.waiting);
    row.under = Object.fromEntries(Object.entries(row.under).filter(([field]) => field in waits));
    row.handled = [...took.map((edit) => edit.row), ...seen, onScreen(id)].filter((one): one is Row => !!one);
    release(id, row);
    if (row.waiting.length) hold(id, row);
    else for (const done of row.done.splice(0)) done();
  };

  /** Has Legend hold on to what still waits, for a restart. */
  const hold = (id: string, row: RowWrites): void => {
    const list = pending();
    if (!list) return;
    const held = waitsIn(id);
    const waits = changesOf(row.waiting);
    for (const field of Object.keys(waits)) {
      if (!held(field)) list[`${id}/${field}`] = waitingField(waits[field]);
      const entry = list[`${id}/${field}`];
      if (entry) entry.under = row.under[field];
    }
    if (list[id]) list[id].under = row.under;
  };

  /** What still waits lies on this server row now. A request made on an earlier one can no longer be taken. */
  const lieOn = (id: string, row: RowWrites, server: Row): void => {
    if (row.base === server.updated_at) return;
    row.base = server.updated_at;
    row.under = Object.fromEntries(Object.keys(changesOf(row.waiting)).map((field) => [field, [server[field]]]));
    hold(id, row);
  };

  /** Puts a server row on screen, under what waits and what changed on screen since `then`. */
  const lay = (id: string, row: RowWrites, then: Row | undefined, found: Row): void => {
    cameUnderNew.delete(id);
    const now = onScreen(id);
    const waits = changesOf(row.waiting);
    const server = normalize(copyOf(found));
    if (!now) {
      if (found.deleted && !row.waiting.length) return;
      onChangeRemote(() => store()[id].set({ ...server, ...waits }));
      hold(id, row);
      return;
    }
    const theirs = ([field, value]: [string, unknown]) =>
      // The stamp to the letter: the next change is sent with it.
      isStamp(field) ? now[field] !== value : !same(now[field], value) && !(field in waits) && (!then || same(now[field], then[field]));
    const patch = Object.fromEntries(Object.entries(server).filter(theirs));
    if (!Object.keys(patch).length) return;
    // Legend lays what it holds waiting over the next server row.
    const list = pending() ?? {};
    for (const field of Object.keys(patch)) delete list[`${id}/${field}`];
    const whole = list[id]?.v;
    if (whole && typeof whole === 'object') Object.assign(whole, patch);
    onChangeRemote(() => store()[id].assign(patch));
  };

  /**
   * Takes what was handled off Legend's waiting list, down to the changes that
   * still wait. Legend forgets only what it finds under the name it gave out,
   * and not before the whole set is done. What stays on the list shows
   * "Syncing 1" until a reload, and hides the same field of the next server
   * row. A value that was not handled is a change still to be handed over.
   */
  const release = (id: string, row: RowWrites): void => {
    const list = pending() ?? {};
    const waits = changesOf(row.waiting);
    const keep = (field: string, value: unknown, path: string[] = []) =>
      field in waits || !row.handled.some((h) => same(value, path.reduce<unknown>((at, key) => (at as Row | null | undefined)?.[key], h[field])));
    for (const name of namesOf(id)) {
      const [, field, ...path] = name.split('/');
      if (field && keep(field, list[name].v, path)) continue;
      const whole = list[name].v as Row | null | undefined;
      delete list[name];
      if (field || !whole || typeof whole !== 'object') continue;
      for (const left of fieldsOf(whole).filter((f) => keep(f, whole[f]))) list[`${id}/${left}`] = waitingField(whole[left]);
    }
  };

  const clearPending = (): void => {
    // The person changed: the list now on this device is not this store's.
    if (!active()) return;
    for (const [id, row] of rows) {
      // Legend cleared what this write was about, also where the same value waits again.
      if (row.waiting.length) hold(id, row);
      else if (row.handled.length) release(id, row);
    }
    options.savePending();
  };

  return { push, cameIn, clearPending };
}
