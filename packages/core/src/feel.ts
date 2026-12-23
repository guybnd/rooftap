// Haptics door. A hook in core that does something the person should feel (a
// recipe put on the list, a step turned) says so here, and each app plays it
// through its own haptics (lib/feel-door.ts in the phone and the web app plugs
// them in once, where the app starts). A browser with none does nothing.

/** The named pulses of packages/ui lib/haptics (Hearth HA). */
export type Feel = 'select' | 'tick' | 'commit' | 'success' | 'warn' | 'error' | 'remove' | 'celebrate';

let played: ((kind: Feel) => void) | null = null;

/** Plugs in the app's haptics; null takes them out again. */
export function setFeel(next: ((kind: Feel) => void) | null): void {
  played = next;
}

/** Plays one pulse on a device that has them. */
export function feel(kind: Feel): void {
  played?.(kind);
}
