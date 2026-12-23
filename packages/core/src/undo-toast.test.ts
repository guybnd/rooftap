// HOUP-327 review follow-up: locks in the restoreAll branch added to fix the
// checklist screen's per-item-sync bug (a batched restore synced completion
// against a stale projection when `restore` fired once per item).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAppToast, type AppToastOptions } from './app-toast';
import { createUndoPatchPresenter, createUndoToastPresenter, undoDeleteToast, undoToast } from './undo-toast';

const toastMessage = vi.fn((_message: string, _options?: AppToastOptions) => undefined);
beforeEach(() => {
  toastMessage.mockClear();
  setAppToast({ message: toastMessage, success: () => {}, error: () => {} });
});
afterEach(() => setAppToast(null));

function pressUndo(): void {
  toastMessage.mock.calls.at(-1)![1]!.action!.run();
}

describe('undoToast', () => {
  it('each one keeps its own Undo, and a batch shares one pill', () => {
    undoToast('Deleted Mia', () => {});
    undoDeleteToast(1, () => {});
    undoDeleteToast(2, () => {});
    expect(toastMessage.mock.calls.map(([text, o]) => [text, o?.pill, o?.action?.label])).toEqual([
      ['Deleted Mia', undefined, 'Undo'],
      ['Item deleted', 'undo-delete', 'Undo'],
      ['2 items deleted', 'undo-delete', 'Undo'],
    ]);
  });

  it('two presenters never take each other\'s place', () => {
    const make = () => createUndoToastPresenter<number>({ message: (n) => `${n}`, restore: () => {} });
    make().addAndShow(1);
    make().addAndShow(1);
    const [a, b] = toastMessage.mock.calls.map(([, o]) => o?.pill);
    expect(a).toBeTruthy();
    expect(a).not.toBe(b);
  });
});

describe('createUndoToastPresenter', () => {
  it('prefers restoreAll, calling it once with the whole batch', () => {
    const restore = vi.fn();
    const restoreAll = vi.fn();
    const presenter = createUndoToastPresenter<number>({
      message: (n) => `${n} items deleted`,
      restore,
      restoreAll,
    });

    presenter.addAndShow(1);
    presenter.addAndShow(2);
    presenter.addAndShow(3);

    pressUndo();

    expect(restoreAll).toHaveBeenCalledTimes(1);
    expect(restoreAll).toHaveBeenCalledWith([1, 2, 3]);
    expect(restore).not.toHaveBeenCalled();
  });

  it('falls back to restore called once per item when restoreAll is not supplied', () => {
    const restore = vi.fn();
    const presenter = createUndoToastPresenter<number>({
      message: (n) => `${n} items deleted`,
      restore,
    });

    presenter.addAndShow(1);
    presenter.addAndShow(2);

    pressUndo();

    expect(restore).toHaveBeenCalledTimes(2);
    expect(restore.mock.calls[0][0]).toBe(1);
    expect(restore.mock.calls[1][0]).toBe(2);
  });
});

describe('createUndoPatchPresenter', () => {
  type Row = { id: string; name: string; status: string };

  it('applies the patch now and writes the previous values back on Undo', () => {
    const apply = vi.fn();
    const presenter = createUndoPatchPresenter<Row>({
      message: (n, latest) => (n === 1 ? `${latest.name} added` : `${n} added`),
      apply,
    });

    presenter.run({ id: 'a', name: 'Milk', status: 'have' }, { status: 'needed' });
    expect(apply).toHaveBeenLastCalledWith('a', { status: 'needed' });
    expect(toastMessage.mock.calls.at(-1)![0]).toBe('Milk added');

    pressUndo();
    expect(apply).toHaveBeenLastCalledWith('a', { status: 'have' });
  });

  it('coalesces a batch into one pill and restores every row', () => {
    const apply = vi.fn();
    const presenter = createUndoPatchPresenter<Row>({ message: (n) => `${n} added`, apply });

    presenter.run(
      [
        { id: 'a', name: 'Milk', status: 'have' },
        { id: 'b', name: 'Eggs', status: 'bought' },
      ],
      { status: 'needed' },
    );
    expect(toastMessage.mock.calls.at(-1)![0]).toBe('2 added');

    apply.mockClear();
    pressUndo();
    expect(apply.mock.calls).toEqual([
      ['a', { status: 'have' }],
      ['b', { status: 'bought' }],
    ]);
  });
});
