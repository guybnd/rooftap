// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addDaysISO, todayISO, type HouseholdTask } from '@homeup/core';

// HOUP-741: hold on a to-do opens this sheet, so the sheet keeps what only
// the old hold menu had: Snooze, Checklist, Comments and Mark not done.

const addChecklist = vi.fn(() => ({ checklist: { id: 'cl-new' }, undo: () => {} }));

const saveTaskDone = vi.hoisted(() => vi.fn());
vi.mock('@homeup/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@homeup/core')>();
  return {
    ...actual,
    useModules: () => ({ server: () => true, feature: () => true, enabled: [] }),
    useAddChecklistToTask: () => ({ addChecklist }),
    useLinkedChecklist: () => ({ checklist: undefined, items: [] }),
    useEntityCommentCount: () => ({ count: 0, loading: false, refresh: () => {} }),
  };
});
// The sheet's logic is core's useTaskForm, which reads these from core's own files.
vi.mock('../../../../../packages/core/src/modules-store', async (original) => ({
  ...(await original<object>()),
  useModules: () => ({ server: () => true, feature: () => true, enabled: [] }),
}));
// The live row: the store holds nothing here, so the sheet saves from its opening copy.
vi.mock('../../../../../packages/core/src/data/use-rows', async (original) => ({ ...(await original<object>()), useRows: () => [] }));
vi.mock('../../../../../packages/core/src/data/stores/household-tasks-store', () => ({ householdTasks$: () => ({}) }));
vi.mock('../../../../../packages/core/src/data/create-group-store', async (original) => ({
  ...(await original<object>()),
  useStoreHelpers: () => ({ patchRow: vi.fn() }),
}));
vi.mock('../../../../../packages/core/src/modules/household/set-task-done', async (original) => ({ ...(await original<object>()), saveTaskDone }));
vi.mock('@/lib/data-cache', () => ({
  useDataCache: () => ({ groupMembers: [], memberProfiles: {}, currentUserId: 'u1', userSettings: null }),
}));
vi.mock('@/components/entity-comments', () => ({ EntityComments: () => <p>comments thread</p> }));
vi.mock('./task-checklist-panel', () => ({ TaskChecklistPanel: () => <p>checklist panel</p> }));
vi.mock('@/components/documents/files-row', () => ({ FilesRow: () => null }));
vi.mock('@/components/contacts/contact-row', () => ({ ContactRow: () => null }));
vi.mock('@/components/waiting/waiting-on-row', () => ({ WaitingOnRow: () => null }));
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({}) }));

import { HouseholdTaskModal } from './household-task-modal';

const today = todayISO();

function task(patch: Partial<HouseholdTask> = {}): HouseholdTask {
  return {
    id: 't1',
    group_id: 'g1',
    title: 'Mail the landlord about keys again',
    due_date: today,
    due_time: null,
    priority: 'medium',
    assigned_to: null,
    notes: null,
    recurrence_days: null,
    offset_days: null,
    done: false,
    completed_at: null,
    template_key: null,
    sort_order: 0,
    deleted: false,
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
    ...patch,
  } as HouseholdTask;
}

describe('HouseholdTaskModal (edit)', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    addChecklist.mockClear();
    saveTaskDone.mockClear();
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  const buttons = () => Array.from(document.querySelectorAll('button'));
  const button = (text: string) => buttons().find((b) => (b.getAttribute('aria-label') ?? b.textContent ?? '').trim() === text);
  const row = (label: string) => buttons().find((b) => b.textContent?.startsWith(label));
  const click = (el: HTMLElement | undefined) => act(async () => el!.click());

  async function render(t: HouseholdTask) {
    const onSave = vi.fn();
    const onClose = vi.fn();
    await act(async () => {
      root.render(<HouseholdTaskModal isOpen task={t} groupId="g1" onClose={onClose} onSave={onSave} />);
    });
    return { onSave, onClose };
  }

  it('snoozes from the sheet: a pick moves Due and saves on close', async () => {
    const { onSave } = await render(task());
    await click(button('Later'));
    await click(button('1 day'));
    await click(button('Close'));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0][0].due_date).toBe(addDaysISO(today, 1));
  });

  it('brings a done to-do back with Mark not done', async () => {
    const { onSave, onClose } = await render(task({ done: true, completed_at: '2026-12-07T10:00:00Z' }));
    expect(button('Later')).toBeUndefined();
    expect(button('Done')).toBeUndefined();
    await click(row('Mark not done'));
    expect(saveTaskDone).toHaveBeenCalledWith(expect.objectContaining({ id: 't1' }), false);
    expect(onSave).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it('adds a checklist and keeps the link when the sheet saves', async () => {
    const { onSave } = await render(task());
    await click(row('Checklist'));
    await click(button('Add checklist'));
    expect(addChecklist).toHaveBeenCalledTimes(1);
    // An edit after the add must not write the old, unlinked to-do back.
    await click(button('High'));
    await click(button('Close'));
    expect(onSave.mock.calls[0][0]).toMatchObject({ priority: 'high', linked_checklist_id: 'cl-new' });
  });

  it('opens the updates thread in place', async () => {
    await render(task());
    expect(document.body.textContent).not.toContain('comments thread');
    await click(row('Updates'));
    expect(document.body.textContent).toContain('comments thread');
  });

  it('snoozes without changing the repeat rule', async () => {
    const { onSave } = await render(task({ recurrence_days: 7 }));
    await click(button('Later'));
    await click(button('1 week'));
    await click(button('Close'));
    expect(onSave.mock.calls[0][0]).toMatchObject({ due_date: addDaysISO(today, 7), recurrence_days: 7 });
  });

  // HOUP-926 (S3): the moves under the title, and set details before the empty ones.
  it('marks it done together with the edits from the Done move, so the next one of a repeat has them', async () => {
    const { onSave, onClose } = await render(task({ recurrence_days: 7 }));
    await click(button('High'));
    await click(button('Done'));
    expect(saveTaskDone).toHaveBeenCalledWith(expect.objectContaining({ id: 't1', priority: 'high' }), true);
    // A save of its own would carry the row from before the tick.
    expect(onSave).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it('moves it to tomorrow from the Tomorrow move', async () => {
    const { onSave } = await render(task());
    await click(button('Tomorrow'));
    expect(onSave.mock.calls[0][0].due_date).toBe(addDaysISO(today, 1));
  });

  it('lists set details first and the empty ones under Not set', async () => {
    await render(task({ notes: 'Ask about the home office part.' }));
    const text = document.body.textContent ?? '';
    expect(text).toContain('Not set');
    // The whole note shows in the set list; Repeat (never) waits under Not set.
    expect(text).toContain('Ask about the home office part.');
    expect(text.indexOf('Notes')).toBeLessThan(text.indexOf('Not set'));
    expect(text.indexOf('Repeat')).toBeGreaterThan(text.indexOf('Not set'));
    expect(button('Repeat: not set')).toBeDefined();
    // Priority counts as set only when it is not Normal.
    expect(text.indexOf('Priority')).toBeGreaterThan(text.indexOf('Not set'));
  });

  it('opens a row picked under Not set in the set list while you fill it in', async () => {
    await render(task());
    await click(button('Repeat: not set'));
    const text = document.body.textContent ?? '';
    expect(text.indexOf('Repeat')).toBeLessThan(text.indexOf('Not set'));
  });
});
