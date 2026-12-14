// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { todayISO, type HouseholdTask } from '@homeup/core';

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

import { TaskRow } from './task-row';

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
          onUpdate={vi.fn()}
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
