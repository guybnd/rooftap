'use client';

// Today's shop, for the web and phone Groceries screens: what was marked Got it
// today, the day's session (the Track answer, override and receipt) and the
// total it keeps in Costs.
//
// - A session belongs to one day. When the day turns the screen drops
//   yesterday's and reads today's, so a list left open overnight never writes
//   today's shop over yesterday's cost.
// - The total written is always the server's: the rows marked Got it today, read
//   right before the write. This device's copy only says when to look. It can be
//   hours old (an app left open overnight), and it lacks what someone else is
//   ticking right now.
// - It goes over the total it was read with and no other, so of two phones that
//   write at once one reads again, and a total never lands over a newer one.
// - Whoever changed the cart writes the total at once, when the change itself is
//   saved. A total that still differs from the cart a moment later is written by
//   any open screen.
// - A shop that is done (`closed_at`) is frozen: its items turning into Have it
//   must not take the total, and the Costs line built from it, down to zero.
//   Done moves the rows its total counted and no others, so whatever is still
//   in the cart of a finished trip is a second shop: the trip opens again and
//   goes on from the total it had (`carried_cents`). Undo puts back the trip as
//   it was before Done, whatever happened to it since.
// - Every write to the session goes through one queue.
// - The session last seen stays on this device (kept-reads.ts). With no answer
//   from the server yet it is shown, and nothing more: the shop may be done by
//   now, so no total is ever written from it.
import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { GroceryItem, GrocerySession } from '../../types';
import type { Observable } from '@legendapp/state';
import { waitingRows, whenSaved, type GroupRecord } from '../../data/create-group-store';
import { useGroupTableRealtime } from '../../data/group-realtime';
import { getStoreEnvironment, storeEnvironmentReady } from '../../data/store-environment';
import { readableRows } from '../../data/use-rows';
import { useDebounce } from '../../hooks/use-debounce';
import { useToday } from '../../hooks/use-today';
import { keepAnswer, keptAnswer } from '../../data/kept-reads';
import { useReadAgain } from '../../data/use-reachable';
import { reportError } from '../../report';
import { groceryTripTotals } from './grocery-list-view';
import { applyGroceryDisposition, groceryStatusPatch, groceryStatusRestore } from './grocery-items';
import { canReopenTrip, isBoughtToday, readGotItems, readTodaySession, reopenTrip, saveTripTotal, syncTripLine, updateSession } from './grocery-sessions';

/** How long the total and the cart may differ before a screen that did not change the cart looks into it. */
export const TRIP_SETTLE_MS = 2000;
/** How long something may lie in the cart of a finished trip before a screen that did not put it there opens the trip again: Done on another phone is still moving its rows until then. */
export const SECOND_SHOP_SETTLE_MS = 8000;
/** How often one run starts over because someone else wrote the total meanwhile. */
const MAX_TRIES = 5;

/** The day's session per household and day: a screen that mounts again starts from it. No entry means not read yet. */
const sessions = new Map<string, GrocerySession | null>();

/** Forgets every held session (tests). */
export function clearGroceryTripsForTests(): void {
  sessions.clear();
}

/** What one item adds to the trip, and who touched it last. */
interface Counted {
  /** It is in today's cart, also when it has no price. */
  got: boolean;
  cents: number;
  updatedAt: string | null;
}

const countTrip = (items: readonly GroceryItem[], priceFor: (name: string) => number | null, today: string): Map<string, Counted> =>
  new Map(items.map((i) => [i.id, { got: isBoughtToday(i, today), cents: groceryTripTotals([i], priceFor, today).cents, updatedAt: i.updated_at ?? null }]));

/** Whether `item` changed here, or was last changed by this person or by the server itself. */
const isMine = (item: GroceryItem, was: Counted | undefined, is: Counted, userId: string | null): boolean =>
  is.updatedAt === (was?.updatedAt ?? null) || !item.updated_by || item.updated_by === userId;

/**
 * Whether this person changed what the trip adds up to since `before`: a row
 * changed here (its server time has not moved yet), one the server says they
 * changed last (the home screen widget), or one that is gone. A row the server
 * changed itself (the Assistant) names nobody, so any open screen writes it. A
 * row someone else changed is theirs to write first.
 */
export function tripChangedByMe(
  before: ReadonlyMap<string, Counted>,
  after: ReadonlyMap<string, Counted>,
  items: readonly GroceryItem[],
  userId: string | null,
): boolean {
  for (const item of items) {
    const was = before.get(item.id);
    const is = after.get(item.id)!;
    if ((was?.cents ?? 0) === is.cents) continue;
    if (isMine(item, was, is, userId)) return true;
  }
  for (const [id, was] of before) if (was.cents !== 0 && !after.has(id)) return true;
  return false;
}

/** Whether this person put something in the cart since `before`: after Done, that is a second shop. */
export function gotMoreByMe(
  before: ReadonlyMap<string, Counted>,
  after: ReadonlyMap<string, Counted>,
  items: readonly GroceryItem[],
  userId: string | null,
): boolean {
  return items.some((item) => {
    const was = before.get(item.id);
    const is = after.get(item.id)!;
    return is.got && !was?.got && isMine(item, was, is, userId);
  });
}

export interface GroceryTrip {
  /** Today's session; null when there is none (or none is known yet). */
  session: GrocerySession | null;
  /** False until today's session was read: a null session then only means "not read yet". */
  sessionKnown: boolean;
  /** What was marked Got it today, its total and how many have no price. */
  trip: ReturnType<typeof groceryTripTotals>;
  /** Shows a session this screen just wrote itself (the Track answer), and brings its cost up to date. */
  setSession: (session: GrocerySession | null) => void;
  /** Changes today's session: shown at once, put back when the save fails (then null). */
  saveSession: (patch: Partial<GrocerySession>) => Promise<GrocerySession | null>;
  /** Writes the trip's total and its line in Costs now, and returns the session as it then is. */
  syncNow: () => Promise<GrocerySession | null>;
  /** Done: freezes the day's total and turns what it counted into Have it. Null when it could not be saved. */
  finish: () => Promise<FinishedTrip | null>;
}

export interface FinishedTrip {
  /** How many items turned into Have it. */
  count: number;
  /** Puts the items and the trip back as they were. */
  undo: () => void;
}

const isOpen = (s: GrocerySession | null | undefined): s is GrocerySession => !!s && s.tracking === 'on' && !s.closed_at;

export function useGroceryTrip(input: {
  /** Must be stable (a module function). */
  getClient: () => SupabaseClient;
  groupId: string | null | undefined;
  userId: string | null;
  /** The list's store. */
  items$: Observable<GroupRecord<GroceryItem>>;
  /** Its rows as the screen shows them. */
  items: readonly GroceryItem[];
  priceFor: (name: string) => number | null;
  /** The list and its prices are loaded: before then the total is not the trip's. */
  ready: boolean;
  patchRow: (id: string, patch: Partial<GroceryItem>) => void;
}): GroceryTrip {
  const { getClient, groupId, userId, items$, items, priceFor, ready, patchRow } = input;
  const today = useToday();
  const key = groupId ? `${groupId}:${today}` : null;
  const [, redraw] = useReducer((n: number) => n + 1, 0);

  const sessionKnown = !!key && sessions.has(key);
  // Shown until the server answers. Every write below goes by `held` alone.
  const kept = useMemo(() => (key && groupId && !sessionKnown ? (keptAnswer<GrocerySession | null>(`shop:${key}`) ?? null) : null), [key, groupId, sessionKnown]);
  const held = (key && sessions.get(key)) || null;
  const session = held ?? kept;
  useEffect(() => {
    if (key && held) keepAnswer(`shop:${key}`, held);
    else if (key && sessionKnown && keptAnswer(`shop:${key}`)) keepAnswer(`shop:${key}`, null);
  }, [key, held, sessionKnown]);
  const trip = useMemo(() => groceryTripTotals(items as GroceryItem[], priceFor, today), [items, priceFor, today]);

  // What the queued writes go by, always as of the last draw.
  const live = useRef({ key, groupId, today, priceFor, items$, ready: false });
  /** Counts every session held, so a read that started before one is dropped. */
  const version = useRef(0);
  /** What still has to reach the server. `line`: the Costs line too, whatever the total. `mine`: this person changed the cart. `more`: they put something in it, which opens a finished trip again. */
  const due = useRef<{ line: boolean; mine: boolean; more?: boolean } | null>(null);
  /** The rows and total this screen wrote last. Two devices can price one item differently, and must not take turns. */
  const wrote = useRef('');
  /** Changes of the session that are shown and still being saved. */
  const saving = useRef<Partial<GrocerySession>[]>([]);
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const hold = useCallback((day: string, next: GrocerySession | null) => {
    version.current += 1;
    const shown = next && Object.assign({}, next, ...saving.current);
    if (sessions.has(day) && JSON.stringify(sessions.get(day)) === JSON.stringify(shown)) return;
    sessions.set(day, shown);
    redraw();
  }, []);

  const enqueue = useCallback(<T,>(work: () => Promise<T>): Promise<T> => {
    const run = queue.current.then(work, work);
    queue.current = run.catch(() => {
      // Whoever asked for this work hears of it (`run`). The next in line only waits for its end.
    });
    return run;
  }, []);

  /**
   * Works the total out from the server's rows and saves it. Only ever inside
   * the queue. `unsaved`: count what was changed here and is still on its way
   * too. Null when others kept writing. Throws when the server can't be reached.
   */
  const writeTotal = useCallback(async (opts: { mine: boolean; more?: boolean; unsaved?: boolean }): Promise<{ session: GrocerySession | null; changed: boolean; got: GroceryItem[] } | null> => {
    const { key: day, groupId: group, today: date, priceFor: price, items$: list } = live.current;
    const client = getClient();
    // Each try reads what the last one missed.
    /* eslint-disable no-await-in-loop */
    for (let tries = 0; day && group && tries < MAX_TRIES; tries++) {
      // The session first: a total saved after this read is never written over.
      const stored = await readTodaySession(client, group);
      if (stored && stored.session_date !== date) break;
      const second = !!opts.more && canReopenTrip(stored);
      if (!second && !isOpen(stored)) return { session: stored, changed: false, got: [] };
      const cart = new Map((await readGotItems(client, group)).map((row) => [row.id, row]));
      if (opts.unsaved) {
        const here = list.peek() ?? {};
        for (const id of waitingRows(list)) {
          if (here[id]?.name && !here[id].deleted) cart.set(id, here[id]);
          else cart.delete(id);
        }
      }
      const { items: got, cents } = groceryTripTotals([...cart.values()], price, date);
      if (second) {
        // Nothing in the cart after all: it was part of the shop that is done.
        if (!got.length) return { session: stored, changed: false, got };
        const again = await reopenTrip(client, stored);
        // The next try adds up the second shop.
        if (again) hold(day, again);
        continue;
      }
      const mark = `${day} ${cents} ${got.map((row) => `${row.id}@${row.updated_at}`).sort().join()}`;
      if (!opts.mine && stored.summed_total_cents !== cents && wrote.current === mark) return { session: stored, changed: false, got };
      const saved = await saveTripTotal(client, stored, cents);
      if (!saved) continue;
      if (saved !== stored) wrote.current = mark;
      return { session: saved, changed: saved !== stored, got };
    }
    /* eslint-enable no-await-in-loop */
    return null;
  }, [getClient, hold]);

  /** Writes what is due. Only ever inside the queue. */
  const writeDue = useCallback(async (): Promise<GrocerySession | null> => {
    const { key: day, groupId: group, ready: loaded } = live.current;
    const held = day ? sessions.get(day) : null;
    const what = due.current;
    if (!day || !group || !loaded || !what || !(isOpen(held) || (what.more && canReopenTrip(held)))) return held ?? null;
    due.current = null;
    // Not saved: stays due, and the next change or return tries again.
    const again = (line: boolean) => {
      due.current = { line: line || !!due.current?.line, mine: what.mine || !!due.current?.mine, more: what.more || due.current?.more };
    };
    try {
      const total = await writeTotal(what);
      if (!total) again(what.line);
      else {
        let now = total.session;
        if (isOpen(now) && (total.changed || what.line)) {
          const line = await syncTripLine(getClient(), now, group);
          if (!line.saved) again(true);
          now = line.session;
        }
        hold(day, now);
      }
    } catch (err) {
      reportError('grocery session sync failed:', err);
      again(what.line);
    }
    return sessions.get(day) ?? null;
  }, [getClient, hold, writeTotal]);

  /** Writes what is due as soon as the changes made here are saved: until then the server's rows lack them. */
  const waitingFor = useRef<unknown>(null);
  const writeSoon = useCallback(() => {
    const list = live.current.items$;
    if (waitingFor.current === list) return;
    waitingFor.current = list;
    void whenSaved(list).then(() => {
      if (waitingFor.current === list) waitingFor.current = null;
      return enqueue(writeDue);
    });
  }, [enqueue, writeDue]);

  // Today's session: read once per household and day, and after a return to
  // the app or the network. Realtime keeps it in between.
  const readSession = useCallback((): (() => void) => {
    const { key: day, groupId: group, today: date } = live.current;
    let left = false;
    if (day && group) {
      const started = version.current;
      const land = (next: GrocerySession | null) => {
        if (!left && version.current === started && (!next || next.session_date === date)) hold(day, next);
      };
      readTodaySession(getClient(), group).then(land, () => {
        // Offline: the last session stays, also one only kept on this device. With neither the day has no known shop.
        if (!sessions.has(day) && !keptAnswer(`shop:${day}`)) land(null);
      });
    }
    return () => {
      left = true;
    };
  }, [getClient, hold]);

  useGroupTableRealtime({
    table: 'grocery_sessions',
    groupId: groupId ?? undefined,
    onChange: (payload) => {
      if (!key) return;
      if (payload.eventType === 'DELETE') {
        if ((payload.old as { id?: string })?.id === sessions.get(key)?.id) hold(key, null);
        return;
      }
      const row = payload.new as unknown as GrocerySession;
      if (row.session_date === today) hold(key, row);
    },
  });

  // Keeps the session's total, and its line in Costs, in step with the cart.
  // By the store's rows: one the screen hides while its Undo shows still counts.
  const counted = useRef<{ key: string | null; rows: Map<string, Counted> } | null>(null);
  useEffect(() => {
    live.current = { key, groupId, today, priceFor, items$, ready };
    if (!ready) return;
    const now = readableRows(items$.peek());
    const rows = countTrip(now, priceFor, today);
    const before = counted.current;
    counted.current = { key, rows };
    if (before?.key !== key) {
      // What another day or household still owed is not this one's.
      if (before) due.current = null;
      return;
    }
    // Undo of Done puts the items back and the trip is open again by then, so only a finished one counts what was added.
    const more = !isOpen(key ? sessions.get(key) : null) && gotMoreByMe(before.rows, rows, now, userId);
    if (!more && !tripChangedByMe(before.rows, rows, now, userId)) return;
    due.current = { line: !!due.current?.line, mine: true, more: more || due.current?.more };
    writeSoon();
  }, [key, groupId, today, items$, items, priceFor, ready, userId, writeSoon]);

  // What came due before the session was known, or while the shop was not open.
  const writable = ready && (isOpen(held) || canReopenTrip(held)) ? `${held.id} ${held.closed_at}` : null;
  useEffect(() => {
    if (writable && due.current) writeSoon();
  }, [writable, writeSoon]);

  // Again when the server is back, so a kept shop does not stay on after an outage.
  const again = useReadAgain();
  useEffect(() => readSession(), [key, readSession, again]);

  // Someone else's tick, one made with every screen closed, or a write that got lost.
  const apart = ready && isOpen(held) && held.summed_total_cents !== trip.cents ? `${key} ${held.summed_total_cents} ${trip.cents}` : null;
  const stillApart = useDebounce(apart, TRIP_SETTLE_MS);
  useEffect(() => {
    if (!stillApart || stillApart !== apart) return;
    due.current ??= { line: false, mine: false };
    writeSoon();
  }, [stillApart, apart, writeSoon]);

  // In the cart of a finished trip: got from the widget or by the Assistant with this screen closed, or by someone whose own phone never wrote it.
  const second = ready && canReopenTrip(held) && trip.items.length ? `${held.id} ${held.closed_at}` : null;
  const stillSecond = useDebounce(second, SECOND_SHOP_SETTLE_MS);
  useEffect(() => {
    if (!stillSecond || stillSecond !== second) return;
    due.current = { line: !!due.current?.line, mine: !!due.current?.mine, more: true };
    writeSoon();
  }, [stillSecond, second, writeSoon]);

  // What was got on an earlier day is at home by now: on the first look at each
  // day it turns into Have it, so the list never gathers old Got it rows. Which
  // rows those are the server says: here a row can still say so that was put
  // back on the list, or got again, since.
  const tidied = useRef<string | null>(null);
  const old = useRef(new Map<string, string | null>());
  /** Someone else's ticks that Done counted before they were here, and what to do once they are. */
  const landing = useRef(new Map<string, { row: GroceryItem; home: (row: GroceryItem) => void }>());
  const tidy = useCallback(() => {
    const here = live.current.items$.peek() ?? {};
    for (const [id, day] of old.current) {
      const row = here[id];
      if (row?.status !== 'bought' || (row.last_purchased_at ?? null) !== day) continue;
      old.current.delete(id);
      patchRow(id, applyGroceryDisposition(row, 'have'));
    }
    for (const [id, { row: counted, home }] of landing.current) {
      const row = here[id];
      if (!row || Date.parse(row.updated_at ?? '') < Date.parse(counted.updated_at ?? '')) continue;
      landing.current.delete(id);
      // Changed again since it was counted: then it is not Done's to move.
      if (row.status === 'bought' && row.updated_at === counted.updated_at) home(row);
    }
  }, [patchRow]);
  const lookForOld = useCallback(async () => {
    const { key: day, groupId: group, today: date, ready: loaded } = live.current;
    if (!day || !group || !loaded || tidied.current === day) return;
    tidied.current = day;
    try {
      const got = await readGotItems(getClient(), group);
      if (live.current.key !== day) return;
      old.current = new Map(got.filter((row) => !isBoughtToday(row, date)).map((row) => [row.id, row.last_purchased_at ?? null]));
      tidy();
    } catch {
      // Offline: the next return asks again.
      if (tidied.current === day) tidied.current = null;
    }
  }, [getClient, tidy]);
  useEffect(() => void lookForOld(), [key, ready, lookForOld]);
  useEffect(() => {
    if (old.current.size || landing.current.size) tidy();
  }, [items, tidy]);

  useEffect(() => {
    if (!storeEnvironmentReady()) return;
    let stop = () => {};
    const off = getStoreEnvironment().subscribeReconnect(() => {
      stop();
      stop = readSession();
      void lookForOld();
      if (due.current) writeSoon();
    }, 'grocery_items');
    return () => {
      off();
      stop();
    };
  }, [readSession, lookForOld, writeSoon]);

  const setSession = useCallback((next: GrocerySession | null) => {
    const day = live.current.key;
    if (!day || !next || !day.endsWith(`:${next.session_date}`)) return;
    due.current = { line: true, mine: true, more: true };
    hold(day, next);
    writeSoon();
  }, [hold, writeSoon]);

  /** The day's session, asked for when only a kept one is shown. Null: none, or out of reach. Only ever inside the queue. */
  const learnSession = useCallback(async (day: string): Promise<GrocerySession | null> => {
    const { key: now, groupId: group, today: date } = live.current;
    if (!sessions.has(day) && group && now === day) {
      try {
        const next = await readTodaySession(getClient(), group);
        if (!next || next.session_date === date) hold(day, next);
      } catch {
        // Out of reach: the caller says that it was not saved.
      }
    }
    return sessions.get(day) ?? null;
  }, [getClient, hold]);

  const saveSession = useCallback((patch: Partial<GrocerySession>) => {
    const day = live.current.key;
    if (!day) return Promise.resolve(null);
    // Done: what went in the cart before it belongs to the shop that ends here.
    if (patch.closed_at && due.current) due.current = { ...due.current, more: false };
    const write = async (before: GrocerySession) => {
      let saved: GrocerySession | null = null;
      try {
        // A shop that is done keeps its total for good, so the last ticks go in first.
        if (!patch.closed_at || !isOpen(before) || (await writeTotal({ mine: true, unsaved: true }))) saved = await updateSession(getClient(), before.id, patch);
      } catch (err) {
        reportError('grocery session save failed:', err);
      }
      saving.current = saving.current.filter((p) => p !== patch);
      if (!saved) {
        const shown = sessions.get(day);
        const undo = Object.fromEntries(Object.keys(patch).map((k) => [k, before[k as keyof GrocerySession]]));
        if (shown) hold(day, { ...shown, ...undo });
        return null;
      }
      const line = isOpen(saved) || patch.closed_at ? await syncTripLine(getClient(), saved, saved.group_id) : { session: saved, saved: true };
      if (!line.saved) due.current = { line: true, mine: !!due.current?.mine };
      hold(day, line.session);
      return sessions.get(day) ?? null;
    };
    const known = sessions.get(day);
    if (known) {
      saving.current.push(patch);
      hold(day, known);
      return enqueue(() => write(known));
    }
    if (sessions.has(day)) return Promise.resolve(null);
    // Only a kept shop is shown: a change goes on what the server has now. In
    // the queue from here, so quick changes are saved in the order they were made.
    const seen = keptAnswer<GrocerySession | null>(`shop:${day}`);
    return enqueue(async () => {
      const now = await learnSession(day);
      // Made on an open shop that is done by now: a finished total stays as it is.
      if (!now || (isOpen(seen) && !isOpen(now))) return null;
      saving.current.push(patch);
      hold(day, now);
      return write(now);
    });
  }, [enqueue, getClient, hold, learnSession, writeTotal]);

  const syncNow = useCallback(() => {
    // `more` stays: while only a kept shop shows, nothing has said yet that it is done.
    due.current = { line: true, mine: true, more: due.current?.more };
    return enqueue(writeDue);
  }, [enqueue, writeDue]);

  const finish = useCallback((): Promise<FinishedTrip | null> => {
    const { key: day, today: date } = live.current;
    const move = (rows: readonly GroceryItem[]): FinishedTrip['undo'] => {
      const here = live.current.items$.peek() ?? {};
      const was = new Map<string, ReturnType<typeof groceryStatusRestore>>();
      const home = (row: GroceryItem) => {
        was.set(row.id, groceryStatusRestore(row));
        patchRow(row.id, groceryStatusPatch('have'));
      };
      for (const row of rows) {
        const mine = here[row.id];
        if (mine && isBoughtToday(mine, date)) home(mine);
        // Someone else's tick that is not here yet. One put back on the list here while Done was saving stays there.
        else if (!mine || mine.updated_at !== row.updated_at) landing.current.set(row.id, { row, home });
      }
      return () => {
        rows.forEach((row) => landing.current.delete(row.id));
        was.forEach((before, id) => patchRow(id, before));
      };
    };
    return enqueue(async () => {
      // A kept shop says that there may be a trip to close, so the list must not move without it.
      const seen = day && !sessions.has(day) ? keptAnswer<GrocerySession | null>(`shop:${day}`) : null;
      if (day && seen) {
        await learnSession(day);
        // One that nobody tracks has no total to lose.
        if (!sessions.has(day) && seen.tracking === 'on') return null;
      }
      const held = day ? sessions.get(day) : null;
      const cart = readableRows(live.current.items$.peek()).filter((i) => isBoughtToday(i, date));
      // Not tracked, or done with nothing new in the cart: only the list changes.
      const more = !isOpen(held) && !!due.current?.more;
      if (!day || !(isOpen(held) || (more && canReopenTrip(held)))) return { count: cart.length, undo: move(cart) };
      let total: Awaited<ReturnType<typeof writeTotal>> = null;
      let saved: GrocerySession | null = null;
      try {
        // A shop that is done keeps its total for good, so the last ticks go in first.
        total = await writeTotal({ mine: true, more, unsaved: true });
        if (isOpen(total?.session)) saved = await updateSession(getClient(), total.session.id, { closed_at: new Date().toISOString() });
      } catch (err) {
        reportError('grocery session save failed:', err);
      }
      // Someone else finished it first: their Done moves the rows.
      if (total && !isOpen(total.session)) {
        hold(day, total.session);
        return { count: cart.length, undo: move(cart) };
      }
      if (!total?.session || !saved) return null;
      const before = total.session;
      // What went in the cart up to here belongs to the shop that ends here.
      if (due.current) due.current = { ...due.current, more: false };
      const line = await syncTripLine(getClient(), saved, saved.group_id);
      if (!line.saved) due.current = { line: true, mine: !!due.current?.mine, more: due.current?.more };
      hold(day, line.session);
      const back = move(total.got);
      // Ticked after the total was read, before the trip was done: the next shop's.
      if (readableRows(live.current.items$.peek()).some((i) => isBoughtToday(i, date))) {
        due.current = { line: !!due.current?.line, mine: true, more: true };
        writeSoon();
      }
      return {
        count: total.got.length,
        undo: () => {
          // The trip first: items that come back to a finished one count as a second shop.
          void saveSession({
            closed_at: null,
            receipt_total_cents: before.receipt_total_cents,
            override_total_cents: before.override_total_cents,
            // A server from before second shops has no such column.
            ...(before.carried_cents === undefined ? null : { carried_cents: before.carried_cents }),
          });
          back();
        },
      };
    });
  }, [enqueue, getClient, hold, learnSession, patchRow, saveSession, writeSoon, writeTotal]);

  return useMemo(
    () => ({ session, sessionKnown, trip, setSession, saveSession, syncNow, finish }),
    [session, sessionKnown, trip, setSession, saveSession, syncNow, finish],
  );
}
