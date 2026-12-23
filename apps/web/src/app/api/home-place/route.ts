import { lookupRefusal } from "@/lib/limits";
import { geocodeHomePlace, reverseGeocodeHomePlace } from "@/lib/gateways/maps";
import { refuse, sessionRoute } from "@/lib/api-route";

// The welcome flow's Where step (core first-run.ts) on both apps: finds the
// household's address anywhere in the world (?q=, with ?country= the device's
// region to try first) or names the point the person is at (?lat=&lng=).
// Bearer-capable like /api/geocode, so the phone can call it, and the Mapbox
// token stays here. 404 when nothing matches or the server has no token; the
// apps then keep the typed address without a point.
export const GET = sessionRoute({}, async ({ userId, query }) => {
  const q = query.get("q");
  const lat = Number(query.get("lat"));
  const lng = Number(query.get("lng"));
  const hasPoint = query.has("lat") && query.has("lng") && Number.isFinite(lat) && Number.isFinite(lng);
  if (!q?.trim() && !hasPoint) return refuse(400, "Missing q or lat/lng");

  const refused = await lookupRefusal(userId);
  if (refused) return refused;

  const place = hasPoint ? await reverseGeocodeHomePlace(lat, lng) : await geocodeHomePlace(q ?? "", query.get("country"));
  if (!place) return refuse(404, "Not found");
  return place;
});
