// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { todayISO, type Checklist, type ChecklistTaskItem, type HouseholdTask } from '@homeup/core';

// HOUP-925 (Guy's pick A, Dec 14): a click on a to-do row opens the to-do
// sheet. Before, it did nothing (or edited the title in place). The tick
// still only ticks.

vi.mock('@homeup/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@homeup/core')>();
  return {
    ...actual,
    useModules: () => ({ server: () => true, feature: () => true, enabled: [] }),
    useEntityCommentCount: () => ({ count: 0, loading: false, refresh: () => {} }),
    useAddChecklistToTask: () => ({ addChecklist: vi.fn() }),
    useRows: () => [],
  };
});
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({}) }));
// The checklist panel reads the stores; a stand-in shows when it opens.
vi.mock('./task-checklist-panel', () => ({ TaskChecklistPanel: () => <div>checklist panel</div> }));

import { TaskRow } from './task-row';

const EDITS = { reassign: vi.fn(), togglePrivate: vi.fn(), setPriority: vi.fn(), setRepeat: vi.fn(), setField: vi.fn() };
const TITLE = 'Mail the apartment agents about the keys, the broken lock and the deposit refund';

function task(patch: Partial<HouseholdTask> = {}): HouseholdTask {
  return {
    id: 't1', group_id: 'g1', title: TITLE, due_date: todayISO(), due_time: null, priority: 'medium',
    assigned_to: null, notes: 'Ask for the refund date in writing.', recurrence_days: null, offset_days: null,
    done: false, completed_at: null, template_key: null, sort_order: 0, deleted: false,
    created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z', ...patch,
  } as HouseholdTask;
}

describe('a click on a to-do row', () => {
  let container: HTMLDivElement;
  let root: Root;
  const onEdit = vi.fn();
  const onToggleComplete = vi.fn();
  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    onEdit.mockClear();
    onToggleComplete.mockClear();
    act(() =>
      root.render(
        <TaskRow
          task={task()}
          groupMembers={[]}
          memberProfiles={{}}
          currentUserId="u1"
          onToggleComplete={onToggleComplete}
          edits={EDITS}
          onSnooze={vi.fn()}
          onEdit={onEdit}
          onRequestDelete={vi.fn()}
        />
      )
    );
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  const click = (el: Element | null) => act(() => void el?.dispatchEvent(new MouseEvent('click', { bubbles: true })));
  const byText = (t: string) => [...container.querySelectorAll('*')].find((e) => e.childElementCount === 0 && e.textContent === t) ?? null;

  it('opens the sheet from the title', () => {
    click(byText(TITLE));
    expect(onEdit).toHaveBeenCalledTimes(1);
  });

  it('opens the sheet from the notes', () => {
    click(byText('Ask for the refund date in writing.'));
    expect(onEdit).toHaveBeenCalledTimes(1);
  });

  it('the tick only ticks', () => {
    click(container.querySelector('input[aria-label="Mark as done"]'));
    expect(onEdit).not.toHaveBeenCalled();
  });
});

// Guy (Dec 14): a to-do with a linked checklist keeps its old click: it opens
// just the checklist in place, not the sheet.
describe('a click on a to-do with a checklist', () => {
  let container: HTMLDivElement;
  let root: Root;
  const onEdit = vi.fn();
  const ITEM = 'Pack the spare keys';
  const list = { id: 'list1', group_id: 'g1', title: 'Moving out', linked_task_id: 't1' } as Checklist;
  const items = [{ id: 'i1', checklist_id: 'list1', group_id: 'g1', label: ITEM, is_done: false, order: 0, deleted: false } as ChecklistTaskItem];
  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    onEdit.mockClear();
    act(() =>
      root.render(
        <TaskRow
          task={task({ linked_checklist_id: 'list1' })}
          groupMembers={[]}
          memberProfiles={{}}
          currentUserId="u1"
          onToggleComplete={vi.fn()}
          edits={EDITS}
          onSnooze={vi.fn()}
          onEdit={onEdit}
          onRequestDelete={vi.fn()}
          checklistsById={{ list1: list }}
          checklistItemsByChecklistId={{ list1: items }}
        />
      )
    );
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('opens just the checklist from the title', () => {
    expect(container.textContent).not.toContain('checklist panel');
    act(() => void container.querySelector(`button[aria-label^="Open the checklist"]`)?.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(onEdit).not.toHaveBeenCalled();
    expect(container.textContent).toContain('checklist panel');
  });
});
