// core's useStoreLoaded for the screen demo: the seeded stores are loaded at once.
export function useStoreLoaded(): boolean {
  return true;
}

// core's useStoreDrawable (HOUP-968): the seeded stores can draw at once too.
export function useStoreDrawable(): boolean {
  return true;
}
