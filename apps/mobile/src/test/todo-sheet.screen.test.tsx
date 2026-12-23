// HOUP-741: a hold on a to-do (and the Pop lift's More) opens the one to-do
// sheet, so the sheet keeps what only the old hold menu had: Snooze
// (the Later move since HOUP-926), Checklist, Comments and Mark not done. Runs the real sheet on
// react-native-web with the real stores.
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent } from '@testing-library/react';
import { addDaysISO, householdTasks$, MOTION_DURATIONS_MS, nextCopyId, todayISO, useSheetValue, useStoreHelpers, type HouseholdTask } from '@homeup/core';
import { HouseholdTaskModal } from '@/features/tasks/household-task-modal';
import { renderScreen } from './render-screen';
import { ME, screenState } from './screen-state';

afterEach(cleanup);

// The sheet's title field passes its words as spans (so title words can light
// up); react-native-web's input can't hold children, so here it shows them as text.
vi.mock('react-native', async () => {
  const actual = await vi.importActual<typeof import('react-native')>('react-native-web');
  const React = await vi.importActual<typeof import('react')>('react');
  const TextInput = React.forwardRef<unknown, { children?: React.ReactNode; accessibilityLabel?: string }>(({ children, accessibilityLabel }, ref) => (
    <span ref={ref as never} aria-label={accessibilityLabel}>{children}</span>
  ));
  return { ...actual, TextInput };
});

const today = todayISO();

function task(patch: Partial<HouseholdTask> = {}): HouseholdTask {
  return {
    id: 'task-1',
    group_id: screenState.groupId,
    title: 'Mail the landlord about the keys again',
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
    created_at: '2026-11-01T00:00:00Z',
    updated_at: '2026-11-01T00:00:00Z',
    ...patch,
  } as HouseholdTask;
}

/** The to-do as the server holds it: renderScreen adds the household. */
function row(patch: Partial<HouseholdTask>) {
  const { group_id: _group, ...rest } = task(patch);
  return rest as never;
}

const stored = (id: string) => householdTasks$(screenState.groupId).peek()[id];

async function openSheet(patch: Partial<HouseholdTask> = {}) {
  const onSave = vi.fn();
  const onClose = vi.fn();
  function Sheet() {
    return (
      <HouseholdTaskModal
        open
        task={task({ group_id: screenState.groupId, ...patch })}
        groupId={screenState.groupId}
        currentUserId={ME}
        groupMembers={[]}
        memberProfiles={{}}
        onClose={onClose}
        onSave={onSave}
      />
    );
  }
  const r = await renderScreen(Sheet, { modules: ['household', 'checklists'], tables: { household_tasks: [row(patch)] } });
  const press = async (label: string) => {
    const el = r.getAllByText(label)[0];
    await act(async () => void fireEvent.click(el));
  };
  // The sheet draws in a portal, outside the render's container.
  const text = () => document.body.textContent ?? '';
  return { ...r, text, onSave, onClose, press };
}

describe('the to-do sheet a hold opens', () => {
  it('offers what the old hold menu had', async () => {
    const r = await openSheet();
    for (const label of ['Due', 'Who', 'Repeat', 'Priority', 'Later', 'Notes', 'Checklist', 'Updates', 'Waiting on']) {
      expect(r.text()).toContain(label);
    }
    expect(r.text()).not.toContain('Mark not done');
  });

  it('snoozes from the Later move: a pick moves Due, and the sheet saves it on Close', async () => {
    const r = await openSheet();
    await r.press('Later');
    await r.press('1 day');
    await r.press('Close');
    expect(r.onSave).toHaveBeenCalledTimes(1);
    expect(r.onSave.mock.calls[0][0].due_date).toBe(addDaysISO(today, 1));
  });

  it('brings a done to-do back with Mark not done', async () => {
    const r = await openSheet({ done: true, completed_at: '2026-11-09T10:00:00Z' });
    expect(r.text()).not.toContain('Later');
    expect(r.text()).not.toContain('Tomorrow');
    await r.press('Mark not done');
    expect(stored('task-1')).toMatchObject({ done: false, completed_at: null });
    expect(r.onClose).toHaveBeenCalledTimes(1);
  });

  it('adds a checklist in place and keeps the link when the sheet saves', async () => {
    const r = await openSheet();
    await r.press('Checklist');
    await r.press('Add checklist');
    await r.press('High');
    await r.press('Close');
    const saved = r.onSave.mock.calls[0][0] as HouseholdTask;
    expect(saved.priority).toBe('high');
    expect(saved.linked_checklist_id).toEqual(expect.any(String));
  });

  it('snoozes without changing the repeat rule', async () => {
    const r = await openSheet({ recurrence_days: 7 });
    await r.press('Later');
    await r.press('1 day');
    await r.press('Close');
    expect(r.onSave.mock.calls[0][0]).toMatchObject({ due_date: addDaysISO(today, 1), recurrence_days: 7 });
  });

  it('saves on top of the to-do as it is now, not as it opened', async () => {
    const r = await openSheet();
    // A tick in the sheet's checklist finishes the to-do (core syncCompletion).
    // The fake server echoes its own row back on a write, so it changes too.
    const finished = { done: true, completed_at: '2026-11-10T09:00:00Z' };
    Object.assign(screenState.tables.household_tasks[0] as object, finished);
    await act(async () => {
      (householdTasks$(screenState.groupId) as never as Record<string, { assign: (p: object) => void }>)['task-1'].assign(finished);
    });
    await r.press('High');
    await r.press('Close');
    expect(r.onSave.mock.calls[0][0]).toMatchObject({ priority: 'high', done: true, completed_at: '2026-11-10T09:00:00Z' });
  });

  // HOUP-926 (S3): moves under the title, set details before the empty ones.
  it('marks it done from the Done move, keeping edits made in the sheet', async () => {
    const r = await openSheet();
    await r.press('High');
    // Every state the stored to-do goes through: the fake server echoes its own row back after the write.
    const done: unknown[] = [];
    const stop = householdTasks$(screenState.groupId).onChange(({ value }) => done.push(value['task-1']?.done));
    await r.press('Done');
    stop();
    expect(stored('task-1')).toMatchObject({ priority: 'high' });
    expect(done).toContain(true);
    expect(r.onClose).toHaveBeenCalledTimes(1);
  });

  // The Tasks, Home and Calendar tabs write a sheet's save once it has slid away.
  // A row saved that late would still say "not done" and undo the tick.
  it.each([['Done', false], ['Mark not done', true]])('%s stays, with the edits, after the Tasks tab has closed the sheet', async (move, wasDone) => {
    const open = { recurrence_days: 7, done: wasDone, completed_at: wasDone ? '2026-11-09T10:00:00Z' : null };
    function Tab() {
      const { writeRow, softDeleteRow } = useStoreHelpers(householdTasks$(screenState.groupId), ME);
      const sheet = useSheetValue<HouseholdTask>();
      React.useEffect(() => sheet.show(task({ group_id: screenState.groupId, ...open })), [sheet.show]);
      return (
        <HouseholdTaskModal
          key={sheet.key}
          open={sheet.open}
          task={sheet.value ?? undefined}
          groupId={screenState.groupId}
          currentUserId={ME}
          groupMembers={[]}
          memberProfiles={{}}
          onClose={() => sheet.hide()}
          onSave={(saved) => sheet.save(() => writeRow(saved))}
          onDelete={(id) => sheet.save(() => softDeleteRow(id))}
        />
      );
    }
    const r = await renderScreen(Tab, { modules: ['household'], tables: { household_tasks: [row(open)] } });
    const states: unknown[] = [];
    const stop = householdTasks$(screenState.groupId).onChange(({ value }) => states.push(value['task-1']?.done));
    await act(async () => void fireEvent.click(r.getAllByText('High')[0]));
    await act(async () => void fireEvent.click(r.getAllByText(move)[0]));
    expect(states).toContain(!wasDone);
    states.length = 0;
    await act(async () => void (await new Promise((resolve) => setTimeout(resolve, MOTION_DURATIONS_MS.exit + 100))));
    stop();
    expect(states).not.toContain(wasDone);
    expect(stored('task-1')).toMatchObject({ done: !wasDone, priority: 'high' });
    if (!wasDone) expect(stored(nextCopyId('task-1'))).toMatchObject({ done: false, priority: 'high' });
  });

  it('moves it to tomorrow from the Tomorrow move', async () => {
    const r = await openSheet();
    await r.press('Tomorrow');
    expect(r.onSave.mock.calls[0][0].due_date).toBe(addDaysISO(today, 1));
  });

  it('lists set details first and the empty ones under Not set', async () => {
    const r = await openSheet({ notes: 'Ask about the home office part.' });
    const text = r.text();
    expect(text).toContain('Not set');
    expect(text).toContain('Ask about the home office part.');
    expect(text.indexOf('Notes')).toBeLessThan(text.indexOf('Not set'));
    expect(text.indexOf('Repeat')).toBeGreaterThan(text.indexOf('Not set'));
    expect(text.indexOf('Priority')).toBeGreaterThan(text.indexOf('Not set'));
  });
});
