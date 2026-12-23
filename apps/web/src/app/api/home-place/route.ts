import { NextRequest, NextResponse } from "next/server";
import { lookupRefusal } from "@/lib/limits";
import { getSessionUser } from "@/lib/supabase/session";
import { geocodeHomePlace, reverseGeocodeHomePlace } from "@/lib/gateways/maps";

// The welcome flow's Where step (core first-run.ts) on both apps: finds the
// household's address anywhere in the world (?q=, with ?country= the device's
// region to try first) or names the point the person is at (?lat=&lng=).
// Bearer-capable like /api/geocode, so the phone can call it, and the Mapbox
// token stays here. 404 when nothing matches or the server has no token; the
// apps then keep the typed address without a point.
export async function GET(request: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = request.nextUrl;
  const q = searchParams.get("q");
  const lat = Number(searchParams.get("lat"));
  const lng = Number(searchParams.get("lng"));
  const hasPoint = searchParams.has("lat") && searchParams.has("lng") && Number.isFinite(lat) && Number.isFinite(lng);
  if (!q?.trim() && !hasPoint) return NextResponse.json({ error: "Missing q or lat/lng" }, { status: 400 });

  const refused = await lookupRefusal(user.id);
  if (refused) return refused;

  const place = hasPoint ? await reverseGeocodeHomePlace(lat, lng) : await geocodeHomePlace(q ?? "", searchParams.get("country"));
  if (!place) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(place);
}
