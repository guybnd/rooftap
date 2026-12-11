import { appEnv } from "@/lib/env";
export async function geocodeAddress(
  address: string,
  suburb?: string | null
): Promise<{ lat: number; lng: number } | null> {
  const token = appEnv.NEXT_PUBLIC_MAPBOX_TOKEN;
  if (!token) return null;

  const query = suburb ? `${address}, ${suburb}, Australia` : `${address}, Australia`;
  const url = `https://api.mapbox.com/search/geocode/v6/forward?q=${encodeURIComponent(query)}&country=AU&limit=1&access_token=${token}`;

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
  const token = appEnv.NEXT_PUBLIC_MAPBOX_TOKEN;
  if (!token || !query.trim()) return null;
  const find = async (only: string | null) => {
    const params = new URLSearchParams({ q: query.trim(), limit: "1", access_token: token });
    if (only) params.set("country", only.toLowerCase());
    const res = await fetch(`https://api.mapbox.com/search/geocode/v6/forward?${params}`, { signal: AbortSignal.timeout(10_000) });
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
  const token = appEnv.NEXT_PUBLIC_MAPBOX_TOKEN;
  if (!token) return null;
  const params = new URLSearchParams({ longitude: String(lng), latitude: String(lat), limit: "1", access_token: token });
  const res = await fetch(`https://api.mapbox.com/search/geocode/v6/reverse?${params}`, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) return null;
  const data = await res.json();
  const place = toHomePlace(data.features?.[0]);
  // Keep the point the person is at, not the centre of the address Mapbox found.
  return place ? { ...place, lat, lng } : null;
}
