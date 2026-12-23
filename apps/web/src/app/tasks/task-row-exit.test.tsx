// @vitest-environment jsdom
// A ticked row waits for its leaving animation before it saves. Leaving the
// page in that second must not lose the tick. And both rows show everyone a
// to-do is for.
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { todayISO, type HeroItem, type HouseholdTask } from '@homeup/core';

vi.mock('@homeup/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@homeup/core')>()),
  useModules: () => ({ server: () => true, feature: () => true, enabled: [] }),
  useEntityCommentCount: () => ({ count: 0, loading: false, refresh: () => {} }),
  useAddChecklistToTask: () => ({ addChecklist: vi.fn() }),
  useRows: () => [],
}));
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({}) }));
// The swipe that ticks a row, as a button.
vi.mock('@/components/ui/swipe-actions', () => ({
  SwipeActions: ({ children, onSwipeRight }: { children: ReactNode; onSwipeRight: () => void }) => (
    <div>
      <button data-swipe-done onClick={onSwipeRight} />
      {children}
    </div>
  ),
}));

import { HeroTaskRow, TaskRow } from './task-row';

const people = ['ava', 'noa'];
const profiles = Object.fromEntries(people.map((id) => [id, { email: `${id}@x`, name: id, avatar: null }]));
const task = {
  id: 't1', group_id: 'g1', title: 'Clean the kitchen', due_date: todayISO(), due_time: null, priority: 'medium',
  assigned_to: 'ava', assignees: people, notes: null, recurrence_days: null, offset_days: null, done: false,
  completed_at: null, template_key: null, sort_order: 0, deleted: false, private: false,
  created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z',
} as HouseholdTask;
const item = {
  id: 't1', type: 'task', title: task.title, date: task.due_date, done: false, assignedTo: 'ava', assignees: people, task,
} as unknown as HeroItem;

const EDITS = { reassign: vi.fn(), togglePrivate: vi.fn(), setPriority: vi.fn(), setRepeat: vi.fn(), setField: vi.fn() };
let container: HTMLDivElement;
let root: Root;
const onToggle = vi.fn();
const taskRow = () => (
  <TaskRow task={task} groupMembers={[]} memberProfiles={profiles} currentUserId="ava" onToggleComplete={onToggle}
    edits={EDITS} onSnooze={vi.fn()} onEdit={vi.fn()} onRequestDelete={vi.fn()} />
);
const heroRow = () => (
  <HeroTaskRow item={item} groupMembers={[]} profiles={profiles} currentUserId="ava" onToggle={onToggle}
    edits={EDITS} onSnooze={vi.fn()} onEdit={vi.fn()} />
);

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  onToggle.mockClear();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  vi.useRealTimers();
  container.remove();
});

for (const [name, row] of [['Tasks', taskRow], ['Home', heroRow]] as const) {
  it(`${name}: leaving the page right after a tick still saves it, once`, () => {
    act(() => root.render(row()));
    act(() => container.querySelector<HTMLElement>('[data-swipe-done]')!.click());
    expect(onToggle).not.toHaveBeenCalled();
    act(() => root.unmount());
    expect(onToggle).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(5000);
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it(`${name}: the row shows both people`, () => {
    act(() => root.render(row()));
    expect(container.querySelector('[title="ava, noa"]')?.textContent).toBe('an');
    act(() => root.unmount());
  });
}
