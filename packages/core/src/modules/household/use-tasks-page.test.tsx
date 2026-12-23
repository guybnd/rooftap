// @vitest-environment jsdom
// HOUP-1189: the Tasks page's list, groups, sheet and moving jobs (core
// useTasksPage) and a row's actions (useTaskRowActions), once for both apps.
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAppToast, type AppToastOptions } from '../../app-toast';
import { MOTION_DURATIONS_MS } from '../../tokens';
import type { HouseholdTask } from '../../types';

const state = vi.hoisted(() => ({
  rows: {} as Record<string, unknown[]>,
  writes: { writeRow: vi.fn(), patchRow: vi.fn(), softDeleteRow: vi.fn() },
  done: vi.fn(),
  sync: vi.fn(),
  generate: vi.fn(async (_: unknown) => 0),
  dates: vi.fn(async (_: unknown) => 2),
  reported: vi.fn(),
}));
const NONE: unknown[] = [];
vi.mock('@legendapp/state', async (original) => ({ ...(await original<object>()), syncState: () => ({ sync: state.sync }) }));
vi.mock('../../data/stores', () => ({ householdTasks$: () => 'tasks', checklists$: () => 'lists', checklistItems$: () => 'items' }));
vi.mock('../../data/create-group-store', () => ({ useReconnectSync: () => {}, useStoreHelpers: () => state.writes }));
vi.mock('../../data/use-rows', () => ({ useRows: (s: string) => state.rows[s] ?? NONE }));
vi.mock('../../data/use-store-loaded', () => ({ useStoreLoaded: () => true }));
vi.mock('../../data/use-waiting-on', () => ({ useWaitingStickers: () => () => null }));
vi.mock('../../data/store-environment', async (original) => ({ ...(await original<object>()), getStoreEnvironment: () => ({ supabase: {} }) }));
vi.mock('../../modules-store', () => ({ useModules: () => MODULES }));
vi.mock('../../report', () => ({ reportError: state.reported }));
vi.mock('./set-task-done', () => ({ setTaskDone: state.done }));
vi.mock('./moving-tasks', async (original) => ({
  ...(await original<object>()),
  fetchTaskTemplateKeys: async () => new Set(['a']),
  generateMovingTasks: state.generate,
  syncMovingTaskDates: state.dates,
}));
const MODULES = { feature: () => true, enabled: new Set(['household', 'costs', 'documents', 'checklists']) };

const { useTasksPage, TASK_PIN_MS } = await import('./use-tasks-page');

const NOW = new Date('2026-12-09T10:00:00');
const task = (id: string, over: Partial<HouseholdTask> = {}) =>
  ({ id, group_id: 'g', title: id, done: false, deleted: false, due_date: null, assigned_to: null, notes: null, completed_at: null, order: 0, ...over }) as HouseholdTask;
const says = { message: vi.fn(), success: vi.fn(), error: vi.fn() };
/** Passes the options on only when there are some, so a plain message reads as one. */
const say = (kind: keyof typeof says) => (text: string, options?: AppToastOptions) => (options ? says[kind](text, options) : says[kind](text));
const toast = { message: say('message'), success: say('success'), error: say('error') };
const GROUP = { id: 'g', region: 'AU', home_move_in_date: '2026-12-20' };
const MEMBERS = [{ user_id: 'sam' }, { user_id: 'me' }];
const PROFILES = { sam: { display_name: 'Sam' }, me: { display_name: 'Mia' } } as never;

function open(tasks: HouseholdTask[], over: { focusId?: string; exitMs?: number } = {}) {
  state.rows = { tasks };
  const hook = renderHook(() =>
    useTasksPage({ group: GROUP, currentUserId: 'me', groupMembers: MEMBERS, memberProfiles: PROFILES, userSettings: null, focusId: over.focusId, exitMs: over.exitMs ?? 0 }),
  );
  const shown = () => hook.result.current.groups.map((g) => `${g.label}: ${g.tasks.map((t) => t.id).join(', ')}`);
  /** The store's rows as the last change left them. */
  const setRows = (rows: HouseholdTask[]) => {
    state.rows = { tasks: rows };
    hook.rerender();
  };
  return { ...hook, page: () => hook.result.current, shown, setRows };
}

const LIST = [
  task('late', { due_date: '2026-12-01' }),
  task('today', { due_date: '2026-12-09' }),
  task('far', { due_date: '2027-08-01' }),
  task('old', { done: true, completed_at: '2026-12-01T00:00:00Z', due_date: '2026-12-01' }),
];

describe('useTasksPage', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    vi.clearAllMocks();
    setAppToast(toast);
  });
  afterEach(() => {
    setAppToast(null);
    vi.useRealTimers();
  });

  it('groups by day, leaves empty groups out, and shows finished ones only when asked', () => {
    const { page, shown } = open(LIST);
    expect(shown()).toEqual(['Overdue: late', 'This week: today', 'Later: far']);
    expect([page().openCount, page().overdueCount, page().doneCount]).toEqual([3, 1, 1]);
    act(() => page().filters.toggleDone());
    expect(shown()).toContain('Completed: old');
  });

  it('groups by person, you first and Unassigned last', () => {
    const { page, shown } = open([task('a', { assigned_to: 'sam' }), task('b', { assigned_to: 'me' }), task('c')]);
    act(() => page().filters.setGroupBy('person'));
    expect(page().groups.map((g) => g.id)).toEqual(['person:me', 'person:sam', 'person:unassigned']);
    expect(shown()[2]).toBe('Unassigned: c');
  });

  it('looks across Later when it searches', () => {
    const { page, shown } = open(LIST);
    expect(page().groups.find((g) => g.id === 'later')?.fold?.open).toBe(false);
    act(() => page().filters.setSearch('far'));
    act(() => void vi.advanceTimersByTime(300)); // the search waits for a pause in the typing
    expect(shown()).toEqual(['Upcoming: far']);
  });

  it('opens the group that a link points into, and someone can fold it again', () => {
    const later = open(LIST, { focusId: 'far' });
    const fold = () => later.page().groups.find((g) => g.id === 'later')?.fold;
    expect(fold()?.open).toBe(true);
    act(() => fold()?.toggle());
    expect(fold()?.open).toBe(false);

    const finished = open(LIST, { focusId: 'old' });
    expect(finished.shown()).toContain('Completed: old');
    act(() => finished.page().filters.toggleDone());
    expect(finished.shown().join()).not.toContain('Completed');
  });

  it('opens the group again for a new link, whatever someone chose before on a page that stayed open', () => {
    state.rows = { tasks: LIST };
    const { result, rerender } = renderHook(
      (p: { focusId?: string }) => useTasksPage({ group: GROUP, currentUserId: 'me', groupMembers: MEMBERS, memberProfiles: PROFILES, userSettings: null, focusId: p.focusId, exitMs: 0 }),
      { initialProps: {} },
    );
    const ids = () => result.current.groups.map((g) => g.id);
    act(() => result.current.filters.toggleDone());
    act(() => result.current.filters.toggleDone());
    expect(ids()).not.toContain('done');
    rerender({ focusId: 'old' });
    expect(ids()).toContain('done');
  });

  it('leaves Completed closed when someone ticks the to-do that a link opened', () => {
    const { shown, setRows } = open(LIST, { focusId: 'far' });
    setRows(LIST.map((t) => (t.id === 'far' ? { ...t, done: true } : t)));
    expect(shown().join()).not.toContain('Completed');
  });

  it('keeps a new to-do at the top for a while, also while its tick can be taken back', () => {
    const { page, shown, setRows } = open(LIST);
    const added = task('new', { due_date: '2027-09-01' });
    act(() => page().add(added));
    expect(state.writes.writeRow).toHaveBeenCalledWith(added);
    setRows([...LIST, added]);
    expect(shown()[0]).toBe('Just added: new');
    expect(page().isNew('new')).toBe(true);

    act(() => page().row.toggleDone(added));
    expect(state.done).toHaveBeenCalledWith(added, true);
    setRows([...LIST, { ...added, done: true }]);
    expect(shown()[0]).toBe('Just added: new');

    setRows([...LIST, added]);
    act(() => void vi.advanceTimersByTime(TASK_PIN_MS));
    expect(shown()).toEqual(['Overdue: late', 'This week: today', 'Later: far, new']);
  });

  it('writes a sheet once it has left: an edit in place, a new one as just added', () => {
    const { page } = open(LIST, { exitMs: MOTION_DURATIONS_MS.exit });
    act(() => page().row.edit(LIST[0]));
    expect(page().sheet).toMatchObject({ open: true, task: LIST[0] });
    act(() => page().sheet.onSave({ ...LIST[0], title: 'Later than late' }));
    expect(page().sheet).toMatchObject({ open: false, task: LIST[0] });
    expect(state.writes.writeRow).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(MOTION_DURATIONS_MS.exit));
    expect(state.writes.writeRow).toHaveBeenCalledWith({ ...LIST[0], title: 'Later than late' });
    expect(page().isNew('late')).toBe(false);

    act(() => page().openNew());
    expect(page().sheet.task).toBeUndefined();
    act(() => page().sheet.onSave(task('fresh')));
    act(() => void vi.advanceTimersByTime(MOTION_DURATIONS_MS.exit));
    expect(page().isNew('fresh')).toBe(true);
  });

  it('counts quick deletes in one message, and Undo brings all of them back', () => {
    const { page } = open(LIST);
    act(() => page().row.edit(LIST[0]));
    act(() => page().sheet.onDelete('late'));
    act(() => page().row.remove(LIST[1]));
    expect(state.writes.softDeleteRow.mock.calls).toEqual([['late'], ['today']]);
    const [text, options] = says.message.mock.lastCall as [string, AppToastOptions];
    expect(text).toBe('2 tasks deleted');
    act(() => options.action?.run());
    expect(state.writes.patchRow.mock.calls).toEqual([['late', { deleted: false }], ['today', { deleted: false }]]);
  });

  it('changes one field of the row, and an empty title changes nothing', () => {
    const { page } = open(LIST);
    act(() => page().row.setPriority(LIST[0], 'high'));
    act(() => page().row.setField(LIST[0], 'title', '  '));
    expect(state.writes.patchRow.mock.calls).toEqual([['late', { priority: 'high' }]]);
  });

  it('adds the moving jobs, says how many, and says when it could not', async () => {
    const { page } = open(LIST);
    expect(page().moving.active).toBe(true);
    state.generate.mockResolvedValueOnce(1);
    await act(async () => page().moving.addJobs());
    expect(state.generate.mock.calls[0][0]).toMatchObject({ groupId: 'g', region: 'AU', moveInDate: '2026-12-20', existingTemplateKeys: new Set(['a']) });
    expect(says.success).toHaveBeenCalledWith('Added 1 moving task.', { description: undefined });
    expect(state.sync).toHaveBeenCalled();
    await act(async () => page().moving.addJobs());
    expect(says.message).toHaveBeenCalledWith('Moving tasks are already up to date.');

    state.dates.mockRejectedValueOnce(new Error('offline'));
    await act(async () => page().moving.updateDates());
    expect(says.error).toHaveBeenCalledWith('Could not update moving task dates.');
    expect(page().moving.busy).toBeNull();
    await act(async () => page().moving.updateDates());
    expect(says.success).toHaveBeenLastCalledWith('Updated 2 moving task dates.');
  });

  it('closes the countdown for this move-in date', () => {
    const { page } = open(LIST);
    expect(page().moving.countdown).not.toBeNull();
    act(() => page().moving.dismissCountdown());
    expect(page().moving.countdown).toBeNull();
  });
});
