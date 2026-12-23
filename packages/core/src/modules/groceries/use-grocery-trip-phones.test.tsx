// @vitest-environment jsdom

// One shop on two phones, each with its own copy of the list, over a network
// where every request takes its own time. Real stores, the real hook and the
// real session writes against a small in-memory server. Whatever order things
// land in, the stored total ends as what was got that day, and while people
// only add to the cart it never goes down.
//
// Every random story is made from its number, so a failing one runs alone:
//   STORY=<number> npx vitest run src/modules/groceries/use-grocery-trip-phones.test.tsx
// And a longer run, after a change to how the total is written: STORIES=1-400.
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { GroceryItem } from '../../types';

type Row = Record<string, unknown> & { id: string };
const DAY = '2026-12-23';
const NEXT_DAY = '2026-12-24';
const at = (day: string, time = '09:00') => new Date(`${day}T${time}:00`);
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const copy = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** A small seeded generator (mulberry32). */
function dice(seed: number) {
  let a = seed * 7919 + 1;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return (n: number) => Math.floor(next() * n);
}

/** The server. `took` says how long one leg of a request takes. */
function makeServer(took: (who: string, what: string) => number) {
  const tables = { grocery_items: new Map<string, Row>(), grocery_sessions: new Map<string, Row>(), cost_items: new Map<string, Row>(), cost_documents: new Map<string, Row>() };
  type Table = keyof typeof tables;
  const listeners: { who: string; table: string; tell: (p: unknown) => void }[] = [];
  const asleep = new Set<string>();
  /** Every time a stored total went down, and every Costs line removed. */
  const drops: string[] = [];
  let ids = 1000;
  let stamps = 0;
  const stamp = () => new Date(Date.now()).toISOString().replace('Z', `${String(++stamps % 1000).padStart(3, '0')}+00:00`);

  const tell = (table: Table, payload: { eventType: string; new?: Row; old?: Row }) => {
    for (const l of listeners.filter((one) => one.table === table)) {
      setTimeout(() => asleep.has(l.who) || l.tell(copy({ old: {}, ...payload })), took(l.who, 'realtime'));
    }
  };
  const put = (table: Table, id: string, patch: Partial<Row>): Row => {
    const old = tables[table].get(id);
    const row = { ...old, ...copy(patch), id, created_at: old?.created_at ?? stamp(), updated_at: stamp() } as Row;
    if (table === 'grocery_sessions' && old && (row.summed_total_cents as number) < (old.summed_total_cents as number)) drops.push(`total ${old.summed_total_cents} to ${row.summed_total_cents}`);
    tables[table].set(id, row);
    tell(table, { eventType: old ? 'UPDATE' : 'INSERT', new: row });
    return row;
  };
  const remove = (table: Table, id: string) => {
    if (table === 'cost_items') {
      drops.push('Costs line removed');
      for (const s of tables.grocery_sessions.values()) if (s.cost_item_id === id) put('grocery_sessions', s.id, { cost_item_id: null });
    }
    tables[table].delete(id);
    tell(table, { eventType: 'DELETE', old: { id } });
  };

  const client = (who: string) => {
    const from = (table: Table) => {
      const tests: ((r: Row) => boolean)[] = [];
      let op = 'read';
      let body: Partial<Row> = {};
      let options: { ignoreDuplicates?: boolean; head?: boolean } = {};
      let one = false;
      const serve = (): object => {
        const found = [...tables[table].values()].filter((r) => tests.every((t) => t(r)));
        let rows = found;
        if (op === 'update') rows = found.map((r) => put(table, r.id, body));
        if (op === 'delete') found.forEach((r) => remove(table, r.id));
        if (op === 'insert' || op === 'upsert') {
          const same = [...tables[table].values()].find((r) =>
            table === 'grocery_sessions' ? r.session_date === body.session_date
            : table === 'cost_items' ? r.start_date === body.start_date
            : r.id === body.id);
          if (same && op === 'insert') return { data: null, error: { code: '23505', message: 'duplicate' }, status: 409 };
          if (same && options.ignoreDuplicates) rows = [];
          else rows = [put(table, same?.id ?? body.id ?? uuid(++ids), { ...(table === 'grocery_sessions' && !same ? { override_total_cents: null, receipt_total_cents: null, retailer: null, receipt_path: null, cost_item_id: null, closed_at: null } : {}), ...body })];
        }
        const data = copy(rows);
        if (options.head) return { data: null, count: data.length, error: null, status: 200 };
        return { data: one ? (data[0] ?? null) : data, error: null, status: 200 };
      };
      const is = (c: string, v: unknown) => (tests.push((r) => (r[c] ?? null) === v), query);
      const write = (kind: string) => (b?: Partial<Row>, o = {}) => ((op = kind), (body = b ?? {}), (options = o), query);
      const query = {
        select: (_c?: string, o?: { head?: boolean }) => ((options = { ...options, ...o }), query),
        insert: write('insert'), update: write('update'), upsert: write('upsert'), delete: write('delete'),
        eq: is, is,
        in: (c: string, v: unknown[]) => (tests.push((r) => v.includes(r[c])), query),
        gt: (c: string, v: string) => (tests.push((r) => Date.parse(String(r[c])) > Date.parse(v)), query),
        or: () => query, order: () => query, limit: () => query, abortSignal: () => query,
        single: () => ((one = true), query),
        maybeSingle: () => ((one = true), query),
        then: (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => {
          const leg = () => new Promise((r) => setTimeout(r, took(who, `${op} ${table}`)));
          return leg().then(async () => {
            const answer = serve();
            await leg();
            return answer;
          }).then(resolve, reject);
        },
      };
      return query;
    };
    const channel = () => {
      const mine: (typeof listeners)[number][] = [];
      const c = {
        topic: '',
        on: (_e: string, f: { table: string; filter?: string }, cb: (p: unknown) => void) => {
          if (!f.filter?.includes('00000000')) mine.push({ who, table: f.table, tell: cb });
          return c;
        },
        subscribe: (cb?: (s: string) => void) => (listeners.push(...mine), cb?.('SUBSCRIBED'), c),
        unsubscribe: () => {},
        off: () => mine.forEach((l) => listeners.splice(listeners.indexOf(l), 1)),
      };
      return c;
    };
    const user = { id: who };
    return {
      from, channel, removeChannel: async (c: { off: () => void }) => c.off(), getChannels: () => [],
      auth: { getUser: async () => ({ data: { user } }), getSession: async () => ({ data: { session: { user } } }) },
    } as unknown as SupabaseClient;
  };
  return { tables, put, client, asleep, drops };
}
type Server = ReturnType<typeof makeServer>;

const noPrice = () => null;

/** One person's app: its own modules, so its own stores and its own held session. */
async function openPhone(server: Server, who: string) {
  vi.resetModules();
  const { configureStoreEnvironment } = await import('../../data/store-environment');
  const { groceryItems$ } = await import('../../data/stores/grocery-items-store');
  const { useReconnectSync, useStoreHelpers } = await import('../../data/create-group-store');
  const { useStoreLoaded } = await import('../../data/use-store-loaded');
  const { useRows } = await import('../../data/use-rows');
  const { useGroceryTrip } = await import('./use-grocery-trip');
  const { groceryStatusPatch } = await import('./grocery-items');
  const { ensureSession } = await import('./grocery-sessions');
  const supabase = server.client(who);
  const front = new Set<() => void>();
  const back = new Set<() => void>();
  const kept = new Map<string, string>();
  configureStoreEnvironment({
    supabase,
    getPersistConfig: () => ({}),
    isOnline: () => true,
    isForeground: () => !server.asleep.has(who),
    subscribeReconnect: (sync) => (front.add(sync), () => void front.delete(sync)),
    subscribeForeground: (on, off) => (front.add(on), back.add(off), () => void (front.delete(on), back.delete(off))),
    keyValue: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v) },
    randomUUID: () => 'id',
  });
  const getClient = () => supabase;
  const { result } = renderHook(() => {
    const items$ = groceryItems$('g');
    useReconnectSync(items$ as never);
    const { patchRow } = useStoreHelpers(items$, who);
    const items = useRows(items$);
    const ready = useStoreLoaded(items$ as never);
    const trip = useGroceryTrip({ getClient, groupId: 'g', userId: who, items$, items, priceFor: noPrice, ready, patchRow });
    return { items, patchRow, trip };
  });
  const own = () => ({ updated_by: who }) as Partial<GroceryItem>;
  return {
    see: () => result.current,
    tick: (id: string) => act(() => result.current.patchRow(id, { ...groceryStatusPatch('bought'), ...own() })),
    untick: (id: string) => act(() => result.current.patchRow(id, { ...groceryStatusPatch('needed'), ...own() })),
    track: () => act(() => void ensureSession(supabase, 'g', 'on', result.current.trip.trip.cents).then((s) => result.current.trip.setSession(s))),
    /** Done, and its Undo once it is through. */
    done: () => {
      const run: { undo?: () => void; count?: number } = {};
      act(() => void result.current.trip.finish().then((f) => Object.assign(run, f ? { count: f.count, undo: () => act(() => f.undo()) } : {})));
      return run;
    },
    typeTotal: (cents: number) => act(() => void result.current.trip.saveSession({ override_total_cents: cents })),
    sleep: () => (server.asleep.add(who), back.forEach((run) => run())),
    wake: () => act(() => {
      server.asleep.delete(who);
      front.forEach((run) => run());
    }),
  };
}

const PRICES = [500, 700, 1100, 1300, 1700];
const idOf = (i: number) => uuid(i + 1);
const stock = (server: Server, over: (i: number) => Partial<GroceryItem> = () => ({})) =>
  PRICES.forEach((cents, i) => server.put('grocery_items', idOf(i), {
    group_id: 'g', name: `item ${i}`, aisle: 'Other', status: 'needed', last_purchased_at: null, last_price: cents, price_cents: cents, deleted: false, private: false, sort_order: i, created_by: 'a', updated_by: 'a', ...over(i),
  }));
const shop = (server: Server, day: string, over: object = {}) =>
  server.put('grocery_sessions', uuid(900 + Number(day.slice(-2))), { group_id: 'g', session_date: day, summed_total_cents: 0, override_total_cents: null, receipt_total_cents: null, retailer: null, receipt_path: null, tracking: 'on', cost_item_id: null, closed_at: null, ...over });
/** In steps: React draws only at the end of each. */
async function wait(ms: number): Promise<void> {
  for (let left = ms; left >= 0; left -= 500) {
    // eslint-disable-next-line no-await-in-loop
    await act(async () => { await vi.advanceTimersByTimeAsync(Math.min(left, 500)); });
  }
}

const gotOn = (server: Server, day: string) =>
  [...server.tables.grocery_items.values()].filter((r) => r.status === 'bought' && r.last_purchased_at === day).reduce((sum, r) => sum + (r.last_price as number), 0);
const stored = (server: Server, day: string) => {
  const s = [...server.tables.grocery_sessions.values()].find((r) => r.session_date === day);
  return { total: s?.summed_total_cents ?? null, costs: (s?.cost_item_id && server.tables.cost_items.get(s.cost_item_id as string)?.amount) ?? null };
};

beforeEach(() => {
  vi.useFakeTimers({ now: at(DAY) });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it("a phone that slept overnight leaves this morning's shop and its Costs line alone", async () => {
  // The session read is quick; the list takes a while to catch up.
  const server = makeServer((who, what) => (who === 'b' && what === 'read grocery_items' ? 2500 : 20));
  stock(server, (i) => (i === 0 ? { status: 'bought', last_purchased_at: DAY } : {}));
  const a = await openPhone(server, 'a');
  const b = await openPhone(server, 'b');
  await wait(8000);

  b.sleep();
  vi.setSystemTime(at(NEXT_DAY));
  a.sleep();
  a.wake();
  await wait(5000);
  a.track();
  // The first is bought again: b still has it as yesterday's.
  [0, 1, 2].forEach((i) => a.tick(idOf(i)));
  await wait(5000);
  expect(stored(server, NEXT_DAY)).toEqual({ total: 2300, costs: 2300 });

  b.wake();
  await wait(20_000);
  expect(server.drops).toEqual([]);
  expect(stored(server, NEXT_DAY)).toEqual({ total: 2300, costs: 2300 });
  expect(server.tables.grocery_items.get(idOf(0))).toMatchObject({ status: 'bought', last_purchased_at: NEXT_DAY });
  expect(b.see().trip.trip.cents).toBe(2300);
});

it('two people who tick at the same moment both end up in the total', async () => {
  const server = makeServer((who, what) => (what === 'realtime' ? 900 : who === 'b' ? 60 : 40));
  stock(server);
  shop(server, DAY);
  const a = await openPhone(server, 'a');
  const b = await openPhone(server, 'b');
  await wait(3000);
  a.tick(idOf(0));
  b.tick(idOf(1));
  await wait(10_000);
  expect(stored(server, DAY)).toEqual({ total: 1200, costs: 1200 });
  expect(server.drops).toEqual([]);
});

/** Two people shop for a while: ticks, now and then an untick, and phones that go to sleep and wake up. */
async function story(seed: number) {
  const roll = dice(seed);
  const onlyAdds = seed % 2 === 0;
  const server = makeServer(() => (roll(4) === 0 ? roll(3000) : 5 + roll(200)));
  stock(server);
  shop(server, DAY);
  const phones = [await openPhone(server, 'a'), await openPhone(server, 'b')];
  const down = [false, false];
  const log: string[] = [];
  await wait(roll(7000));
  for (let step = 0; step < 8; step++) {
    const n = roll(2);
    const id = idOf(roll(PRICES.length));
    const row = phones[n].see().items.find((i) => i.id === id);
    const nap = roll(6) === 0;
    if (nap || down[n]) {
      down[n] = !down[n];
      phones[n][down[n] ? 'sleep' : 'wake']();
      log.push(`${n} ${down[n] ? 'sleeps' : 'wakes'}`);
    } else if (row && (row.status !== 'bought' || !onlyAdds)) {
      phones[n][row.status === 'bought' ? 'untick' : 'tick'](id);
      log.push(`${n} ${row.status === 'bought' ? 'unticks' : 'ticks'} ${id.slice(-1)}`);
    }
    await wait(roll(3) === 0 ? 0 : roll(2500));
  }
  phones.forEach((phone, n) => down[n] && phone.wake());
  await wait(30_000);
  const got = gotOn(server, DAY);
  const about = `story ${seed}: ${log.join(', ')}`;
  expect(stored(server, DAY), about).toEqual({ total: got, costs: got || null });
  // A phone that slept through a change can miss that row until its daily full pull. The total must not mind.
  if (!log.some((line) => line.includes('sleeps'))) expect(phones.map((p) => p.see().trip.trip.cents), about).toEqual([got, got]);
  if (onlyAdds) expect(server.drops, about).toEqual([]);
}

it('random shops on two phones end with the total of what was got', async () => {
  const only = process.env.STORY;
  const [first, last] = (process.env.STORIES ?? '1-12').split('-').map(Number);
  const stories = only ? [Number(only)] : Array.from({ length: last - first + 1 }, (_, i) => first + i);
  for (const seed of stories) {
    vi.setSystemTime(at(DAY));
    // One after the other: they share the clock.
    // eslint-disable-next-line no-await-in-loop
    await story(seed);
    cleanup();
  }
});

describe('Done, and what is got after it', () => {
  const legs = (ms: number) => () => ms;
  /** The day's total as Costs shows it, whether the trip is done, and what is still in the cart. */
  const day = (server: Server) => {
    const s = [...server.tables.grocery_sessions.values()][0];
    return { costs: stored(server, DAY).costs, done: !!s.closed_at, cart: gotOn(server, DAY) };
  };
  const start = async (took: (who: string, what: string) => number) => {
    const server = makeServer(took);
    stock(server);
    shop(server, DAY, { carried_cents: 0 });
    const a = await openPhone(server, 'a');
    return { server, a };
  };

  it('turns what it counted into Have it, and a second shop adds to it', async () => {
    const { server, a } = await start(legs(50));
    await wait(1000);
    a.tick(idOf(0));
    await wait(1000);
    const run = a.done();
    await wait(1000);
    expect(run.count).toBe(1);
    expect(day(server)).toEqual({ costs: 500, done: true, cart: 0 });
    a.tick(idOf(1));
    await wait(3000);
    expect(day(server)).toEqual({ costs: 1200, done: false, cart: 700 });
    a.done();
    await wait(2000);
    expect(day(server)).toEqual({ costs: 1200, done: true, cart: 0 });
  });

  it('Undo after something else was got counts the first shop once', async () => {
    const { server, a } = await start(legs(50));
    await wait(1000);
    a.tick(idOf(0));
    await wait(1000);
    const run = a.done();
    await wait(1000);
    a.tick(idOf(1));
    await wait(2000);
    run.undo!();
    await wait(12_000);
    expect(day(server)).toEqual({ costs: 1200, done: false, cart: 1200 });
  });

  it('Undo brings a typed total back', async () => {
    const { server, a } = await start(legs(50));
    await wait(1000);
    a.tick(idOf(0));
    await wait(1000);
    a.typeTotal(2150);
    await wait(1000);
    const run = a.done();
    await wait(1000);
    a.tick(idOf(1));
    await wait(2000);
    expect(day(server).costs).toBe(2850);
    run.undo!();
    await wait(12_000);
    expect(day(server)).toEqual({ costs: 2150, done: false, cart: 1200 });
  });

  it('a tick made while Done is saving is counted once', async () => {
    for (const after of [0, 200, 500, 700, 900, 1300]) {
      const { server, a } = await start(legs(200));
      await wait(2000);
      a.tick(idOf(0));
      await wait(3000);
      a.done();
      await act(async () => { await vi.advanceTimersByTimeAsync(after); });
      a.tick(idOf(1));
      await wait(15_000);
      expect(day(server).costs, `ticked ${after} ms after Done`).toBe(1200);
      a.tick(idOf(2));
      await wait(15_000);
      expect(day(server).costs, `then another, ${after} ms`).toBe(2300);
      cleanup();
    }
  });

  it("someone else's tick that this phone had not seen goes home with the rest", async () => {
    // What b does reaches the server at once, and a only 6 seconds later.
    const { server, a } = await start((who, what) => (what === 'realtime' ? (who === 'a' ? 6000 : 50) : 50));
    const b = await openPhone(server, 'b');
    await wait(1000);
    a.tick(idOf(0));
    await wait(8000);
    b.tick(idOf(1));
    await wait(500);
    a.done();
    await wait(20_000);
    expect(day(server)).toEqual({ costs: 1200, done: true, cart: 0 });
    a.tick(idOf(2));
    await wait(15_000);
    expect(day(server)).toEqual({ costs: 2300, done: false, cart: 1100 });
  });

  it('two people who press Done together end the shop once', async () => {
    const { server, a } = await start(legs(150));
    const b = await openPhone(server, 'b');
    await wait(1000);
    a.tick(idOf(0));
    await wait(4000);
    a.done();
    b.done();
    await wait(20_000);
    expect(day(server)).toEqual({ costs: 500, done: true, cart: 0 });
  });

  it('something got with Groceries closed still reaches Costs', async () => {
    const { server, a } = await start(legs(50));
    await wait(1000);
    a.tick(idOf(0));
    await wait(1000);
    a.done();
    await wait(1000);
    cleanup();
    server.put('grocery_items', idOf(1), { status: 'bought', last_purchased_at: DAY, updated_by: null });
    await openPhone(server, 'a');
    await wait(20_000);
    expect(day(server)).toEqual({ costs: 1200, done: false, cart: 700 });
  });
});
