'use client';

// One way for a settings panel to load a value from the server, show a change
// at once and save it. Every panel used to keep its own copy of this: load
// into state, remember the value from before, put that back when the save is
// refused. Putting a whole value back also dropped a second change made while
// the first was on its way, and two saves could land in the wrong order. Here:
// - a change shows at once and its save waits for the one before it, so the
//   server gets them in the order the person made them;
// - each answer from the server becomes the value, with the changes still on
//   their way drawn on top of it;
// - a refused change takes back only itself and says why.
// The web app's settings-panels.test.ts fails a panel that hand-rolls this again.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { appToast } from '../app-toast';
import { errorText } from '../error-text';

export const SAVE_REFUSED = 'Could not save that.';

export interface ServerSettingOptions {
  /** False loads nothing yet (a server from before this setting). Default true. */
  enabled?: boolean;
  /** Which value this is (a month): a new key loads again, and an answer for the old one is dropped. */
  key?: string;
  /** What a failed load leaves: the last value (default) or nothing. */
  onLoadError?: 'keep' | 'clear';
}

export interface ServerChangeOptions {
  /** Runs once the server took the change. */
  done?: () => void;
  /** Runs once the change was refused and taken back. */
  refused?: () => void;
  /** Names this work in `busy` while it is on its way. */
  what?: string;
  /** What to say when the refusal has no message of its own. */
  failed?: string;
  /** Where a refusal shows: a toast (default), or `error` for the panel to draw. */
  show?: 'toast' | 'inline';
}

export interface ServerWorkOptions {
  /** Names this work in `busy`. Default 'work'. */
  what?: string;
  /** What to say when the failure has no message of its own. */
  failed: string;
  /** Where a failure shows: a toast (default), or `error` for the panel to draw next to the form. */
  show?: 'toast' | 'inline';
}

export interface ServerWork {
  /** The named work that is running, or null. */
  busy: string | null;
  /** The message of the last inline failure. */
  error: string | null;
  setError: (message: string | null) => void;
  /** Runs work that shows nothing until it is done (connect, disconnect). True when it worked. */
  run: (work: () => Promise<unknown>, options: ServerWorkOptions) => Promise<boolean>;
}

const now = <T>(work: () => Promise<T>) => work();

/** Buttons that ask the server for something: what is running, and what to say when it fails. */
export function useServerWork(start: <T>(work: () => Promise<T>) => Promise<T> = now): ServerWork {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = useCallback<ServerWork['run']>(
    async (work, { what = 'work', failed, show = 'toast' }) => {
      setBusy(what);
      setError(null);
      try {
        await start(work);
        return true;
      } catch (err) {
        const message = errorText(err, failed);
        if (show === 'inline') setError(message);
        else appToast.error(message);
        return false;
      } finally {
        setBusy(null);
      }
    },
    [start],
  );
  return useMemo(() => ({ busy, error, setError, run }), [busy, error, run]);
}

export interface ServerSetting<S> extends ServerWork {
  /** The value with every change still on its way, or null before the first answer. */
  value: S | null;
  /** The server says this person or this server has no such setting (403 or 404). */
  hidden: boolean;
  /** The last load failed. */
  failed: boolean;
  /** Loads the value again; resolves once it is in (or failed). */
  reload: () => Promise<void>;
  /** Puts an answer from other work in place. */
  replace: (next: S | ((current: S) => S)) => void;
  /**
   * Shows a change now and saves it after the ones before it. `save` gets the
   * value as it will be, and answers the server's new value (or nothing, when
   * the server answers without one).
   */
  change: (apply: (current: S) => S, save: (next: S) => Promise<S | void>, options?: ServerChangeOptions) => Promise<boolean>;
}

export function useServerSetting<S>(load: () => Promise<S>, options: ServerSettingOptions = {}): ServerSetting<S> {
  const { enabled = true, key = '', onLoadError = 'keep' } = options;
  const [value, setValue] = useState<S | null>(null);
  const [hidden, setHidden] = useState(false);
  const [failed, setFailed] = useState(false);

  // The server's last answer, and the changes it has not answered yet.
  const answered = useRef<S | null>(null);
  const waiting = useRef<{ of: string; apply: (current: S) => S }[]>([]);
  // The end of the line of saves. It never rejects.
  const line = useRef<Promise<unknown>>(Promise.resolve());
  // Counts saves taken, loads started and the newest load taken, so an answer
  // from before a save, or from before a newer load, can't undo either.
  const taken = useRef(0);
  const loads = useRef(0);
  const loaded = useRef(0);
  // The value on screen: a save made for another one (last month) must not land on it.
  const shown = useRef(key);
  // The one the last load answered for: until this month's load is in, last month's value is on screen.
  const loadedFor = useRef<string | null>(null);

  const draw = useCallback(() => {
    const base = answered.current;
    setValue(() => (base === null ? null : waiting.current.reduce<S>((v, w) => w.apply(v), base)));
  }, []);

  const put = useCallback(
    (next: S) => {
      answered.current = next;
      draw();
    },
    [draw],
  );
  const take = useCallback(
    (next: S) => {
      taken.current += 1;
      put(next);
    },
    [put],
  );

  const loadNow = useRef(load);
  useEffect(() => {
    loadNow.current = load;
  });

  const reload = useCallback((): Promise<void> => {
    const id = (loads.current += 1);
    const before = taken.current;
    const of = shown.current;
    return loadNow.current().then(
      (next) => {
        if (of !== shown.current || id < loaded.current) return;
        // A save landed while this was on its way, so it may not know about it: ask again after the saves.
        if (before !== taken.current) return line.current.then(() => (id === loads.current ? reload() : undefined));
        loaded.current = id;
        loadedFor.current = of;
        setHidden(false);
        setFailed(false);
        put(next);
      },
      (err: { status?: number } | null) => {
        if (id !== loads.current) return;
        setFailed(true);
        if (err?.status === 403 || err?.status === 404) setHidden(true);
        if (onLoadError === 'clear' && (before === taken.current || loadedFor.current !== of)) {
          answered.current = null;
          draw();
        }
      },
    );
  }, [put, draw, onLoadError]);

  useEffect(() => {
    shown.current = key;
    waiting.current = waiting.current.filter((w) => w.of === key);
    if (enabled) void reload();
  }, [enabled, key, reload]);

  const replace = useCallback(
    (next: S | ((current: S) => S)) => {
      if (typeof next !== 'function') return take(next);
      // Nothing to put it on yet: ask the server, which has it by now.
      if (answered.current === null) void reload();
      else take((next as (current: S) => S)(answered.current));
    },
    [take, reload],
  );

  /** Puts work at the end of the line. */
  const queue = useCallback(<T>(work: () => Promise<T>): Promise<T> => {
    const next = line.current.then(work);
    line.current = next.catch(() => {
      // Whoever asked for this work hears about it; the line only goes on.
    });
    return next;
  }, []);

  // Other work waits for the changes before it.
  const { busy: working, error, setError, run } = useServerWork(queue);
  const [saving, setSaving] = useState<string | null>(null);
  const busy = working ?? saving;

  const change = useCallback<ServerSetting<S>['change']>(
    async (edit, save, { done, refused, what, failed = SAVE_REFUSED, show = 'toast' } = {}) => {
      const from = answered.current;
      if (from === null) return false;
      // Its own function each time, so the same edit made twice waits twice.
      const mine = { of: shown.current, apply: (current: S) => edit(current) };
      const settle = () => {
        waiting.current = waiting.current.filter((w) => w !== mine);
      };
      waiting.current = [...waiting.current, mine];
      draw();
      if (what) setSaving(what);
      try {
        await queue(async () => {
          // The changes before this one are answered by now, so this is the value with only this change on top.
          const answer = await save(mine.apply(answered.current ?? from));
          settle();
          // Another month is on screen by now: read that one again, it may hold this change too.
          if (mine.of !== shown.current) void reload();
          else take(answer ?? mine.apply(answered.current ?? from));
        });
        done?.();
        return true;
      } catch (err) {
        settle();
        draw();
        refused?.();
        if (show === 'inline') setError(errorText(err, failed));
        else appToast.error(errorText(err, failed));
        return false;
      } finally {
        if (what) setSaving(null);
      }
    },
    [draw, queue, take, reload, setError],
  );

  return useMemo(
    () => ({ value, hidden, failed, busy, error, setError, reload, replace, change, run }),
    [value, hidden, failed, busy, error, setError, reload, replace, change, run],
  );
}
