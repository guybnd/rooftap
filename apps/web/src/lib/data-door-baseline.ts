// What still reaches the database by hand before the database door (HOUP-872).
// Both lists only shrink: move a file's queries into a core data function (or
// its client into lib/supabase/), then lower its number or delete its line.
// data-door.test.ts fails a file that does more than its line allows.

/** Screens and components with raw `.from('table')`, `.rpc('fn')` or `.channel(` calls, and how many. */
export const RAW_QUERY_BASELINE: Record<string, number> = {
  "apps/mobile/src/app/(tabs)/documents/index.tsx": 1,
  "apps/mobile/src/app/(tabs)/groceries/index.tsx": 2,
  "apps/mobile/src/app/(tabs)/tasks/index.tsx": 1,
  "apps/mobile/src/app/apartment/[id].tsx": 1,
  "apps/mobile/src/features/homesearch/apartment-card.tsx": 1,
  "apps/mobile/src/features/homesearch/create-apartment-from-parsed.ts": 2,
  "apps/mobile/src/features/homesearch/preliminary-score.tsx": 3,
  "apps/mobile/src/features/settings/panels/groceries-settings.tsx": 1,
  "apps/mobile/src/features/settings/panels/home-profile-settings.tsx": 2,
  "apps/web/src/app/apartment/[id]/page.tsx": 1,
  "apps/web/src/app/apartment/bulk/page.tsx": 1,
  "apps/web/src/app/apartment/new/page.tsx": 2,
  "apps/web/src/app/costs/cost-documents.tsx": 6,
  "apps/web/src/app/documents/page.tsx": 1,
  "apps/web/src/app/groceries/page.tsx": 3,
  "apps/web/src/app/share-target/page.tsx": 4,
  "apps/web/src/app/tasks/page.tsx": 1,
  "apps/web/src/components/apartment-card.tsx": 1,
  "apps/web/src/components/apartment-grid.tsx": 1,
  "apps/web/src/components/capture/capture-sheet.tsx": 1,
  "apps/web/src/components/groceries-settings.tsx": 1,
  "apps/web/src/components/home-profile-settings.tsx": 2,
  "apps/web/src/components/preliminary-score.tsx": 6,
  "apps/web/src/hooks/use-overdue-task-count.ts": 3,
  "apps/web/src/lib/data-cache.tsx": 1,
  "apps/web/src/lib/use-section.ts": 3,
};

/** Files that build their own Supabase client instead of using a door in lib/supabase/. */
export const CLIENT_BUILD_BASELINE: string[] = [];
