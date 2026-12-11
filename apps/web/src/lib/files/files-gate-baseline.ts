// Files that still reach storage outside the file gate, with how many calls
// each has (files-gate-only.test.ts). HOUP-849 and HOUP-850 move them onto
// the gate. This list only shrinks: when a file moves, delete its line.
export const FILES_GATE_BASELINE: Record<string, number> = {
  "apps/web/src/app/apartment/new/page.tsx": 2,
  "apps/web/src/app/api/account/delete/route.ts": 3,
  "apps/web/src/app/api/parse-listing/route.ts": 3,
  "apps/web/src/app/api/recipe-photo/route.ts": 1,
  "apps/web/src/app/costs/cost-documents.tsx": 4,
  "apps/web/src/lib/assistant/photo-tool.ts": 2,
  "apps/web/src/lib/assistant/photos.ts": 7,
  "apps/web/src/lib/demo-account/reset.ts": 2,
  "apps/web/src/lib/recipe-photo-server.ts": 2,
  "packages/core/src/modules/assistant/assistant-photos.ts": 2,
  "packages/core/src/modules/documents/documents.ts": 6,
  "packages/core/src/modules/groceries/grocery-sessions.ts": 1,
  "packages/core/src/modules/recipes/photos.ts": 4,
  "packages/core/src/modules/search/photos.ts": 4,
};
