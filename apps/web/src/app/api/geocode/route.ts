import { lookupRefusal } from "@/lib/limits";
import { geocodeAddress } from "@/lib/gateways/maps";
import { refuse, sessionRoute } from "@/lib/api-route";

// HOUP-149: native has no Mapbox token in its bundle (by design — see
// apps/mobile/src/features/homesearch/create-apartment-from-parsed.ts), so
// it geocodes through this authed proxy instead of calling Mapbox directly.
// Auth goes through the shared, Bearer-capable getSessionUser (same as
// push/device-token/route.ts) — NOT the cookie-only createServerSupabase()
// gate geocode-backfill/route.ts uses, which would 401 every native call.
// The Mapbox token (NEXT_PUBLIC_MAPBOX_TOKEN) only ever reads server-side
// here; it is never returned to the client.
export const GET = sessionRoute({}, async ({ userId, query }) => {
  const address = query.get("address");
  if (!address) {
    return refuse(400, "Missing address");
  }
  const suburb = query.get("suburb");

  const refused = await lookupRefusal(userId);
  if (refused) return refused;

  const coords = await geocodeAddress(address, suburb);
  if (!coords) {
    return refuse(404, "Not found");
  }

  return coords;
});
