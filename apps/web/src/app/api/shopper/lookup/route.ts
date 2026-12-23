import { runLookup } from "@/lib/shopper/lookup";
import { errorText, refuse } from "@/lib/api-route";
import { wantRoute } from "@/lib/shopper/route-helpers";

// HOUP-434: check a want's prices now, across every source that applies to
// the household. The apps call this when a want is added and when one is
// opened after its last check went stale (core isWantStale); the daily
// refresh covers the rest. Results land in the synced offer and snapshot
// tables; the response only says how it went.
export const maxDuration = 60;

export const POST = wantRoute({ wantId: async ({ json }) => (await json()).wantId, onError: (err) => refuse(502, errorText(err, "Lookup failed")) }, async (req) => {
  if (req.want.status === "bought") return { offers: 0, sources: [], failed: [] };
  return await runLookup(req.admin, req.want, req.group);
});
