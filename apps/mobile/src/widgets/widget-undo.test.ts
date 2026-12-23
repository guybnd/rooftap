// A tick on the widget and its Undo, against the real store and a server that
// raises `updated_at` on every write, as the database trigger does. The guard
// against stale renders used to read that as a change from another device and
// refuse the Undo.
import { beforeEach, expect, it, vi } from 'vitest';
import type { HouseholdTask, WidgetTaskSnapshotItem, WidgetTodaySnapshot } from '@homeup/core';

vi.mock('./TasksWidget', () => ({ tasksWidgetRepresentation: (p: unknown) => p }));
vi.mock('expo-sqlite/kv-store', () => ({ SQLiteStorage: class { getItemSync() { return null; } setItemSync() {} } }));
vi.mock('../lib/server-config', () => ({ getStoredServer: async () => ({ config: {} }) }));
vi.mock('../lib/supabase-client', () => ({ getSupabaseClient: () => ({}) }));
vi.mock('../lib/legend/data-cache-snapshot', () => ({ readDataCacheSnapshot: () => ({ group: { id: server.group }, currentUserId: 'me' }) }));

const mem = vi.hoisted(() => ({ snap: null as WidgetTodaySnapshot | null, version: 4 as WidgetTodaySnapshot['version'] }));
vi.mock('./widget-snapshot', () => ({
  readWidgetSnapshot: () => mem.snap,
  readWidgetThemePreference: () => 'ember:auto',
  writeWidgetSnapshot: (items: WidgetTodaySnapshot['items'], groceries: WidgetTodaySnapshot['groceries'], summary: WidgetTodaySnapshot['summary']) => {
    mem.snap = { version: mem.version, updatedAt: '', items, groceries, summary };
  },
}));

type Row = Record<string, unknown> & { id: string };
const server = vi.hoisted(() => ({ rows: [] as Row[], group: 'g', writes: 0, lists: {} as Record<string, Row[]> }));
vi.mock('../lib/legend/environment', async () => {
  const { configureStoreEnvironment } = await import('@homeup/core');
  const from = (table: string) => {
    const filters: ((r: Row) => boolean)[] = [];
    let out: Row[] | null = null;
    let patch: Row | null = null;
    const q: Record<string, unknown> = {
      select: () => q,
      eq: (k: string, v: unknown) => (filters.push((r) => r[k] === v), q),
      gt: (k: string, v: string) => (filters.push((r) => String(r[k]) > v), q),
      or: () => q,
      order: () => q,
      limit: () => q,
      // An edit goes onto the row that has the id and the time it was made on.
      update: (fields: Row) => ((patch = fields), q),
      upsert: (rows: Row | Row[]) => {
        out = [rows].flat().map((r) => {
          const at = server.rows.findIndex((x) => x.id === r.id);
          // The way Postgres writes a time.
          const stamp = `2026-12-23T00:00:${String(++server.writes).padStart(2, '0')}.469123+00:00`;
          const saved = { ...server.rows[at], ...r, created_at: server.rows[at]?.created_at ?? stamp, updated_at: stamp };
          if (at >= 0) server.rows[at] = saved;
          else server.rows.push(saved);
          return saved;
        });
        return q;
      },
      then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => {
        if (patch) {
          const row = server.rows.find((r) => filters.every((f) => f(r)));
          if (row) (q.upsert as (r: Row) => void)({ ...patch, id: row.id });
          else out = [];
        }
        const data = out ?? (table === 'household_tasks' ? server.rows : (server.lists[table] ?? [])).filter((r) => filters.every((f) => f(r)));
        // The checklists answer late, as on a cold start.
        const late = !out && table in server.lists ? new Promise((done) => setTimeout(done, 300)) : Promise.resolve();
        return late.then(() => ({ data: data.map((r) => ({ ...r })), error: null })).then(ok, no);
      },
    };
    return q;
  };
  const channel: Record<string, unknown> = { on: () => channel, subscribe: () => channel, unsubscribe: () => {} };
  configureStoreEnvironment({
    supabase: { from, channel: () => channel } as never,
    getPersistConfig: () => ({}),
    isOnline: () => true,
    isForeground: () => true,
    subscribeReconnect: () => () => {},
    subscribeForeground: () => () => {},
    keyValue: { getItem: () => null, setItem: () => {} },
    randomUUID: () => crypto.randomUUID(),
  } as never);
  return {};
});

async function setup(over: Partial<HouseholdTask>) {
  const core = await import('@homeup/core');
  const { widgetTaskHandler } = await import('./widgetTaskHandler');
  mem.version = core.WIDGET_SNAPSHOT_VERSION;
  const task = {
    id: `task-${server.group}`, group_id: server.group, title: 'Bins out', due_date: core.todayISO(), due_time: null, offset_days: null,
    recurrence_days: null, done: false, completed_at: null, assigned_to: null, private: false, template_key: null, notes: null,
    sort_order: 0, priority: 'medium', deleted: false, created_at: '2026-10-01T00:00:00Z', updated_at: '2026-10-01T00:00:00Z', ...over,
  } as HouseholdTask;
  server.rows.push(task as unknown as Row);
  const items = core.buildWidgetSnapshotItems(
    core.buildHeroItems({
      tasks: [task], appointments: [], apartments: [], today: core.todayISO(),
      ...core.widgetHeroVisibility({ tasksOn: true, groceriesOn: true, costsOn: true, remindersOn: core.reminderVisibility(() => true) }),
      searchVisible: false, calendarEvents: [], range: 'upcoming', upcomingDays: 90,
    }),
    'me',
  );
  mem.snap = {
    version: core.WIDGET_SNAPSHOT_VERSION, updatedAt: '', items, groceries: [],
    summary: { openTodoCount: 1, toBuyCount: 0, doneTodayCount: 0, budget: null, bills: [], weather: null, upcomingDays: 90 },
  };
  const tap = (i: WidgetTaskSnapshotItem) =>
    void widgetTaskHandler({
      widgetInfo: { widgetName: 'TodaysTasks' }, widgetAction: 'WIDGET_CLICK', clickAction: 'TOGGLE_TASK',
      clickActionData: { id: i.id, snapshotVersion: core.WIDGET_SNAPSHOT_VERSION, snapshotDone: i.done, snapshotSourceUpdatedAt: i.sourceUpdatedAt },
      renderWidget: () => {},
    } as never);
  const saved = (id: string) => server.rows.find((r) => r.id === id) as unknown as HouseholdTask | undefined;
  const shown = (id: string) => mem.snap!.items.find((i) => i.id === id)!;
  const undoLine = () => core.widgetUndoTarget(mem.snap!.summary, mem.snap!.items);
  return { core, task, tap, saved, shown, undoLine };
}
const settle = (check: () => void) => vi.waitFor(check, { timeout: 8000, interval: 50 });

beforeEach(() => {
  server.rows.length = 0;
  server.lists = {};
  server.group += 'x';
});

it('Undo after the tick has saved puts the to-do back, and it can be ticked again', async () => {
  const { task, tap, saved, shown, undoLine } = await setup({});
  tap(shown(task.id));
  await settle(() => {
    expect(saved(task.id)?.done).toBe(true);
    expect(shown(task.id).sourceUpdatedAt).toBe(saved(task.id)?.updated_at);
  });
  tap(undoLine()!);
  await settle(() => {
    expect(saved(task.id)?.done).toBe(false);
    expect(shown(task.id)).toMatchObject({ done: false, sourceUpdatedAt: saved(task.id)?.updated_at });
  });
  tap(shown(task.id));
  await settle(() => expect(saved(task.id)?.done).toBe(true));
});

it('Undo of a repeating to-do takes its next one back too', async () => {
  const { core, task, tap, saved, shown, undoLine } = await setup({ recurrence_days: 7 });
  const nextId = core.nextCopyId(task.id);
  tap(shown(task.id));
  await settle(() => expect(saved(nextId)).toMatchObject({ done: false, deleted: false }));
  await settle(() => expect(undoLine()?.done).toBe(true));
  tap(undoLine()!);
  await settle(() => {
    expect(saved(task.id)?.done).toBe(false);
    expect(saved(nextId)?.deleted).toBe(true);
  });
});

it('a repeating to-do ticked while its checklist still loads makes its next one with that checklist at once', async () => {
  const { buildChecklist, buildChecklistItem, nextCopyChecklistId, nextCopyId } = await import('@homeup/core');
  const list = buildChecklist({ id: 'l1', groupId: server.group, title: 'Bins out' });
  server.lists = {
    checklists: [list as unknown as Row],
    checklist_task_items: [buildChecklistItem({ id: 'i1', checklistId: 'l1', groupId: server.group, label: 'Glass', order: 0 }) as unknown as Row],
  };
  const { task, tap, saved, shown } = await setup({ recurrence_days: 7, linked_checklist_id: 'l1' });
  tap(shown(task.id));
  await settle(() => expect(saved(nextCopyId(task.id))).toBeDefined());
  expect(saved(nextCopyId(task.id))!.linked_checklist_id).toBe(nextCopyChecklistId(task.id));
});
