// Random changes over a random network: a few hundred short stories of one
// device and one housemate, with answers that take up to 5 s or never come,
// realtime before and after them, app restarts, a server clock that steps back,
// rows hidden from this person and a row that both sides make under one id. Whatever happened on the way, once the
// network is good again the device and the server agree, nothing waits, no
// change on the server was undone by an older one, and every change that was
// dropped was reported.
//
// Every story is made from its number, so a failing one runs again alone, with
// everything that happened in it:
//   STORY=<number> npx vitest run src/data/create-group-store-random.test.ts
// And a longer run, after a change to the save path:
//   STORIES=0-2000 npx vitest run src/data/create-group-store-random.test.ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { syncState } from '@legendapp/state';
import { configureStoreEnvironment } from './store-environment';
import { createGroupStore, reconcileDeletedRows, reconcileHiddenRows } from './create-group-store';
import { dismissWriteFailures, writeFailures$ } from './write-failures';
import { writeRows } from './write-rows';

const STORIES = 500;
const STEPS = 16;

interface Row {
  id: string;
  group_id: string;
  title: string;
  notes: string;
  tags: string[];
  deleted: boolean;
  created_at: string | null;
  updated_at: string | null;
}
const FIELDS = ['title', 'notes', 'deleted'] as const;
type Field = (typeof FIELDS)[number];

/** A small seeded generator (mulberry32). */
function dice(seed: number) {
  let a = seed * 7919 + 1;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const upTo = (n: number) => Math.floor(next() * n);
  return { upTo, pick: <V>(list: readonly V[]): V => list[upTo(list.length)], chance: (p: number) => next() < p };
}

const copy = <V>(value: V): V => (value === undefined ? value : (JSON.parse(JSON.stringify(value)) as V));

// The clock of the stories. Vitest's own waits a real millisecond for each
// timer that goes off, and a story has hundreds.
const START = Date.parse('2026-12-23T09:00:00Z');
const { setImmediate } = globalThis;
let timers: { at: number; run: () => void }[] = [];
const settled = () => new Promise((r) => setImmediate(r));
async function wait(ms: number): Promise<void> {
  const end = Date.now() + ms;
  for (;;) {
    await settled();
    const next = timers.reduce<(typeof timers)[number] | null>((a, b) => (b.at <= end && (!a || b.at < a.at) ? b : a), null);
    if (!next) break;
    timers.splice(timers.indexOf(next), 1);
    vi.setSystemTime(Math.max(next.at, Date.now()));
    next.run();
  }
  vi.setSystemTime(end);
}
function useStoryClock() {
  timers = [];
  vi.useFakeTimers({ toFake: ['Date'], now: START });
  vi.stubGlobal('setTimeout', (run: () => void, ms = 0) => {
    const timer = { at: Date.now() + ms, run };
    timers.push(timer);
    return timer;
  });
  vi.stubGlobal('clearTimeout', (timer?: (typeof timers)[number]) => void (timer && timers.includes(timer) && timers.splice(timers.indexOf(timer), 1)));
}
const never = () => new Promise<never>(() => {});
const REFUSED = { message: 'new row violates check constraint', code: '23514' };
const LOST = { data: null, error: { message: 'TypeError: Failed to fetch' }, status: 0 };
const brief = (r: Partial<Row>) => `${r.id?.slice(-1)} ${r.title}|${r.notes}${r.deleted ? ' deleted' : ''} @${r.updated_at?.slice(14, 26) ?? '-'}`;

/** One value of a field that reached the server. */
interface Landing {
  by: 'here' | 'housemate';
  value: unknown;
  at: number;
}
/** One value of a field that was set on this device. */
interface Change {
  value: unknown;
  at: number;
}

/** The server, the way to it, and a housemate who is always online. */
function world(seed: number) {
  const roll = dice(seed);
  const uuid = (n: number) => `00000000-0000-4000-8000-${String(seed * 100 + n).padStart(12, '0')}`;
  const start = Date.now();
  const log: string[] = [];
  const note = (line: string) => log.push(`${String(Date.now() - start).padStart(7)} ${line}`);
  const w = {
    roll, uuid, log, note,
    online: true,
    rough: true,
    rows: new Map<string, Row>(),
    /** Rows a housemate made theirs alone. */
    hidden: new Set<string>(),
    /** Per "id/field": what reached the server, and what was set here, in order. */
    landed: new Map<string, Landing[]>(),
    set: new Map<string, Change[]>(),
    problems: [] as string[],
    requests: 0,
    /** A server from before its clock only went forward for each row. */
    oldServer: roll.chance(0.3),
    skew: 0,
    /** What only the daily full pull repairs: the pulls ask for rows from after the newest one seen, and there may be a missed one from before it. */
    behind: false,
    missed: false,
    /** The row that both sides make: the next copy of a repeating to-do has an id worked out from the old one. */
    twin: uuid(99).replace('-4000-', '-5000-'),
    /** The server time of the to-do it was last made from here. Null once something else was done to it here. */
    twinFrom: null as string | null,
    /** The app has not handed the new copy over yet: it does so with the first pull, as one row with every change in it. */
    twinHeld: false,
    /** What was changed in the copy until then, which nothing tells from what it was made with. */
    twinMixed: new Set<string>(),
    /** When the app last started: only the time of the to-do tells after that whether the copy was made again. */
    restartAt: 0,
    deliver: (() => {}) as (row: Row) => void,
  };
  const listed = <V>(map: Map<string, V[]>, key: string) => map.get(key) ?? map.set(key, []).get(key)!;

  // As Postgres writes it: another notation than the app's own times, and never the same twice.
  let ticks = 0;
  const stamp = (old?: Row) => {
    const clock = Date.now() + w.skew - (w.oldServer ? roll.upTo(3000) : 0);
    const time = w.oldServer || !old ? clock : Math.max(clock, Date.parse(old.updated_at!) + 1);
    return new Date(time).toISOString().replace('Z', `${String(ticks++ % 1000).padStart(3, '0')}+00:00`);
  };

  /** Whether a deleted copy was deleted before the one that was made here last. */
  const madeAfter = (gone: Row) => !!w.twinFrom && Date.parse(w.twinFrom) >= Math.max(Date.parse(gone.created_at!), Date.parse(gone.updated_at!) - 60_000);

  // Realtime tells of the rows in the order they were saved, and of none while offline.
  let nextEvent = 0;
  const land = (id: string, patch: Partial<Row>, by: Landing['by']): Row => {
    const old = w.rows.get(id);
    const saved = { ...old, ...copy(patch), id, created_at: old?.created_at ?? stamp(), updated_at: stamp(old) } as Row;
    w.rows.set(id, saved);
    note(`   server has ${brief(saved)}`);
    if (id === w.twin && by === 'here' && old?.deleted && !saved.deleted && w.twinFrom !== null && !madeAfter(old) && w.landed.get(`${id}/deleted`)?.at(-1)?.by === 'housemate') {
      w.problems.push('a copy the housemate deleted came back');
    }
    for (const field of FIELDS) {
      if (!(field in patch)) continue;
      const before = listed(w.landed, `${id}/${field}`);
      const value = saved[field];
      if (by === 'here') {
        const set = listed(w.set, `${id}/${field}`);
        const orderOf = (v: unknown) => set.map((c) => c.value).lastIndexOf(v);
        const madeAt = set[orderOf(value)]?.at ?? 0;
        const once = (v: unknown) => set.filter((c) => c.value === v).length === 1;
        if (once(value) && before.some((l) => l.by === 'here' && once(l.value) && orderOf(l.value) > orderOf(value))) w.problems.push(`${id.slice(-1)} ${field}: ${value} landed over a later change from here`);
        // Two rows can only be told apart by the server's clock: one that stepped back in between makes a new delete look old.
        if (id === w.twin && field === 'deleted' && !value && old?.deleted && madeAfter(old)) {
          before.push({ by, value, at: Date.now() });
          continue;
        }
        const first = before.findIndex((l) => l.by === 'here' && l.value === value && l.at >= madeAt);
        if (first >= 0 && before.slice(first).some((l) => l.by === 'housemate' && l.value !== value)) w.problems.push(`${id.slice(-1)} ${field}: ${value} landed again over the housemate's change`);
        if (first >= 0 && field === 'deleted' && !value && before.slice(first).some((l) => l.by === 'housemate')) w.problems.push(`${id.slice(-1)}: one Undo landed twice`);
      }
      before.push({ by, value, at: Date.now() });
    }
    nextEvent = Math.max(nextEvent + 1, Date.now() + (w.rough && roll.chance(0.3) ? roll.upTo(3000) : roll.upTo(200)));
    const { deliver } = w;
    setTimeout(() => {
      if (w.hidden.has(id)) return;
      if (!w.online) return void (w.missed = true);
      w.behind ||= w.missed;
      note(`   realtime ${brief(saved)}`);
      deliver(copy(saved));
    }, nextEvent - Date.now());
    return copy(saved);
  };

  const go = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const leg = () => go(5 + roll.upTo(w.rough && roll.chance(0.25) ? 5000 : 300));
  const wrong = (row: Partial<Row>) => !!row.title?.startsWith('bad') || !!row.notes?.startsWith('bad') || (!!row.deleted && row.id === uuid(2));

  /** The client of one run of the app. Once that has ended nothing leaves it, and no answer reaches it. */
  const client = (run: { ended: boolean }) => {
    const open = new Map<string, number>();
    /** One request: `serve` runs when it reaches the server, and gives the answer. */
    const request = (what: string, ways: readonly string[], serve: () => object, id?: string) => {
      let given: AbortSignal | undefined;
      const send = async (): Promise<unknown> => {
        if (run.ended) return never();
        w.requests++;
        if (id && open.get(id)) w.problems.push(`two requests for ${id.slice(-1)} at once`);
        if (id) open.set(id, 1);
        const over = () => void (id && open.set(id, 0));
        given?.addEventListener('abort', over);
        const way = !w.online ? 'offline' : w.rough ? roll.pick(ways) : 'ok';
        note(`-> ${what} ${way}`);
        const answer = async (value: object) => {
          await leg();
          if (run.ended) return never();
          over();
          note(`<- ${what} ${JSON.stringify(value).slice(0, 60)}`);
          return value;
        };
        await go(w.online ? 5 + roll.upTo(300) : 1);
        if (way === 'offline' || way === 'lost') return answer(LOST);
        if (/^\d/.test(way)) return answer({ data: null, error: { message: `HTTP ${way}` }, status: Number(way) });
        if (way === 'hangs') return never();
        if (way === 'late') await go(15_000 + roll.upTo(25_000));
        else await leg();
        const served = serve();
        if (way === 'late') return never();
        return answer(way === 'unanswered' ? LOST : served);
      };
      const query = {
        select: () => query,
        abortSignal: (signal?: AbortSignal) => ((given = signal), query),
        then: (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => send().then(resolve, reject),
      };
      return query;
    };
    const WRITES = ['ok', 'ok', 'ok', 'ok', 'ok', 'lost', 'unanswered', 'unanswered', 'hangs', 'late', '503', '401', '429'] as const;
    const READS = ['ok', 'ok', 'ok', 'ok', 'ok', 'ok', 'lost', '503', '401'] as const;
    const refuse = () => ({ data: null, error: REFUSED, status: 400 });
    const upsert = (body: Row, options: { ignoreDuplicates?: boolean }) => {
      const row = copy(body);
      if (!options.ignoreDuplicates) w.problems.push('a row written over whatever is there');
      if (row.created_at) w.problems.push(`${row.id.slice(-1)}: a row the server had confirmed is added again`);
      return request(`add ${brief(row)}`, WRITES, () => {
        if (wrong(row)) return refuse();
        return { data: w.rows.has(row.id) ? [] : [land(row.id, row, 'here')], error: null, status: 200 };
      }, row.id);
    };
    const update = (body: Partial<Row>) => {
      const patch = copy(body);
      const where: Partial<Row> = {};
      const query = {
        eq: (column: 'id' | 'updated_at', value: string) => ((where[column] = value), query),
        select: () =>
          request(`change ${where.id!.slice(-1)} ${JSON.stringify(patch)} on ${where.updated_at?.slice(14, 26)}`, WRITES, () => {
            const old = w.rows.get(where.id!);
            if (!old || w.hidden.has(old.id) || old.updated_at !== where.updated_at) return { data: [], error: null, status: 200 };
            if (wrong({ ...old, ...patch })) return refuse();
            return { data: [land(old.id, patch, 'here')], error: null, status: 200 };
          }, where.id),
      };
      return query;
    };
    const select = (_columns?: string, options?: { head?: boolean }) => {
      const tests: ((r: Row) => boolean)[] = [];
      let id: string | undefined;
      let stop: AbortSignal | undefined;
      const query = {
        select: () => query,
        eq: (c: keyof Row, v: unknown) => (c === 'id' && (id = String(v)), tests.push((r) => r[c] === v), query),
        in: (c: keyof Row, v: unknown[]) => (tests.push((r) => v.includes(r[c])), query),
        gt: (c: keyof Row, v: string) => (tests.push((r) => Date.parse(String(r[c])) > Date.parse(v)), query),
        or: () => query,
        order: () => query,
        limit: () => query,
        abortSignal: (signal: AbortSignal) => ((stop = signal), query),
        then: (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) =>
          request(id ? `read ${id.slice(-1)}` : options?.head ? 'count' : 'read all', id ? [...READS, 'hangs'] : READS, () => {
            const data = [...w.rows.values()].filter((r) => !w.hidden.has(r.id) && tests.every((t) => t(r))).map(copy);
            return options?.head ? { data: null, count: data.length, error: null, status: 200 } : { data, error: null, status: 200 };
          }, id).abortSignal(stop).then(resolve, reject),
      };
      return query;
    };
    const channel = () => {
      const c = {
        on: (_e: string, _f: unknown, tell: (payload: unknown) => void) => ((w.deliver = (row) => run.ended || tell({ eventType: 'UPDATE', new: row, old: {} })), c),
        subscribe: () => c,
        unsubscribe: () => {},
      };
      return c;
    };
    return { from: () => ({ select, upsert, update }), channel };
  };
  return Object.assign(w, { land, client, listed, madeAfter });
}
type World = ReturnType<typeof world>;

/** The device's saved copy: what a restart finds again. It holds JSON, as the phone's does. */
function disk(saved: { rows: string; about: string }, run: { ended: boolean }) {
  const store = (key: 'rows' | 'about', value: object) => void (run.ended || (saved[key] = JSON.stringify(value)));
  return {
    getTable: () => JSON.parse(saved.rows) as object,
    getMetadata: () => JSON.parse(saved.about) as object,
    set: (_table: string, changes: { path: string[]; valueAtPath: unknown }[]) => {
      let rows = JSON.parse(saved.rows) as Record<string, unknown>;
      for (const { path, valueAtPath } of changes) {
        if (!path.length) {
          rows = { ...(valueAtPath as object) };
          continue;
        }
        const last = path[path.length - 1];
        const at = path.slice(0, -1).reduce<Record<string, unknown>>((o, key) => (o[key] ??= {}) as Record<string, unknown>, rows);
        if (valueAtPath === undefined || typeof valueAtPath === 'symbol') delete at[last];
        else at[last] = valueAtPath;
      }
      store('rows', rows);
    },
    setMetadata: (_table: string, about: object) => store('about', about),
    deleteTable: () => store('rows', {}),
    deleteMetadata: () => store('about', {}),
  };
}

type Ref = { assign: (v: Partial<Row>) => void; set: (v: Row) => void; peek: () => Row | undefined };

/** The app on this device, from one start to the next. */
function openApp(w: World, group: string, saved: { rows: string; about: string }) {
  const run = { ended: false };
  const supabase = w.client(run);
  const plugin = disk(saved, run);
  configureStoreEnvironment({
    supabase: supabase as never,
    getPersistConfig: () => ({ name: 'household_tasks', plugin, retrySync: true }) as never,
    isOnline: () => w.online,
    isForeground: () => true,
    subscribeReconnect: () => () => {},
    subscribeForeground: () => () => {},
    keyValue: { getItem: () => null, setItem: () => {} },
    randomUUID: () => 'id',
  });
  const store$ = createGroupStore<Row>({ collection: 'household_tasks', storageName: 'household_tasks' })(group);
  store$.get();
  const state$ = syncState(store$ as never) as unknown as { sync: (o?: object) => Promise<void>; getPendingChanges: () => object | undefined; isLoaded: { peek: () => boolean } };
  return {
    at: (id: string) => (store$ as unknown as Record<string, Ref>)[id],
    loaded: () => state$.isLoaded.peek(),
    make: (row: Row, from: string | null) => writeRows(store$ as never, { save: [row], patch: [], from }),
    waiting: () => state$.getPendingChanges() ?? {},
    /** What the app does when it is back online (acquireSyncCoordinator), and once a day with a full pull. */
    catchUp: (full = false) => {
      w.note(full ? 'full pull' : 'catch up');
      void state$.sync(full ? { resetLastSync: true } : undefined);
      void reconcileDeletedRows({ supabase } as never, 'household_tasks', group, store$ as never);
      void reconcileHiddenRows({ supabase } as never, 'household_tasks', group, store$ as never);
    },
    end: () => void (run.ended = true),
  };
}

/** What happened in the last story, for a failing one. */
let lastLog: string[] = [];

async function story(seed: number): Promise<void> {
  const w = world(seed);
  lastLog = w.log;
  const { roll, uuid, note } = w;
  const group = `g${seed}`;
  const ids = [uuid(1), uuid(2), uuid(3)];
  for (const [i, id] of ids.entries()) {
    const at = new Date(Date.now() - 3_600_000).toISOString();
    w.rows.set(id, { id, group_id: group, title: `t${i + 1}`, notes: `n${i + 1}`, tags: ['a'], deleted: false, created_at: at, updated_at: at });
  }
  timers = [];
  const saved = { rows: '{}', about: '{}' };
  let app = openApp(w, group, saved);
  await wait(roll.upTo(6_000));

  let n = 0;
  const isBad = (id: string, field: string, value: unknown) => String(value).startsWith('bad') || (field === 'deleted' && !!value && id === uuid(2));
  const change = (id: string, patch: Partial<Row>) => {
    note(`here: ${id.slice(-1)} ${JSON.stringify(patch)}`);
    for (const [field, value] of Object.entries(patch)) w.listed(w.set, `${id}/${field}`).push({ value, at: Date.now() });
    if (id === w.twin && 'deleted' in patch) w.twinFrom = null;
    w.twinHeld &&= !app.loaded();
    if (id === w.twin && w.twinHeld) for (const field of Object.keys(patch)) w.twinMixed.add(field);
    app.at(id).assign(patch);
  };
  const housemate = (id: string, patch: Partial<Row>) => {
    note(`housemate: ${id.slice(-1)} ${JSON.stringify(patch)}`);
    w.land(id, patch, 'housemate');
  };

  const twin: Row = { id: w.twin, group_id: group, title: 'copy', notes: '', tags: ['c'], deleted: false, created_at: null, updated_at: null };
  const text = () => roll.pick(['title', 'notes'] as const);
  /** A row on screen here, and one a housemate can reach. */
  const here = (run: (id: string, row: Row) => void) => () => {
    const id = roll.pick(ids);
    const row = app.at(id).peek();
    if (row) run(id, row);
  };
  const there = (run: (id: string) => void) => () => {
    const id = roll.pick(ids);
    if (w.rows.get(id)?.deleted === false) run(id);
  };
  const steps: [number, () => void | Promise<void>][] = [
    [6, here((id) => change(id, { [text()]: `v${++n}` }))],
    [1, here((id) => change(id, { title: `v${++n}`, notes: `v${n}` }))],
    [2, here((id) => change(id, { [text()]: `bad${++n}` }))],
    // Back to what it said before.
    [3, here((id) => {
      const field = text();
      const before = w.listed(w.set, `${id}/${field}`);
      const value = before.length > 1 ? before[before.length - 2].value : `${field[0]}${ids.indexOf(id) + 1}`;
      if (before.length && !isBad(id, field, value) && app.at(id).peek()?.[field] !== value) change(id, { [field]: value });
    })],
    [3, here((id, row) => row.deleted || change(id, { deleted: true }))],
    [4, here((id, row) => row.deleted && w.set.get(`${id}/deleted`)?.length && change(id, { deleted: false }))],
    [2, () => {
      const id = uuid(ids.length + 1);
      ids.push(id);
      const row = { id, group_id: group, title: `new${++n}`, notes: '', tags: ['b'], deleted: false, created_at: null, updated_at: null };
      note(`here: new ${id.slice(-1)} ${row.title}`);
      for (const field of FIELDS) w.listed(w.set, `${id}/${field}`).push({ value: row[field], at: Date.now() });
      app.at(id).set(row);
    }],
    [3, () => {
      const row = app.at(w.twin).peek();
      if (row && !row.deleted) return;
      // Over a deleted one that is still here it is an Undo.
      w.twinFrom = row ? null : (app.at(uuid(1)).peek()?.updated_at ?? '');
      note(`here: new ${w.twin.slice(-1)} (twin) from ${w.twinFrom?.slice(14, 26)}`);
      for (const field of FIELDS) w.listed(w.set, `${w.twin}/${field}`).push({ value: twin[field], at: Date.now() });
      if (!row) {
        w.twinHeld = !app.loaded();
        w.twinMixed.clear();
      }
      app.make(twin, w.twinFrom);
      if (!ids.includes(w.twin)) ids.push(w.twin);
    }],
    [2, () => {
      if (w.rows.has(w.twin)) return;
      housemate(w.twin, { ...twin, updated_at: undefined });
      if (!ids.includes(w.twin)) ids.push(w.twin);
    }],
    [4, there((id) => housemate(id, { [text()]: `h${++n}` }))],
    [1, there((id) => id === uuid(2) || housemate(id, { deleted: true }))],
    [1, there((id) => {
      note(`housemate: hides ${id.slice(-1)}`);
      w.land(id, {}, 'housemate');
      w.hidden.add(id);
    })],
    [2, () => {
      w.online = !w.online;
      note(w.online ? 'online' : 'offline');
      if (w.online) app.catchUp();
    }],
    [2, () => app.catchUp()],
    [1, () => app.catchUp(true)],
    [2, () => {
      note('restart');
      w.restartAt = Date.now();
      w.twinHeld &&= !app.loaded();
      app.end();
      app = openApp(w, group, saved);
    }],
    [1, () => {
      w.skew -= roll.upTo(120_000);
      w.behind = true;
      note(`the server clock is now ${w.skew} ms off`);
    }],
    [4, () => wait(roll.upTo(3_000))],
    [2, () => wait(roll.upTo(60_000))],
  ];
  const bag = steps.flatMap(([times, run]) => Array.from({ length: times }, () => run));
  for (let i = 0; i < STEPS; i++) {
    await roll.pick(bag)();
    // Changes of the same moment are one change to the store, so one refused field takes its company along.
    await wait(roll.chance(0.3) ? 1 : roll.upTo(500) + 1);
  }

  note('calm');
  w.rough = false;
  w.online = true;
  app.catchUp();
  await wait(120_000);
  // A refused delete, too, comes back with that pull.
  app.catchUp(w.behind || w.oldServer || writeFailures$.peek().length > 0);
  await wait(30_000);
  const requests = w.requests;
  await wait(120_000);

  check(w, ids, app);
  expect(w.requests, 'silence at the end').toBe(requests);
  expect(w.requests, 'requests in all').toBeLessThan(150);
}

function check(w: World, ids: string[], app: ReturnType<typeof openApp>): void {
  expect(w.problems.join('; ')).toBe('');
  expect(Object.keys(app.waiting()), `nothing waits ${JSON.stringify(app.waiting())}`).toEqual([]);
  const reported = new Set(writeFailures$.peek().map((f) => f.id));
  for (const id of ids) {
    const name = id.slice(-1);
    const server = w.rows.get(id);
    const local = app.at(id).peek();
    if (!server) {
      expect(reported.has(id), `row ${name} is on the server, or was refused and reported`).toBe(true);
      continue;
    }
    // A copy that the server refused to add stays on this screen, as every refused new row does.
    if (w.hidden.has(id) && id === w.twin && reported.has(id)) continue;
    if (w.hidden.has(id)) expect(local, `${name}: hidden, so gone here`).toBeUndefined();
    else if (!local) expect(server.deleted, `${name}: gone here, so deleted there`).toBe(true);
    for (const field of FIELDS) {
      const what = `${name} ${field}`;
      const set = w.listed(w.set, `${id}/${field}`);
      const landed = w.listed(w.landed, `${id}/${field}`);
      const now = server[field];
      if (local) {
        // What the server refused stays on this screen.
        if (!reported.has(id)) expect(local[field], `${what}: the same here and there`).toEqual(now);
      }
      if (!set.length || reported.has(id)) continue;
      const last = set[set.length - 1];
      const since = landed.filter((l) => l.at >= last.at);
      // The last word is this device's, or a housemate's from after it.
      if (now === last.value) continue;
      if (field !== 'deleted' && server.deleted) continue;
      // Hidden and removed here both mean gone from this screen.
      if (w.hidden.has(id) && w.set.get(`${id}/deleted`)?.at(-1)?.value === true) continue;
      // An Undo leaves a copy alone that the housemate made or changed.
      const theirs = id === w.twin && FIELDS.some((f) => w.landed.get(`${id}/${f}`)?.some((l) => l.by === 'housemate'));
      if (theirs && field === 'deleted' && last.value === true) continue;
      if (id === w.twin && field === 'deleted' && w.restartAt >= (set.filter((c) => c.value === true).at(-1)?.at ?? Infinity) && !w.madeAfter(server)) continue;
      const deletedAt = (w.landed.get(`${id}/deleted`) ?? []).some((l) => l.value === true && l.by === 'here');
      if (field !== 'deleted' && deletedAt) continue;
      const newest = landed[landed.length - 1];
      // What a copy was made with gives way to the one that was there.
      const made = id === w.twin && (last.value === (field === 'title' ? 'copy' : '') || w.twinMixed.has(field));
      const fresh = !made && set.filter((c) => c.value === last.value).length === 1 && field !== 'deleted' && !/^[tn]\d$/.test(String(last.value));
      expect(newest?.by, `${what}: ${String(now)} instead of the last change from here, ${String(last.value)}`).toBe('housemate');
      if (fresh) expect(since.some((l) => l.by === 'here' && l.value === last.value), `${what}: ${String(last.value)} was dropped and not reported`).toBe(true);
    }
    if (id === w.twin && server.deleted && w.set.get(`${id}/deleted`)?.at(-1)?.value === false && !w.hidden.has(id) && !reported.has(id)) {
      const madeAt = w.set.get(`${id}/deleted`)!.at(-1)!.at;
      const since = w.landed.get(`${id}/deleted`)!.some((l) => l.at >= madeAt);
      expect(since || !w.madeAfter(server), `${name}: made after the delete, so it is there`).toBe(true);
    }
    // Only an Undo brings a row back.
    const deletes = w.landed.get(`${id}/deleted`) ?? [];
    if (deletes.some((l) => l.value === true) && !(w.set.get(`${id}/deleted`) ?? []).some((c) => c.value === false)) expect(server.deleted, `${name}: never revived by an edit`).toBe(true);
  }
}

describe('random changes over a random network', () => {
  beforeEach(() => {
    useStoryClock();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const only = process.env.STORY ? [Number(process.env.STORY)] : null;
  const [from, to] = (process.env.STORIES ?? `0-${STORIES}`).split('-').map(Number);
  it('end with the device and the server in agreement', async () => {
    const failed: string[] = [];
    for (const seed of only ?? Array.from({ length: to - from }, (_, i) => from + i)) {
      dismissWriteFailures();
      try {
        await story(seed);
      } catch (error) {
        failed.push(`story ${seed}: ${(error as Error).message.split('\n')[0]}${only ? `\n${(error as Error).message}\n${lastLog.join('\n')}` : ''}`);
      }
    }
    expect(failed).toEqual([]);
  });
});
