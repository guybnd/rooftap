// An answer that left earlier never wins over a row that came in meanwhile.
//
// A pull can take seconds, and it brings each row as it was when the server
// read it. A row this device saved, or heard about by realtime, since the pull
// left is newer, but Legend takes whatever a pull brings: the older copy came
// back on screen, a delete undone here removed the row again, and it stayed
// like that until the daily full pull.
//
// So whoever asks for rows notes first which version of each row the store
// holds, and with the answer looks which of them are still the same.

type Row = Record<string, unknown>;

const isRow = (value: unknown): value is Row => !!value && typeof value === 'object';
const inStore = (rows: unknown): Row => (isRow(rows) ? rows : {});
/**
 * The time stamp that tells one version of a row from another. Null for a row
 * the server never answered with: a new one may carry the time of the row it
 * was made from (writeRows), which says nothing about itself.
 */
export const stampOf = (row: Row | undefined): unknown => (row?.created_at && row.updated_at) || null;
const timeOf = (row: Row) => Date.parse(String(stampOf(row) ?? '')) || 0;
/** By time, then by the digits after the millisecond, which Date drops. */
const isNewer = (a: Row, b: Row) => timeOf(a) > timeOf(b) || (timeOf(a) === timeOf(b) && String(stampOf(a)) > String(stampOf(b)));

/** The version (time stamp) of every row a store holds. */
export type RowVersions = ReadonlyMap<string, unknown>;

export function rowVersions(rows: unknown): RowVersions {
  return new Map(Object.entries(inStore(rows)).flatMap(([id, row]) => (isRow(row) ? [[id, stampOf(row)] as const] : [])));
}

/** Whether the store still holds the version of a row it held then. */
export function sameVersion(id: string, then: RowVersions, rows: unknown): boolean {
  const now = inStore(rows)[id];
  return isRow(now) && then.has(id) && then.get(id) === stampOf(now);
}

interface Waiting {
  p?: unknown;
  v?: unknown;
  under?: unknown;
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Writes `valueOf` each waiting field into a row that Legend is about to take.
 * Legend takes a change for settled once a row says the same, so where a
 * change has to go on waiting the field is emptied: Legend lays the change
 * over it either way.
 */
function eachWaiting(id: string, row: Row, pending: Record<string, Waiting>, valueOf: (entry: Waiting, value: unknown) => unknown): Row {
  const copy = JSON.parse(JSON.stringify(row)) as Row;
  for (const [name, entry] of Object.entries(pending)) {
    const [at, ...path] = name.split('/');
    if (at !== id || !path.length) continue;
    const last = path.pop()!;
    const parent = path.reduce<unknown>((value, key) => (isRow(value) ? value[key] : undefined), copy);
    if (isRow(parent)) parent[last] = valueOf(entry, parent[last]);
  }
  return copy;
}

/** A row on screen as the server knows it: without what waits. */
function withoutWaiting(id: string, row: Row, pending: Record<string, Waiting>): Row {
  const copy = eachWaiting(id, row, pending, ({ p, v }) => (same(p, v) ? null : p));
  // A new row: all of it waits.
  if (!row.created_at) delete copy.updated_at;
  // Not a tombstone while something waits: see underWaiting.
  if (copy.deleted) copy.deleted = null;
  return copy;
}

/**
 * A server row that says what a waiting change says. An earlier value that went
 * out without an answer can still land (see row-writes), so the change has to
 * go on waiting.
 */
const withUnanswered = (row: Row, pending: Record<string, Waiting>): Row =>
  eachWaiting(String(row.id), row, pending, ({ v, under }, value) => (Array.isArray(under) && under.length > 1 && same(v, value) ? null : value));

/**
 * A row that comes in by realtime. A delete is not for Legend to take while a
 * change of the row waits: it would make the whole row wait and forget what the
 * change was about. The row stays, with its new version, and the change's own
 * request finds the delete.
 */
export function underWaiting(row: Row, pending: Record<string, Waiting> = {}): Row {
  const id = String(row.id);
  if (!Object.keys(pending).some((name) => name.split('/')[0] === id)) return row;
  return withUnanswered(row.deleted ? { ...row, deleted: null } : row, pending);
}

/**
 * What a pull may bring into the store. `then` is what the store held when the
 * pull left, `rows` what it holds now. A `full` pull replaces the whole store,
 * so the newer rows, and those with changes still to send, are put among its
 * answer.
 */
export function keepNewerRows<T extends { id: string }>(
  answer: T[],
  { then, rows, pending = {}, full }: { then: RowVersions; rows: unknown; pending?: Record<string, Waiting>; full: boolean },
): T[] {
  const mine = new Set<string>();
  const waiting = new Set(Object.keys(pending).map((name) => name.split('/')[0]));
  const kept = answer.filter((pulled) => {
    const now = inStore(rows)[pulled.id];
    // Removed since the pull left, and the pull has it as it was before that.
    if (!isRow(now)) return !then.has(pulled.id) || then.get(pulled.id) !== stampOf(pulled as Row);
    // What became of a row with a waiting change is for that change to find
    // out: its request reads the row. Legend would drop the change here.
    if ((pulled as Row).deleted && waiting.has(pulled.id)) return false;
    if (sameVersion(pulled.id, then, rows) || isNewer(pulled as Row, now)) return true;
    mine.add(pulled.id);
    return false;
  }).map((row) => (waiting.has(row.id) ? (withUnanswered(row as Row, pending) as T) : row));
  if (!full) return kept;
  const pulled = new Set(answer.map((row) => row.id));
  for (const [id, row] of Object.entries(inStore(rows))) {
    // Deleted here already: a full pull brings no tombstones.
    if (!isRow(row) || !row.id || (row.deleted && !waiting.has(id))) continue;
    if (mine.has(id) || (!pulled.has(id) && (waiting.has(id) || !row.created_at || !sameVersion(id, then, rows)))) kept.push(withoutWaiting(id, row, pending) as T);
  }
  return kept;
}
