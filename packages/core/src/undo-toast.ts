// One Undo for both apps: a message with an Undo button, shown through the
// message door (app-toast.ts). The batching, and what Undo can put back, is
// pending-actions.ts's: a batch lives exactly as long as its message is on screen.
import { appToast, type AppToastOptions } from './app-toast';
import {
  createUndoPatchPill,
  createUndoPill,
  DEFAULT_PENDING_DELAY_MS,
  type ShowUndoPill,
  type UndoPatchOptions,
  type UndoPill,
  type UndoPillOptions,
} from './pending-actions';

/** How long an Undo stays on screen. */
export const UNDO_TOAST_MS = DEFAULT_PENDING_DELAY_MS;

/** "Item deleted", "3 items deleted". */
export const deletedLabel = (count: number) => (count === 1 ? 'Item deleted' : `${count} items deleted`);

/**
 * Says what was done and offers to take it back. Each one keeps its own Undo unless `pill` names a shared one.
 * What can only happen once the Undo has gone starts from `onClosed`, never from a timer of its own: a message stays longer while a mouse is on it.
 */
export function undoToast(message: string, onUndo: () => void, opts: { ms?: number; pill?: string; onClosed?: () => void } = {}): void {
  appToast.message(message, { duration: opts.ms ?? UNDO_TOAST_MS, action: { label: 'Undo', run: onUndo }, pill: opts.pill, onClosed: opts.onClosed });
}

let nextPresenterId = 0;

/** A pill of its own, for one presenter, so "added to list" and "snoozed" never take each other's place. */
function doorPill(placement?: AppToastOptions['placement']): ShowUndoPill {
  const pill = `undo-${++nextPresenterId}`;
  return (label, { durationMs, onUndo, onClosed }) => {
    appToast.message(label, { duration: durationMs, action: { label: 'Undo', run: onUndo }, pill, onClosed, placement });
  };
}

export type UndoToastPresenter<T> = UndoPill<T>;

/** Quick taps of the same kind share one pill with a running count. Memoize it: one per screen and kind. */
export function createUndoToastPresenter<T>(options: UndoPillOptions<T> & Pick<AppToastOptions, 'placement'>): UndoToastPresenter<T> {
  return createUndoPill<T>(doorPill(options.placement), options);
}

/** Patch rows now, with an Undo pill that writes their previous values back. */
export function createUndoPatchPresenter<Row extends { id: string }>(options: UndoPatchOptions<Row>) {
  return createUndoPatchPill<Row>(doorPill(), options);
}

export type UndoPatchPresenter<Row extends { id: string }> = ReturnType<typeof createUndoPatchPresenter<Row>>;
