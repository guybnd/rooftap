import { beforeEach, expect, it, vi } from 'vitest';

interface Shown {
  label: string;
  id: string;
  action: { onClick: () => void };
  onDismiss: () => void;
  onAutoClose: () => void;
}
const shown = vi.hoisted(() => [] as Shown[]);
// The app's own door (app-toast-door.tsx) onto a stand-in for the toast library.
vi.mock('@/lib/toast', () => ({ toast: (label: string, options: Omit<Shown, 'label'>) => shown.push({ label, ...options }) }));

import '@/components/app-toast-door';
import { createUndoPatchPresenter, createUndoToastPresenter, deletedLabel } from './undo-toast';

beforeEach(() => {
  shown.length = 0;
  vi.useFakeTimers();
});

it('Undo works while the pointer keeps the toast up past its duration', () => {
  let row = { id: 'a', due: '2026-12-28' };
  const presenter = createUndoPatchPresenter<typeof row>({
    message: (n) => `${n} snoozed`,
    apply: (_id, patch) => {
      row = { ...row, ...patch };
    },
  });
  presenter.run(row, { due: '2026-12-29' });
  vi.advanceTimersByTime(6000);
  shown.at(-1)!.action.onClick();
  expect(row.due).toBe('2026-12-28');
});

it('two deletes share one toast; once it closed, the next starts again at one', () => {
  const restoreAll = vi.fn();
  const presenter = createUndoToastPresenter<string>({ message: deletedLabel, restoreAll });
  presenter.addAndShow('a');
  presenter.addAndShow('b');
  expect(shown.map((s) => s.label)).toEqual(['Item deleted', '2 items deleted']);
  expect(shown[0].id).toBe(shown[1].id);
  shown.at(-1)!.onAutoClose();
  presenter.addAndShow('c');
  expect(shown.at(-1)!.label).toBe('Item deleted');
  shown.at(-1)!.action.onClick();
  expect(restoreAll.mock.calls).toEqual([[['c']]]);
});

it('two presenters never share a toast', () => {
  createUndoToastPresenter<string>({ message: deletedLabel }).addAndShow('a');
  createUndoToastPresenter<string>({ message: deletedLabel }).addAndShow('b');
  expect(shown[0].id).not.toBe(shown[1].id);
});
