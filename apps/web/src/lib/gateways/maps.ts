import { appEnv } from "@/lib/env";
import { MAPBOX_API } from "@homeup/core";

// Maps in one place (HOUP-862, gateway audit): geocoding, directions, static
// map pictures and the map token all go to Mapbox through this file, so
// another map provider changes this file only. outside-hosts.test.ts fails
// MAPBOX_API imported anywhere else (core's key check aside).

/** The map token for the browser's map views, or undefined when the server has none (the views then hide). */
export function mapToken(): string | undefined {
  return appEnv.NEXT_PUBLIC_MAPBOX_TOKEN || undefined;
}

/** A picture of a pin on the map, or null with no token. */
export function staticMapUrl(lat: number, lng: number): string | null {
  const token = mapToken();
  if (!token) return null;
  return `${MAPBOX_API}/styles/v1/mapbox/streets-v11/static/pin-s+ef4444(${lng},${lat})/${lng},${lat},14/600x300@2x?access_token=${token}`;
}

export type RouteProfile = "walking" | "driving" | "driving-traffic" | "cycling";

/**
 * Mapbox's answer for a route through `coordinates` ("lng,lat;lng,lat"):
 * `full` asks for the line and turn-by-turn steps, otherwise only the time
 * and distance. `{ status, error }` when Mapbox refuses, null with no token.
 */
export async function routeBetween(
  profile: RouteProfile,
  coordinates: string,
  { full = false, timeoutMs = 10_000 }: { full?: boolean; timeoutMs?: number } = {}
): Promise<{ ok: true; data: any } | { ok: false; status: number; error: string } | null> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const token = mapToken();
  if (!token) return null;
  const detail = full ? "geometries=geojson&overview=full&steps=true" : "overview=false";
  const res = await fetch(`${MAPBOX_API}/directions/v5/mapbox/${profile}/${coordinates}?${detail}&access_token=${token}`, {
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) return { ok: false, status: res.status, error: await res.text() };
  return { ok: true, data: await res.json() };
}
export async function geocodeAddress(
  address: string,
  suburb?: string | null
): Promise<{ lat: number; lng: number } | null> {
  const token = mapToken();
  if (!token) return null;

  const query = suburb ? `${address}, ${suburb}, Australia` : `${address}, Australia`;
  const url = `${MAPBOX_API}/search/geocode/v6/forward?q=${encodeURIComponent(query)}&country=AU&limit=1&access_token=${token}`;

  const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) return null;

  const data = await res.json();
  const coords = data.features?.[0]?.geometry?.coordinates;
  if (!coords) return null;

  return { lng: coords[0], lat: coords[1] };
}

/** A place anywhere in the world: the welcome flow's home address. */
export interface HomePlace {
  lat: number;
  lng: number;
  /** What Mapbox calls it, for the address field ("12 Rose Street, Haifa, Israel"). */
  label: string;
  /** ISO 3166 alpha-2, upper case, when Mapbox knows it. */
  country: string | null;
}

function toHomePlace(feature: unknown): HomePlace | null {
  const f = feature as {
    geometry?: { coordinates?: [number, number] };
    properties?: { full_address?: string; name?: string; place_formatted?: string; context?: { country?: { country_code?: string } } };
  } | null;
  const coords = f?.geometry?.coordinates;
  if (!coords) return null;
  const p = f?.properties ?? {};
  const label = p.full_address ?? [p.name, p.place_formatted].filter(Boolean).join(", ");
  const code = p.context?.country?.country_code;
  return { lng: coords[0], lat: coords[1], label, country: code ? code.toUpperCase() : null };
}

/**
 * Finds a home address or town anywhere, unlike geocodeAddress (Australian
 * listings). `country` (the device's region) is tried first.
 */
export async function geocodeHomePlace(query: string, country?: string | null): Promise<HomePlace | null> {
  const token = mapToken();
  if (!token || !query.trim()) return null;
  const find = async (only: string | null) => {
    const params = new URLSearchParams({ q: query.trim(), limit: "1", access_token: token });
    if (only) params.set("country", only.toLowerCase());
    const res = await fetch(`${MAPBOX_API}/search/geocode/v6/forward?${params}`, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return null;
    const data = await res.json();
    return toHomePlace(data.features?.[0]);
  };
  // The device's country first, so "Bondi" is the one nearby; then anywhere.
  const near = country && /^[A-Za-z]{2}$/.test(country) ? await find(country) : null;
  return near ?? (await find(null));
}

/** The address at a point, for "Use where I am now". */
export async function reverseGeocodeHomePlace(lat: number, lng: number): Promise<HomePlace | null> {
  const token = mapToken();
  if (!token) return null;
  const params = new URLSearchParams({ longitude: String(lng), latitude: String(lat), limit: "1", access_token: token });
  const res = await fetch(`${MAPBOX_API}/search/geocode/v6/reverse?${params}`, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) return null;
  const data = await res.json();
  const place = toHomePlace(data.features?.[0]);
  // Keep the point the person is at, not the centre of the address Mapbox found.
  return place ? { ...place, lat, lng } : null;
}
