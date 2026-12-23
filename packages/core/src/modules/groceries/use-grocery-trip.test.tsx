// @vitest-environment jsdom

// Today's shop as both Groceries screens run it: which day it writes, who
// writes it, and that no tick is left out of the total.
import { act, cleanup, renderHook } from '@testing-library/react';
import { observable } from '@legendapp/state';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { GroceryItem, GrocerySession } from '../../types';

const h = vi.hoisted(() => ({
  day: '2026-12-23',
  redraw: new Set<() => void>(),
  rows: new Map<string, GrocerySession>(),
  /** The list as the server has it. */
  items: [] as GroceryItem[],
  synced: [] as { id: string; cents: number; override: number | null }[],
  gate: null as Promise<void> | null,
  readGate: null as Promise<void> | null,
  fail: false,
  realtime: null as null | ((payload: Record<string, unknown>) => void),
}));

vi.mock('../../hooks/use-today', async () => {
  const { useReducer, useEffect } = await import('react');
  return {
    useToday: () => {
      const [, redraw] = useReducer((n: number) => n + 1, 0);
      useEffect(() => {
        h.redraw.add(redraw);
        return () => void h.redraw.delete(redraw);
      }, []);
      return h.day;
    },
  };
});
vi.mock('../../data/group-realtime', () => ({
  useGroupTableRealtime: (o: { onChange: (p: Record<string, unknown>) => void }) => { h.realtime = o.onChange; },
}));
vi.mock('./grocery-sessions', async (real) => ({
  ...(await real<typeof import('./grocery-sessions')>()),
  readTodaySession: vi.fn(async () => {
    const row = h.rows.get(h.day) ?? null;
    await h.readGate;
    return row;
  }),
  updateSession: vi.fn(async (_c: unknown, id: string, patch: object) => {
    if (h.fail) return null;
    const [day, row] = [...h.rows].find(([, r]) => r.id === id)!;
    h.rows.set(day, { ...row, ...patch });
    return h.rows.get(day);
  }),
  reopenTrip: vi.fn(async (_c: unknown, s: GrocerySession) => {
    const stored = h.rows.get(s.session_date)!;
    if (stored.closed_at !== s.closed_at) return null;
    h.rows.set(s.session_date, { ...stored, carried_cents: effectiveSessionTotal(s), summed_total_cents: 0, receipt_total_cents: null, override_total_cents: null, closed_at: null });
    return h.rows.get(s.session_date);
  }),
  readGotItems: vi.fn(async () => h.items.filter((i) => i.status === 'bought')),
  saveTripTotal: vi.fn(async (_c: unknown, s: GrocerySession, cents: number) => {
    await h.gate;
    if (h.fail) throw new Error('offline');
    const stored = h.rows.get(s.session_date)!;
    if (stored.summed_total_cents !== s.summed_total_cents) return null;
    if (stored.summed_total_cents === cents) return s;
    h.rows.set(s.session_date, { ...stored, summed_total_cents: cents });
    return h.rows.get(s.session_date);
  }),
  syncTripLine: vi.fn(async (_c: unknown, s: GrocerySession) => {
    h.synced.push({ id: s.id, cents: s.summed_total_cents, override: s.override_total_cents });
    return { session: s, saved: true };
  }),
}));

import { configureLocalPrefs } from '../../local-prefs';
import { resetReachForTests, setDeviceOnline } from '../../data/reach';
import { effectiveSessionTotal, readTodaySession } from './grocery-sessions';
import { clearGroceryTripsForTests, tripChangedByMe, TRIP_SETTLE_MS, useGroceryTrip } from './use-grocery-trip';

const ME = 'me';
const session = (day: string, over: Partial<GrocerySession> = {}): GrocerySession => ({
  id: `s-${day}`, group_id: 'g', session_date: day, summed_total_cents: 0, override_total_cents: null, receipt_total_cents: null,
  retailer: null, receipt_path: null, receipt_name: null, tracking: 'on', cost_item_id: 'cost', closed_at: null, created_by: ME,
  created_at: '', updated_at: '', ...over,
});
const got = (id: string, cents: number, over: Partial<GroceryItem> = {}): GroceryItem =>
  ({ id, name: id, status: 'bought', last_purchased_at: h.day, last_price: cents, price_cents: null, updated_at: 't0', updated_by: ME, created_by: ME, ...over }) as GroceryItem;

const getClient = () => ({}) as SupabaseClient;
const noPrice = () => null;
const patchRow = vi.fn();
const byId = (items: GroceryItem[]) => Object.fromEntries(items.map((i) => [i.id, i]));
/** A phone whose list says what the server's says, unless `server` says otherwise. */
const open = (items: GroceryItem[], { userId = ME, server = items }: { userId?: string | null; server?: GroceryItem[] } = {}) => {
  h.items = server;
  const items$ = observable<Record<string, GroceryItem>>(byId(items));
  const view = renderHook((p: { items: GroceryItem[] }) => useGroceryTrip({ getClient, groupId: 'g', userId, items$, items: p.items, priceFor: noPrice, ready: true, patchRow }), {
    initialProps: { items },
  });
  /** The list changes, here and on the server. */
  const list = (next: GroceryItem[], onServer = next) => {
    h.items = onServer;
    items$.set(byId(next));
    view.rerender({ items: next });
  };
  return { ...view, list };
};
const settle = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
/** Long enough for a total that differs from the cart to be looked into. */
const settleApart = async () => {
  await settle();
  await settle(TRIP_SETTLE_MS);
  await settle(100);
};

beforeEach(() => {
  vi.useFakeTimers();
  clearGroceryTripsForTests();
  h.day = '2026-12-23';
  h.rows.clear();
  h.items = [];
  h.synced.length = 0;
  h.gate = null;
  h.readGate = null;
  h.fail = false;
  patchRow.mockClear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('useGroceryTrip', () => {
  it("a list left open overnight leaves yesterday's shop alone and asks about today's", async () => {
    h.rows.set('2026-12-23', session('2026-12-23', { summed_total_cents: 2300 }));
    const yesterday = got('milk', 2300);
    const view = open([yesterday]);
    await settle();
    expect(view.result.current.session?.id).toBe('s-2026-12-23');

    h.day = '2026-12-24';
    act(() => h.redraw.forEach((r) => r()));
    view.list([yesterday, got('eggs', 1600)]);
    await settle();
    expect(view.result.current.session).toBeNull();
    expect(view.result.current.sessionKnown).toBe(true);
    expect(view.result.current.trip.cents).toBe(1600);
    expect(h.rows.get('2026-12-23')!.summed_total_cents).toBe(2300);
    expect(h.synced).toEqual([]);
    // Yesterday's item is at home now.
    expect(patchRow).toHaveBeenCalledWith('milk', expect.objectContaining({ status: 'have', last_purchased_at: null }));
  });

  it('counts a tick made while the echo of the one before lands', async () => {
    h.rows.set(h.day, session(h.day));
    const view = open([]);
    await settle();
    // First tick, saving; then its echo from the server and the second tick, together.
    let release!: () => void;
    h.gate = new Promise((r) => { release = r; });
    view.list([got('milk', 1900)]);
    await settle();
    act(() => h.realtime!({ eventType: 'UPDATE', new: { ...session(h.day), summed_total_cents: 0 } }));
    view.list([got('milk', 1900, { updated_at: 't1' }), got('eggs', 400)]);
    await act(async () => { release(); await h.gate; });
    await settle();
    expect(h.rows.get(h.day)!.summed_total_cents).toBe(2300);
    expect(view.result.current.session?.summed_total_cents).toBe(2300);
  });

  it("leaves another member's tick for them to write, and writes it when they did not", async () => {
    h.rows.set(h.day, session(h.day));
    const view = open([]);
    await settle();
    view.list([got('milk', 500, { updated_at: 't1', updated_by: 'noa', created_by: 'noa' })]);
    await settle();
    expect(h.synced).toEqual([]);
    expect(view.result.current.trip.cents).toBe(500);
    await settleApart();
    expect(h.rows.get(h.day)!.summed_total_cents).toBe(500);
  });

  it('two devices that price an item differently do not take turns writing', async () => {
    h.rows.set(h.day, session(h.day, { summed_total_cents: 400 }));
    open([got('milk', 500, { updated_by: 'noa' })]);
    await settleApart();
    expect(h.rows.get(h.day)!.summed_total_cents).toBe(500);
    const theirs = { ...h.rows.get(h.day)!, summed_total_cents: 450 };
    h.rows.set(h.day, theirs);
    act(() => h.realtime!({ eventType: 'UPDATE', new: theirs }));
    await settleApart();
    expect(h.rows.get(h.day)!.summed_total_cents).toBe(450);
  });

  it("a list that slept through the morning does not take the other person's shop to zero", async () => {
    const yesterday = got('milk', 2300);
    const view = open([yesterday]);
    await settle();
    // Noon the next day: the session is read before this list hears of anything.
    h.day = '2026-12-24';
    const again = { ...yesterday, last_purchased_at: h.day, updated_at: 't9', updated_by: 'noa' };
    h.rows.set(h.day, session(h.day, { summed_total_cents: 2300 }));
    h.items = [again, got('bread', 600, { last_purchased_at: '2026-12-23' })];
    act(() => h.redraw.forEach((r) => r()));
    await settleApart();
    expect(h.synced).toEqual([]);
    expect(h.rows.get(h.day)!.summed_total_cents).toBe(2300);
    // What it holds as yesterday's was got again today: nothing to tidy up.
    expect(patchRow).not.toHaveBeenCalled();
    view.list([again, got('bread', 600, { last_purchased_at: '2026-12-23' })]);
    await settle();
    expect(patchRow.mock.calls.map(([id]) => id)).toEqual(['bread']);
  });

  it('ending the shop takes in a tick that is still being saved', async () => {
    h.rows.set(h.day, session(h.day));
    const view = open([]);
    await settle();
    view.list([got('milk', 700)]);
    let done!: Promise<unknown>;
    act(() => { done = view.result.current.saveSession({ closed_at: 'now' }); });
    await settle();
    await done;
    expect(h.rows.get(h.day)).toMatchObject({ closed_at: 'now', summed_total_cents: 700 });
  });

  it('writes a typed total to Costs, and puts it back when it cannot be saved', async () => {
    h.rows.set(h.day, session(h.day, { summed_total_cents: 500 }));
    const view = open([got('milk', 500)]);
    await settle();
    await act(async () => { await view.result.current.saveSession({ override_total_cents: 900 }); });
    expect(h.synced).toEqual([{ id: `s-${h.day}`, cents: 500, override: 900 }]);
    h.fail = true;
    await act(async () => { expect(await view.result.current.saveSession({ override_total_cents: 100 })).toBeNull(); });
    expect(view.result.current.session?.override_total_cents).toBe(900);
  });

  // HOUP-1146: tick, Done, then two more things that day: they never reached Costs.
  describe('a second shop on the same day', () => {
    const atHome = got('milk', 1900, { status: 'have', last_purchased_at: null });
    const done = (over: Partial<GrocerySession> = {}) => h.rows.set(h.day, session(h.day, { closed_at: 'noon', summed_total_cents: 1900, carried_cents: 0, ...over }));
    const total = () => effectiveSessionTotal(h.rows.get(h.day)!);

    it('opens the trip again and goes on from the total it had', async () => {
      done();
      const view = open([atHome]);
      await settle();
      view.list([atHome, got('eggs', 400)]);
      await settle();
      expect(h.rows.get(h.day)).toMatchObject({ closed_at: null, carried_cents: 1900, summed_total_cents: 400 });
      expect(total()).toBe(2300);
      expect(h.synced.at(-1)).toMatchObject({ cents: 400 });
      expect(view.result.current.session?.closed_at).toBeNull();
      // And a third: Done freezes the day's total, and the next tick carries all of it.
      await act(async () => { await view.result.current.saveSession({ closed_at: 'three' }); });
      const both = [atHome, got('eggs', 400, { status: 'have', last_purchased_at: null })];
      view.list(both);
      await settle();
      expect([total(), h.rows.get(h.day)!.closed_at]).toEqual([2300, 'three']);
      view.list([...both, got('bread', 500)]);
      await settle();
      expect(total()).toBe(2800);
    });

    it("carries a receipt or a typed total, so the second shop adds to what was paid", async () => {
      done({ receipt_total_cents: 2150 });
      const view = open([atHome]);
      await settle();
      view.list([atHome, got('eggs', 400)]);
      await settle();
      expect(total()).toBe(2550);
    });

    it('counts a tick made before the finished trip was known here', async () => {
      done();
      let release!: () => void;
      h.readGate = new Promise((r) => { release = r; });
      const view = open([atHome]);
      view.list([atHome, got('eggs', 400)]);
      await act(async () => { release(); await h.readGate; });
      h.readGate = null;
      await settle();
      expect(total()).toBe(2300);
    });

    it('stays done when Done itself moves the items home, when somebody else ticks, and when Done is undone', async () => {
      h.rows.set(h.day, session(h.day, { summed_total_cents: 0, carried_cents: 0 }));
      const view = open([]);
      await settle();
      view.list([got('milk', 1900)]);
      await act(async () => { await view.result.current.saveSession({ closed_at: 'noon' }); });
      view.list([atHome]);
      await settle();
      expect(h.rows.get(h.day)).toMatchObject({ closed_at: 'noon', summed_total_cents: 1900 });
      view.list([atHome, got('eggs', 400, { updated_at: 't1', updated_by: 'noa' })]);
      await settle();
      expect(h.rows.get(h.day)!.closed_at).toBe('noon');
      act(() => void view.result.current.saveSession({ closed_at: null }));
      view.list([got('milk', 1900)]);
      await settle();
      expect(h.rows.get(h.day)).toMatchObject({ closed_at: null, carried_cents: 0, summed_total_cents: 1900 });
    });

    it('leaves the trip done on a server that cannot keep the first total', async () => {
      done({ carried_cents: undefined });
      const view = open([atHome]);
      await settle();
      view.list([atHome, got('eggs', 400)]);
      await settle();
      expect(h.rows.get(h.day)).toMatchObject({ closed_at: 'noon', summed_total_cents: 1900 });
    });
  });

  it('writes nothing for a shop that is done or not tracked', async () => {
    h.rows.set(h.day, session(h.day, { closed_at: 'now', summed_total_cents: 700 }));
    const view = open([got('milk', 700)]);
    await settle();
    view.list([got('milk', 700, { status: 'have', last_purchased_at: null, updated_at: 't0' })]);
    await settle();
    expect(h.synced).toEqual([]);
  });

  it.each([
    ['a session made meanwhile', null, { eventType: 'INSERT', new: session('2026-12-23') }, 's-2026-12-23'],
    ['a session removed meanwhile', session('2026-12-23'), { eventType: 'DELETE', old: { id: 's-2026-12-23' } }, undefined],
  ] as const)('%s wins over an older read that lands after it', async (_why, stored, payload, id) => {
    let release!: () => void;
    h.readGate = new Promise((r) => { release = r; });
    if (stored) h.rows.set(h.day, stored);
    const view = open([]);
    if (stored) act(() => h.realtime!({ eventType: 'INSERT', new: stored }));
    act(() => h.realtime!(payload));
    await act(async () => { release(); await h.readGate; });
    await settle();
    expect(view.result.current.session?.id).toBe(id);
  });

  it("another day's session never shows as today's", async () => {
    const view = open([]);
    await settle();
    act(() => h.realtime!({ eventType: 'UPDATE', new: session('2026-12-22') }));
    expect(view.result.current.session).toBeNull();
  });

  it('writes the same total once', async () => {
    h.rows.set(h.day, session(h.day));
    const view = open([got('milk', 100)]);
    await settleApart();
    view.list([got('milk', 100, { updated_at: 't1' })]);
    act(() => h.realtime!({ eventType: 'UPDATE', new: h.rows.get(h.day) }));
    await settleApart();
    expect(h.synced).toHaveLength(1);
  });

  it('a failed save is tried once, then again with the next change', async () => {
    h.rows.set(h.day, session(h.day));
    h.fail = true;
    const view = open([got('milk', 100)]);
    await settleApart();
    h.fail = false;
    expect(h.rows.get(h.day)!.summed_total_cents).toBe(0);
    view.list([got('milk', 100), got('eggs', 200)]);
    await settle();
    expect(h.rows.get(h.day)!.summed_total_cents).toBe(300);
  });
});

describe('tripChangedByMe', () => {
  const at = (cents: number, updatedAt: string | null) => new Map([['a', { got: cents > 0, cents, updatedAt }]]);
  const row = (over: Partial<GroceryItem>) => [{ id: 'a', updated_by: 'noa', created_by: ME, ...over } as GroceryItem];

  it.each([
    ['a tap here, not saved yet', at(0, 't0'), at(5, 't0'), row({}), true],
    ['a new row made here', new Map(), at(5, null), row({ updated_by: null }), true],
    ['my widget', at(0, 't0'), at(5, 't1'), row({ updated_by: ME }), true],
    ['the Assistant, which names nobody', at(0, 't0'), at(5, 't1'), row({ updated_by: null }), true],
    ['someone else', at(0, 't0'), at(5, 't1'), row({}), false],
    ['no change to the total', at(5, 't0'), at(5, 't0'), row({}), false],
  ])('%s', (_why, before, after, items, mine) => {
    expect(tripChangedByMe(before, after, items, ME)).toBe(mine);
  });

});

// HOUP-1117: the shop may be done by now, and writing a total from an old copy
// would put its cost line back, or empty it.
describe('a shop kept on this device', () => {
  const kept = new Map<string, string>();
  beforeEach(() => {
    kept.clear();
    configureLocalPrefs({ getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v), removeItem: (k) => void kept.delete(k), keys: () => [...kept.keys()] });
  });
  afterEach(() => configureLocalPrefs(null));

  /** The app saw today's shop, and starts again later. */
  const seenThenRestarted = async () => {
    h.rows.set(h.day, session(h.day, { summed_total_cents: 450 }));
    const first = open([got('milk', 450)]);
    await settle();
    first.unmount();
    clearGroceryTripsForTests();
    h.synced.length = 0;
  };

  it('is shown with no connection, and no total is written from it', async () => {
    await seenThenRestarted();
    vi.mocked(readTodaySession).mockRejectedValue(new Error('Network request failed'));
    const view = open([got('milk', 450)]);
    await settleApart();
    view.list([got('milk', 450), got('eggs', 700)]);
    await settleApart();
    expect(view.result.current.session?.id).toBe(`s-${h.day}`);
    expect(view.result.current.sessionKnown).toBe(false);
    expect(h.synced).toEqual([]);
    expect(h.rows.get(h.day)!.summed_total_cents).toBe(450);
    vi.mocked(readTodaySession).mockImplementation(async () => h.rows.get(h.day) ?? null);
  });

  it('takes a change once the server answers, also when nothing told it that the server is back', async () => {
    await seenThenRestarted();
    vi.mocked(readTodaySession).mockRejectedValueOnce(new Error('500'));
    const view = open([got('milk', 450)]);
    await settle();
    expect(view.result.current.sessionKnown).toBe(false);
    let saved: GrocerySession | null = null;
    await act(async () => { saved = await view.result.current.saveSession({ override_total_cents: 999 }); });
    expect(saved).toMatchObject({ override_total_cents: 999 });
    expect(view.result.current.sessionKnown).toBe(true);
  });

  it('saves quick changes in the order they were made', async () => {
    await seenThenRestarted();
    vi.mocked(readTodaySession).mockRejectedValueOnce(new Error('500'));
    const view = open([got('milk', 450)]);
    await settle();
    // The first change's read is the slow one.
    const row = h.rows.get(h.day)!;
    vi.mocked(readTodaySession).mockImplementationOnce(() => new Promise((done) => setTimeout(() => done(row), 500)));
    await act(async () => {
      void view.result.current.saveSession({ override_total_cents: 1000 });
      void view.result.current.saveSession({ override_total_cents: 1200 });
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(h.rows.get(h.day)!.override_total_cents).toBe(1200);
  });

  it('Done moves nothing while the server cannot say what shop there is, and closes it once it can', async () => {
    await seenThenRestarted();
    patchRow.mockClear();
    vi.mocked(readTodaySession).mockRejectedValueOnce(new Error('500')).mockRejectedValueOnce(new Error('500'));
    const view = open([got('milk', 450)]);
    await settle();
    let done: unknown;
    await act(async () => { done = await view.result.current.finish(); });
    expect(done).toBeNull();
    expect(patchRow).not.toHaveBeenCalled();
    await act(async () => { done = await view.result.current.finish(); });
    expect(done).toMatchObject({ count: 1 });
    expect(h.rows.get(h.day)!.closed_at).toBeTruthy();
  });

  it('counts what went in the cart after somebody else finished the shop that still showed as open', async () => {
    await seenThenRestarted();
    h.rows.set(h.day, { ...h.rows.get(h.day)!, carried_cents: 0, closed_at: '2026-12-23T01:00:00Z' });
    vi.mocked(readTodaySession).mockRejectedValueOnce(new Error('500'));
    const view = open([]);
    await settle();
    view.list([got('eggs', 700)]);
    await act(async () => { await view.result.current.syncNow(); });
    await act(async () => { await view.result.current.finish(); });
    expect(h.rows.get(h.day)).toMatchObject({ carried_cents: 450, summed_total_cents: 700 });
    expect(h.rows.get(h.day)!.closed_at).toBeTruthy();
  });

  it('leaves a shop alone that was finished since, when the change was made on the open one', async () => {
    await seenThenRestarted();
    h.rows.set(h.day, { ...h.rows.get(h.day)!, closed_at: '2026-12-23T01:00:00Z' });
    vi.mocked(readTodaySession).mockRejectedValueOnce(new Error('500'));
    const view = open([got('milk', 450)]);
    await settle();
    let saved: unknown;
    await act(async () => { saved = await view.result.current.saveSession({ override_total_cents: 999 }); });
    expect(saved).toBeNull();
    expect(h.rows.get(h.day)!.override_total_cents).toBeNull();
    expect(view.result.current.session?.closed_at).toBeTruthy();
  });

  it('Done still moves the list out of reach when nobody tracks the shop', async () => {
    await seenThenRestarted();
    h.rows.set(h.day, { ...h.rows.get(h.day)!, tracking: 'skipped' });
    const first = open([got('milk', 450)]);
    await settle();
    first.unmount();
    clearGroceryTripsForTests();
    patchRow.mockClear();
    vi.mocked(readTodaySession).mockRejectedValueOnce(new Error('500')).mockRejectedValueOnce(new Error('500'));
    const view = open([got('milk', 450)]);
    await settle();
    let done: unknown;
    await act(async () => { done = await view.result.current.finish(); });
    expect(done).toMatchObject({ count: 1 });
    expect(patchRow).toHaveBeenCalledTimes(1);
  });

  it('is read again when the server is back', async () => {
    await seenThenRestarted();
    setDeviceOnline(false);
    vi.mocked(readTodaySession).mockRejectedValueOnce(new Error('Network request failed'));
    const view = open([got('milk', 450)]);
    await settle();
    expect(view.result.current.sessionKnown).toBe(false);
    await act(async () => setDeviceOnline(true));
    await settle(60_000);
    expect(view.result.current.sessionKnown).toBe(true);
    resetReachForTests();
  });

  it('gives way to what the server says, also when the shop is gone', async () => {
    await seenThenRestarted();
    h.rows.clear();
    const view = open([]);
    expect(view.result.current.session?.id).toBe(`s-${h.day}`);
    await settle();
    expect(view.result.current.session).toBeNull();
    expect(view.result.current.sessionKnown).toBe(true);
    view.unmount();
    clearGroceryTripsForTests();
    expect(open([]).result.current.session).toBeNull();
  });
});
