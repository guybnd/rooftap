// A full pull (first load, or the daily resetLastSync re-pull) must not leave
// soft-deleted rows in the store. Legend applies a full pull in 'set' mode,
// where a tombstone becomes a bare Symbol(delete) value instead of a removal,
// and Home drew each one as a blank "Task · Med" row with no date.
import { describe, expect, it, vi } from 'vitest';
import { syncState, when } from '@legendapp/state';
import { configureStoreEnvironment } from './store-environment';
import { createGroupStore } from './create-group-store';
import { fakeCappedServer } from './fake-capped-server';

interface Row {
  id: string;
  group_id: string;
  title: string;
  deleted: boolean;
  created_at: string;
  updated_at: string;
}

const rows: Row[] = [
  { id: 'kept', group_id: 'g', title: 'Bins', deleted: false, created_at: '2026-10-01T00:00:00Z', updated_at: '2026-10-01T00:00:00Z' },
  { id: 'gone', group_id: 'g', title: 'Old', deleted: true, created_at: '2026-10-01T00:00:00Z', updated_at: '2026-10-02T00:00:00Z' },
];

const server = fakeCappedServer({ household_tasks: rows });

const channel = () => {
  const c = { on: () => c, subscribe: () => c, unsubscribe: () => {} };
  return c;
};

configureStoreEnvironment({
  supabase: { from: server.client.from, channel } as never,
  // No persistence: the bug is in what the pull writes to the live store.
  getPersistConfig: () => ({}),
  isOnline: () => true,
  isForeground: () => true,
  subscribeReconnect: () => () => {},
  subscribeForeground: () => () => {},
  keyValue: { getItem: () => null, setItem: () => {} },
  randomUUID: () => 'id',
});

describe('createGroupStore full pull', () => {
  it('leaves no value for a soft-deleted row, on first load or on a reset pull', async () => {
    const store$ = createGroupStore<Row>({ collection: 'household_tasks', storageName: 'household_tasks' })('g');
    store$.get();
    const state$ = syncState(store$);
    await when(() => state$.isLoaded.get());
    expect(Object.keys(store$.peek() ?? {})).toEqual(['kept']);

    await state$.sync({ resetLastSync: true });
    expect(Object.keys(store$.peek() ?? {})).toEqual(['kept']);
    expect(Object.values(store$.peek() ?? {}).every((r) => typeof r === 'object')).toBe(true);
  });

  // The API answers with at most 1000 rows, so one plain read lost every row past them.
  it('keeps every row of a list longer than one answer, on first load, on a reset pull and on a later one', async () => {
    const at = (n: number) => new Date(Date.UTC(2026, 0, 1) + n * 60_000).toISOString();
    const row = (n: number): Row => ({ id: `r${String(n).padStart(5, '0')}`, group_id: 'big', title: `Task ${n}`, deleted: false, created_at: at(n), updated_at: at(n) });
    server.tables.household_tasks = [...rows, ...Array.from({ length: 1500 }, (_, n) => row(n))];
    const store$ = createGroupStore<Row>({ collection: 'household_tasks', storageName: 'household_tasks' })('big');
    store$.get();
    const state$ = syncState(store$);
    await when(() => state$.isLoaded.get());
    expect(Object.keys(store$.peek() ?? {})).toHaveLength(1500);

    await state$.sync({ resetLastSync: true });
    expect(Object.keys(store$.peek() ?? {})).toHaveLength(1500);

    // 1100 rows made on another device since: the next pull of changes brings them all.
    server.tables.household_tasks.push(...Array.from({ length: 1100 }, (_, n) => row(1500 + n)));
    void state$.sync();
    await vi.waitFor(() => expect(Object.keys(store$.peek() ?? {})).toHaveLength(2600));
  });
});
