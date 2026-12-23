import type * as real from "../../../../../packages/core/src/data/use-store-loaded";

// core's useStoreLoaded for the screen demo: the seeded stores are loaded at once.
export function useStoreLoaded(): boolean {
  return true;
}

// core's useStoreDrawable (HOUP-968): the seeded stores can draw at once too.
export function useStoreDrawable(): boolean {
  return true;
}

// core's useStoreAnswered (HOUP-1116): the demo's data is all there is, so a record it lacks is really not found.
export function useStoreAnswered(): boolean {
  return true;
}

export function storeSettled(): boolean {
  return true;
}

// The same rule outside a component.
export function storeDrawable(): boolean {
  return true;
}

// The demo build swaps the whole file, so an export missing here breaks it.
// The typecheck fails first when core adds one.
({ useStoreLoaded, useStoreDrawable, storeDrawable, useStoreAnswered, storeSettled }) satisfies typeof real;
