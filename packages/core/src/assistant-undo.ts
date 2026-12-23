// What Undo on an Assistant reply's card of changes does, one rule for the web
// and the phone. Outside the Assistant's folder, since it knows how a grocery
// is put back.
import type { ChangeGroup } from './modules/assistant/assistant-view';
import { groceryStatusPatch } from './modules/groceries/grocery-items';
import type { GroceryItem } from './types';

const UNDOABLE_CHANGE_KINDS = new Set(['tasks', 'groceries', 'costs', 'setup']);

/** One step of a card's Undo: put a grocery back as it was (`restore`), or remove the item the reply added. */
export interface ChangeUndoStep {
  id: string;
  restore: Partial<GroceryItem> | null;
}

/**
 * What Undo on a card of changes does, or null when the card offers none:
 * every change must be one it can take back. An item that was there already
 * is not the reply's to touch, and a grocery is removed only when the server
 * said it was new.
 */
export function changeGroupUndo(group: ChangeGroup): ChangeUndoStep[] | null {
  if (group.title || !UNDOABLE_CHANGE_KINDS.has(group.rowKind ?? '')) return null;
  const steps: ChangeUndoStep[] = [];
  for (const c of group.changes) {
    if (c.already) continue;
    if (!c.id || c.undone) return null;
    if (c.undo?.tool === 'update_grocery_item') {
      const { grocery_item_id: _id, since, status, ...was } = c.undo.args as Partial<GroceryItem> & { grocery_item_id?: string; since?: string };
      steps.push({ id: c.id, restore: { ...was, ...(status ? groceryStatusPatch(status, { since, priceCents: was.price_cents }) : {}) } });
    } else if (c.verb === 'added' && (c.undo || group.rowKind !== 'groceries')) {
      steps.push({ id: c.id, restore: null });
    } else return null;
  }
  return steps.length ? steps : null;
}
