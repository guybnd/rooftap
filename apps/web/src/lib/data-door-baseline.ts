// What still reaches the database by hand before the database door (HOUP-872).
// Both lists only shrink: move a file's queries into a core data function (or
// its client into lib/supabase/), then lower its number or delete its line.
// data-door.test.ts fails a file that does more than its line allows. A stale
// line only warns (scripts/guard-baseline.mjs), so merge order cannot break main.

/** Screens and components with raw `.from('table')`, `.rpc('fn')` or `.channel(` calls, and how many. */
export const RAW_QUERY_BASELINE: Record<string, number> = {};

/** Files that build their own Supabase client instead of using a door in lib/supabase/. */
export const CLIENT_BUILD_BASELINE: string[] = [];
