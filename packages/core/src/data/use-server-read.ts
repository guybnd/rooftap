'use client';

// One way for a page to read from the server what no synced store holds (the
// Documents page's folders, links and legacy files, Groceries' aisles and item
// library). A page used to keep such reads in its own state and start them
// after it drew, so a first open drew once without them and again, rows and
// all, when they landed (HOUP-1042: Documents redrew and jumped ~1 s after it
// opened). Here each read:
// - starts from its last result: kept in memory for this run of the app, and
//   on this device (`keep`) for the first open after a cold start;
// - keeps the old object when the server answers with the same data, so
//   nothing that reads it draws again;
// - reads again only when the page asks (`refresh`), its scope or variant
//   changes, or its rows name something the answer lacks (`missing`), never
//   because a store or a render changed.
// page-reads.test.ts fails a page that hand-rolls a server load into its state.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useReadForMissing } from './use-read-for-missing';
import { clearKeptAnswers, keepingFor } from './kept-reads';
import { onServerBack } from './reach';
import { readLocalPref, readLocalPrefJson, removeLocalPref, writeLocalPref, writeLocalPrefJson } from '../local-prefs';

export interface ServerReadOptions {
  /** Keep the last result on this device too, so the first open after a cold start draws it. */
  keep?: boolean;
  /**
   * What else picks the result (a module switched on or off). A different
   * variant is a different read with its own last result.
   */
  variant?: string;
  /** Called when a read the page did not await fails (offline): the last result stays. */
  onError?: (error: unknown) => void;
  /** Called each time a read lands, an equal answer too (a page drops its own edits then). */
  onLand?: () => void;
  /**
   * What to draw before any answer, for a reader with no loading state of its
   * own (empty lists): data is never null, `loading` is always false, and an
   * answer equal to it keeps it and draws nothing.
   */
  empty?: unknown;
  /**
   * What the page's live rows name that an answer lacks (missingNames): a new
   * value reads again, once.
   */
  missing?: (data: unknown) => string;
}

export interface ServerRead<T> {
  /** The last result: this run's, this device's (`keep`), or null before any. */
  data: T | null;
  /** True until a result is there to draw (kept or read), also while there is no scope yet; false once a first read failed. */
  loading: boolean;
  /** Reads again; resolves once the result is in, rejects when the read fails. */
  refresh: () => Promise<void>;
  /** Changes the result here at once (an edit the server is still saving). The next read replaces it. */
  update: (change: (current: T) => T) => void;
}

interface Entry {
  data: unknown;
  /** The JSON of `data`, so an equal answer keeps the old object. */
  json: string;
}

const lastReads = new Map<string, Entry>();

/** Forgets every last result held in memory (tests). */
export function clearServerReadsForTests(): void {
  lastReads.clear();
}

/** Keeps an answer on this device, and notes its key so a sign-out can remove it. */
function keepOnDevice(key: string, json: string): void {
  const kept = readLocalPrefJson<string[]>('reads.kept') ?? [];
  if (!kept.includes(key)) writeLocalPrefJson('reads.kept', [...kept, key]);
  writeLocalPref('reads.last', json, key);
}

/**
 * Forgets every last result, in memory and on this device. Each app calls it
 * on sign-out, so a shared browser or phone keeps no one's file names, cost
 * lines or reminders.
 */
export function clearServerReads(): void {
  lastReads.clear();
  clearKeptAnswers();
  for (const key of readLocalPrefJson<string[]>('reads.kept') ?? []) removeLocalPref('reads.last', key);
  removeLocalPref('reads.kept');
}

interface ReadState {
  key: string | null;
  entry: Entry | null;
  failed?: boolean;
}

/** What a render shows for `key`: the state once it caught up with the key, else the derived start. */
function shownFor(state: ReadState, derived: ReadState, key: string): Entry | null {
  if (state.key === key) return state.entry;
  return derived.key === key ? derived.entry : null;
}

function keyOf(name: string, scope: string, variant: string | undefined): string {
  return variant ? `${name}:${scope}:${variant}` : `${name}:${scope}`;
}

function initialEntry(key: string, keep: boolean, empty: unknown): Entry | null {
  const held = lastReads.get(key);
  if (held) return held;
  const json = keep ? readLocalPref('reads.last', key) : null;
  if (json == null) return empty === undefined ? null : { data: empty, json: JSON.stringify(empty) };
  try {
    const entry = { data: JSON.parse(json) as unknown, json };
    lastReads.set(key, entry);
    return entry;
  } catch {
    return null;
  }
}

/**
 * A page's server read that starts from its last result and draws again only
 * when the answer changes.
 *
 * - `name`: the read, unique across the app (`documents.page`).
 * - `scope`: whose data it is: the household, plus the person when the answer
 *   holds anything private to them. Null waits (no household yet).
 * - `read`: does the read. It may be a fresh closure on each render; the
 *   latest one runs.
 */
export function useServerRead<T>(
  name: string,
  scope: string | null | undefined,
  read: () => Promise<T>,
  options: ServerReadOptions = {}
): ServerRead<T> {
  const { keep = false, variant, empty } = options;
  const key = scope ? keyOf(name, scope, variant) : null;
  const readRef = useRef(read);
  readRef.current = read;
  const onErrorRef = useRef(options.onError);
  onErrorRef.current = options.onError;
  const onLandRef = useRef(options.onLand);
  onLandRef.current = options.onLand;

  const [state, setState] = useState<ReadState>(() => ({
    key,
    entry: key ? initialEntry(key, keep, empty) : null,
  }));
  // A new scope or variant starts from its own last result, in this same
  // render, with no extra commit: the state catches up when its read lands.
  const derived = useMemo<ReadState>(() => ({ key, entry: key ? initialEntry(key, keep, empty) : null }), [key, keep, empty]);
  const current = state.key === key ? state : derived;
  const stateRef = useRef(state);
  stateRef.current = state;
  const derivedRef = useRef(derived);
  derivedRef.current = derived;

  // Each read's number: a read that a newer one overtook drops its answer.
  const seq = useRef(0);
  /** The key whose first read this mount has settled: landed, or failed (what the rows name may then ask again). */
  const settled = useRef<string | null>(null);
  const run = useCallback(async () => {
    if (!key) return;
    const mine = ++seq.current;
    const mayKeep = keepingFor();
    const data = await readRef.current();
    if (mine !== seq.current) return;
    settled.current = key;
    const json = JSON.stringify(data) ?? 'null';
    // The answer on screen (or the last one held): the same answer keeps it.
    const shown = shownFor(stateRef.current, derivedRef.current, key);
    const held = shown && shown.json === json ? shown : lastReads.get(key);
    if (held && held.json === json) {
      if (mayKeep()) lastReads.set(key, held);
      // The same answer: keep the old object, so nothing draws again. A page
      // edit (`update`) since then is replaced by what the server holds.
      setState((s) => (!s.failed && shownFor(s, derivedRef.current, key) === held ? s : { key, entry: held }));
      onLandRef.current?.();
      return;
    }
    const entry = { data, json };
    // Asked for before a sign-out: shown at most, never held for the next person.
    if (mayKeep()) {
      lastReads.set(key, entry);
      if (keep) keepOnDevice(key, json);
    }
    setState({ key, entry });
    onLandRef.current?.();
  }, [key, keep]);

  useEffect(() => {
    run().catch((e) => {
      if (key) settled.current = key;
      // Offline with nothing kept: stop waiting, so the page can say what it has.
      if (key) setState((s) => ({ key, entry: shownFor(s, derivedRef.current, key), failed: true }));
      onErrorRef.current?.(e);
    });
  }, [run, key]);

  // A read that failed runs again once the server is back in reach.
  const failed = !!state.failed && state.key === key;
  useEffect(() => {
    if (!failed) return;
    return onServerBack(() => void run().catch((e) => onErrorRef.current?.(e)));
  }, [failed, run]);

  const update = useCallback(
    (change: (current: T) => T) => {
      setState((prev) => {
        const shown = key ? shownFor(prev, derivedRef.current, key) : null;
        if (!shown) return prev;
        const data = change(shown.data as T);
        // Not stored as the last read: an edit the server refuses must not outlive this page.
        return { key, entry: { data, json: '' } };
      });
    },
    [key]
  );

  const entry = current.entry;
  const { missing } = options;
  useReadForMissing(
    useMemo(() => (entry && missing ? missing(entry.data) : ''), [entry, missing]),
    () => settled.current === key,
    () => run().catch((e) => onErrorRef.current?.(e))
  );
  return { data: (entry?.data as T | undefined) ?? null, loading: empty === undefined && !entry && !current.failed, refresh: run, update };
}
