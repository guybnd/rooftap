// @vitest-environment jsdom
// The Health data page and the sync behind it, on a pretend phone and server.
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { configureLocalPrefs, readLocalPrefJson } from '../../local-prefs';
import type { PhoneHealth, PhoneHealthKind, PhoneReading } from './phone-health';

const st = vi.hoisted(() => ({
  tables: { health_workouts: [] as Record<string, unknown>[], health_days: [] as Record<string, unknown>[] },
  cut: null as string | null,
  rpc: [] as string[],
  fail: null as string | null,
  pulled: 0,
  sure: true,
}));
const says = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));
vi.mock('../../app-toast', () => ({ appToast: says }));
vi.mock('../recipes/use-cooks', () => ({ onCooked: () => () => {} }));
vi.mock('../../data/create-group-store', () => ({ createGroupStore: () => () => ({}), syncStoreNow: () => void (st.pulled += 1) }));
vi.mock('../../dialog-store', async (original) => ({ ...(await original<object>()), dialog: { confirm: async () => st.sure } }));
vi.mock('../../data/store-environment', () => {
  type Table = keyof typeof st.tables;
  const from = (table: Table) => ({
    select: () => {
      const q = { eq: () => q, maybeSingle: async () => ({ data: { health_disconnected_at: st.cut }, error: null }), gte: async () => (st.fail ? { data: null, error: new Error(st.fail) } : { data: structuredClone(st.tables[table]), error: null }) };
      return q;
    },
    upsert: async (rows: { id: string }[]) => {
      for (const row of rows) st.tables[table] = [...st.tables[table].filter((r) => r.id !== row.id), row];
      return { error: null };
    },
    update: (patch: object) => ({
      in: async (_: string, ids: string[]) => {
        st.tables[table] = st.tables[table].map((r) => (ids.includes(r.id as string) ? { ...r, ...patch } : r));
        return { error: null };
      },
    }),
  });
  const rpc = async (name: string) => {
    st.rpc.push(name);
    if (st.fail) return { error: new Error(st.fail) };
    for (const t of Object.keys(st.tables) as Table[]) st.tables[t] = st.tables[t].map((r) => ({ ...r, deleted: true }));
    return { error: null };
  };
  return { getStoreEnvironment: () => ({ supabase: { from, rpc }, isOnline: () => true }) };
});

import { usePhoneHealthSettings, usePhoneHealthSync } from './use-phone-health';

const hoursAgo = (h: number) => new Date(Date.now() - h * 3600_000).toISOString();
const reading = (): PhoneReading => ({ workouts: [{ type: 56, start: hoursAgo(50), end: hoursAgo(49.5), metres: 5200 }] });

function pretendPhone(over: Partial<PhoneHealth> = {}) {
  let given: PhoneHealthKind[] = [];
  const phone = {
    name: 'Health Connect',
    status: vi.fn(async () => 'ready' as const),
    granted: vi.fn(async () => given),
    ask: vi.fn(async (kinds: readonly PhoneHealthKind[]) => (given = [...new Set([...given, ...kinds])])),
    read: vi.fn(async (kinds: readonly PhoneHealthKind[]): Promise<PhoneReading> => (kinds.includes('workouts') ? reading() : {})),
    open: vi.fn(),
    mayAddMeals: vi.fn(async () => false),
    askMeals: vi.fn(async () => false),
    addMeal: vi.fn(async () => {}),
  };
  Object.assign(phone, over);
  return { phone, takeBack: () => (given = []) };
}

const kept = new Map<string, string>();
const later = () => act(async () => void (await new Promise((r) => setTimeout(r, 5))));
const page = async (phone: PhoneHealth) => {
  const r = renderHook(() => usePhoneHealthSettings({ phone, groupId: 'g', currentUserId: 'u' }));
  await waitFor(() => expect(r.result.current).not.toBeNull());
  return { ...r, now: () => r.result.current!, turn: (at: number, on: boolean) => act(async () => r.result.current!.rows[at].onChange(on)) };
};

beforeEach(async () => {
  // Leaves what an earlier test kept: the page's own way out.
  st.fail = null;
  st.sure = true;
  const p = await page(pretendPhone().phone);
  if (p.now().disconnect) act(() => p.now().disconnect!());
 await later();
  p.unmount();
  st.tables = { health_workouts: [], health_days: [] };
  Object.assign(st, { rpc: [], pulled: 0, cut: null });
  vi.clearAllMocks();
  kept.clear();
  configureLocalPrefs({ getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v), removeItem: (k) => void kept.delete(k), keys: () => [...kept.keys()] });
});

describe('Health data', () => {
  it('asks for one kind, reads it, and says when', async () => {
    const { phone } = pretendPhone();
    const p = await page(phone);
    expect(p.now()).toMatchObject({ last: null, update: null, disconnect: null, access: null, description: 'From Health Connect on this phone. Only you see it.' });
    expect(phone.ask).not.toHaveBeenCalled();
    await p.turn(0, true);
    await waitFor(() => expect(p.now().last).toBe('Last update: just now'));
    expect(phone.ask).toHaveBeenCalledWith(['workouts']);
    expect(phone.read.mock.calls[0][0]).toEqual(['workouts']);
    expect(st.tables.health_workouts).toMatchObject([{ kind: 'run', minutes: 30, distance_m: 5200, source: 'health-connect' }]);
    expect(st.pulled).toBe(2);
    expect(p.now().rows.map((r) => r.checked)).toEqual([true, false, false]);
  });

  it('leaves a switch off when the phone says no, and shows the way to the setting', async () => {
    const { phone } = pretendPhone({ ask: vi.fn(async () => []) });
    const p = await page(phone);
    await p.turn(1, true);
    expect(p.now().rows[1].checked).toBe(false);
    expect(p.now().access?.label).toBe('Open Health Connect');
    expect(readLocalPrefJson('health.phone')).toBeNull();
    expect(phone.read).not.toHaveBeenCalled();
  });

  it('never brings back a workout deleted here, until its switch is turned on again', async () => {
    const { phone } = pretendPhone();
    const held = reading();
    phone.read.mockImplementation(async () => structuredClone(held));
    const p = await page(phone);
    await p.turn(0, true);
    st.tables.health_workouts[0].deleted = true;
    await act(async () => p.now().update!());
    expect(st.tables.health_workouts[0].deleted).toBe(true);
    await p.turn(0, false);
    await p.turn(0, true);
    expect(st.tables.health_workouts[0].deleted).toBe(false);
  });

  it('leaves a deleted workout deleted when another kind is turned on, and stops after Disconnect on another phone', async () => {
    const { phone } = pretendPhone();
    const held = reading();
    const day = '2099-01-01';
    phone.read.mockImplementation(async () => ({ ...structuredClone(held), steps: [{ day, count: 100 }] }));
    const p = await page(phone);
    await p.turn(0, true);
    st.tables.health_workouts[0].deleted = true;
    await p.turn(1, true);
    expect(st.tables.health_workouts[0].deleted).toBe(true);
    expect(st.tables.health_days).toMatchObject([{ day, steps: 100, deleted: false }]);
    st.tables.health_days[0].deleted = true;
    st.cut = '2026-12-31T01:00:00Z';
    await act(async () => p.now().update!());
    expect(says.error).toHaveBeenCalledWith('Health data was disconnected on another phone.');
    expect(p.now().rows.map((r) => r.checked)).toEqual([false, false, false]);
    expect(st.tables.health_days[0].deleted).toBe(true);
    // Turned on again here, it stays on.
    await p.turn(1, true);
    await act(async () => p.now().update!());
    expect(p.now().rows[1].checked).toBe(true);
    expect(st.tables.health_days[0].deleted).toBe(false);
  });

  it('still brings everything back when the switch was turned on with no connection', async () => {
    const { phone } = pretendPhone();
    const held = reading();
    phone.read.mockImplementation(async () => structuredClone(held));
    const p = await page(phone);
    await p.turn(0, true);
    act(() => p.now().disconnect!());
    await later();
    expect(st.tables.health_workouts[0].deleted).toBe(true);
    st.fail = 'offline';
    await p.turn(0, true);
    expect(says.error).toHaveBeenCalled();
    st.fail = null;
    await act(async () => p.now().update!());
    expect(st.tables.health_workouts[0].deleted).toBe(false);
  });

  it('disconnects: the account is emptied, and nothing is read after', async () => {
    const { phone } = pretendPhone();
    const p = await page(phone);
    await p.turn(0, true);
    st.sure = false;
    act(() => p.now().disconnect!());
    await later();
    expect(st.rpc).toEqual([]);
    st.sure = true;
    st.fail = 'offline';
    act(() => p.now().disconnect!());
    await later();
    // The server did not do it, so it is still connected and says so.
    expect(says.error).toHaveBeenCalled();
    expect(p.now().rows[0].checked).toBe(true);
    st.fail = null;
    act(() => p.now().disconnect!());
    await later();
    expect(st.tables.health_workouts[0].deleted).toBe(true);
    expect(p.now()).toMatchObject({ last: null, update: null, disconnect: null });
    expect(readLocalPrefJson('health.phone')).toBeNull();
  });

  it('writes nothing for a read that ends after Disconnect', async () => {
    const { phone } = pretendPhone();
    const p = await page(phone);
    await p.turn(0, true);
    let answer = (_: PhoneReading) => {};
    phone.read.mockImplementation(() => new Promise((r) => (answer = r)));
    await act(async () => void p.now().update!());
    act(() => p.now().disconnect!());
    await waitFor(() => expect(readLocalPrefJson('health.phone')).toBeNull());
    answer({ workouts: [{ type: 70, start: hoursAgo(5), end: hoursAgo(4), metres: null }] });
    await later();
    expect(st.tables.health_workouts.every((w) => w.deleted)).toBe(true);
    expect(st.tables.health_workouts).toHaveLength(1);
  });

  it('says so when access was taken back in the store', async () => {
    const { phone, takeBack } = pretendPhone();
    const p = await page(phone);
    await p.turn(0, true);
    p.unmount();
    takeBack();
    const again = await page(phone);
    expect(again.now().rows[0].checked).toBe(false);
    expect(again.now().access?.label).toBe('Open Health Connect');
  });

  it('has a switch for cooked meals that says if the phone allows them', async () => {
    let may = false;
    const { phone } = pretendPhone({ mayAddMeals: vi.fn(async () => may), askMeals: vi.fn(async () => (may = true)) });
    const show = async () => {
      const r = renderHook(() => usePhoneHealthSettings({ phone, groupId: 'g', currentUserId: 'u', meals: true }));
      await waitFor(() => expect(r.result.current).not.toBeNull());
      return r;
    };
    const p = await show();
    expect(p.result.current!.meals?.checked).toBe(false);
    await act(async () => p.result.current!.meals!.onChange(true));
    expect(p.result.current!.meals?.checked).toBe(true);
    p.unmount();
    may = false;
    const again = await show();
    expect(again.result.current!.meals?.checked).toBe(false);
    expect(again.result.current!.access?.label).toBe('Open Health Connect');
  });

  it('is not there without a store, and offers to get a missing one', async () => {
    expect(renderHook(() => usePhoneHealthSettings({ phone: null, groupId: 'g', currentUserId: 'u' })).result.current).toBeNull();
    const p = await page(pretendPhone({ status: vi.fn(async () => 'missing' as const) }).phone);
    expect(p.now().missing?.label).toBe('Get Health Connect');
  });

  it('reads by itself after the app opens, and only when something is on', async () => {
    const { phone } = pretendPhone();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    try {
      const off = renderHook(() => usePhoneHealthSync({ phone, groupId: 'g', currentUserId: 'u' }));
      await act(() => vi.advanceTimersByTimeAsync(60_000));
      expect(phone.read).not.toHaveBeenCalled();
      off.unmount();
      const p = renderHook(() => usePhoneHealthSettings({ phone, groupId: 'g', currentUserId: 'u' }));
      await act(() => vi.advanceTimersByTimeAsync(10));
      await act(async () => p.result.current!.rows[1].onChange(true));
      phone.read.mockClear();
      renderHook(() => usePhoneHealthSync({ phone, groupId: 'g', currentUserId: 'u' }));
      await act(() => vi.advanceTimersByTimeAsync(10_000));
      expect(phone.read).not.toHaveBeenCalled(); // it was just read
      await act(() => vi.advanceTimersByTimeAsync(21 * 60_000));
      expect(phone.read).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
