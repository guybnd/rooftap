// Server files that still read or write a table with a privacy rule (core
// privacy.ts: private, own or kept rows) without the privacy door, and how
// many such calls each has. admin-door.test.ts fails a file over its number.
// This list only shrinks: move a read onto toolData (lib/mcp/tool-data.ts),
// then lower the number or delete the line. A stale line only warns
// (scripts/guard-baseline.mjs), so merge order cannot break main.
//
// Each line says why it is still by hand.
export const ADMIN_DOOR_BASELINE: Record<string, number> = {
  // Deletes the leaving person's own files across tables.
  "apps/web/src/app/api/account/delete/route.ts": 2,
  // Inserts the person's imported to-do into their own household.
  "apps/web/src/app/api/calendar/import/route.ts": 1,
  // Reads a document by id across the person's households, then canSee and the file gate check it.
  "apps/web/src/app/api/parse-event/route.ts": 1,
  // Scheduled price checks on every household's watched items (no person is asking).
  "apps/web/src/app/api/shopper/refresh/route.ts": 2,
  "apps/web/src/app/api/shopper/scout/[id]/route.ts": 2,
  "apps/web/src/lib/shopper/lookup.ts": 1,
  // The price alert of that same check: marks the watch as told, once.
  "apps/web/src/lib/shopper/price-alert.ts": 2,
  // Reads a watch by id for the person asking, then checks membership and isKeptFrom by hand.
  "apps/web/src/lib/shopper/route-helpers.ts": 1,
  "apps/web/src/lib/shopper/scout-thread.ts": 2,
  "apps/web/src/lib/shopper/scout.ts": 6,
  // The file gate: opens a file only if the viewer may see every row naming it.
  "apps/web/src/app/api/storage/route.ts": 2,
  "apps/web/src/lib/files/gate.ts": 1,
  // Inserts the Assistant's copied photo as the person's own document.
  "apps/web/src/lib/assistant/photo-tool.ts": 1,
};
