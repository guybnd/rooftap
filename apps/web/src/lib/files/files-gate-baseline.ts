// Files that still reach storage outside the file gate, with how many calls
// each has (files-gate-only.test.ts). HOUP-849 and HOUP-850 move them onto
// the gate. This list only shrinks: when a file moves, delete its line. A
// stale line only warns (scripts/guard-baseline.mjs), so merge order cannot
// break main.
export const FILES_GATE_BASELINE: Record<string, number> = {
  "apps/web/src/app/costs/cost-documents.tsx": 3,
  "apps/web/src/lib/assistant/photos.ts": 2,
  // removeStoredFile's fallback for a server from before the gate: one for every caller.
  "packages/core/src/data/file-gate-client.ts": 1,
  "packages/core/src/modules/assistant/assistant-photos.ts": 2,
  "packages/core/src/modules/documents/documents.ts": 4,
  "packages/core/src/modules/groceries/grocery-sessions.ts": 1,
  "packages/core/src/modules/recipes/photos.ts": 4,
  "packages/core/src/modules/search/photos.ts": 3,
};
