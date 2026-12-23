// The one place a grocery item's status changes: every tap, swipe, edit sheet,
// widget and Assistant tool writes the patch groceryStatusPatch makes, so "Got"
// always counts in the day's shop and starts the shelf-life clock.
// grocery-status-writes.test.ts fails a file that writes its own.
import { toISODate } from '../../date-utils';
import type { GroceryItem } from '../../types';

type Status = GroceryItem['status'];

/** Whether the household has the item: at home (have), or in the trolley (bought). */
export function isInStock(item: Pick<GroceryItem, 'status'> | null | undefined): boolean {
  return item?.status === 'have' || item?.status === 'bought';
}

/**
 * The patch that moves an item to `status`. The target is explicit, never the
 * inverse of the item's current status.
 *
 * - `today`: the person's local day. Leave it out on a device; the server
 *   passes the person's own (personToday), since its clock is on UTC.
 * - `since`: when it got that status (a day, or a time), to put an item back
 *   as it was or record a buy after the fact. Now when left out.
 * - `priceCents`: what it cost, for the trip's total. The last price stays when left out. The recipe note goes
 *   once the item is no longer needed; the person's own notes stay.
 */
export function groceryStatusPatch(
  status: Status,
  opts: { now?: Date; today?: string; since?: string | null; priceCents?: number | null } = {},
): Partial<GroceryItem> & Pick<GroceryItem, 'status' | 'last_purchased_at'> & { status_changed_at: string } {
  const now = opts.now ?? new Date();
  const { since } = opts;
  // A bare day is its noon, so it stays that day in every time zone near it.
  const at = !since ? now.toISOString() : since.length === 10 ? `${since}T12:00:00.000Z` : since;
  return {
    status,
    status_changed_at: at,
    last_purchased_at: status === 'bought' ? (since?.slice(0, 10) ?? opts.today ?? toISODate(now)) : null,
    ...(status === 'bought' && opts.priceCents !== undefined ? { last_price: opts.priceCents } : {}),
    ...(status === 'needed' ? {} : { recipe_note: null, recipe_source_id: null }),
  };
}

/**
 * groceryStatusPatch for an item at hand: its own price is what it cost unless
 * the caller knows better (a card passes the library's price as a fallback).
 */
export function applyGroceryDisposition(
  item: Pick<GroceryItem, 'price_cents'>,
  target: Status,
  opts: { now?: Date; today?: string; priceCents?: number | null } = {},
): ReturnType<typeof groceryStatusPatch> {
  return groceryStatusPatch(target, { ...opts, priceCents: opts.priceCents !== undefined ? opts.priceCents : (item.price_cents ?? null) });
}

/** What puts an item back exactly as it was before a status change, for Undo. */
export function groceryStatusRestore(
  item: GroceryItem,
): Pick<GroceryItem, 'status' | 'status_changed_at' | 'last_purchased_at' | 'last_price' | 'recipe_note' | 'recipe_source_id'> {
  const { status, status_changed_at, last_purchased_at, last_price, recipe_note, recipe_source_id } = item;
  return { status, status_changed_at, last_purchased_at, last_price, recipe_note, recipe_source_id };
}
