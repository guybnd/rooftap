import { reportError } from "@homeup/core";
import { lookupRefusal } from "@/lib/limits";
import { queryOverpass } from "@/lib/gateways/overpass";
import type { NearbyPOI } from '@homeup/core';
import { refuse, sessionRoute } from "@/lib/api-route";

const cache = new Map<string, { pois: NearbyPOI[]; expires: number }>();
const CACHE_TTL_MS = 10 * 60 * 1000;

interface OverpassElement {
  type: string;
  id: number;
  lat: number;
  lon: number;
  tags?: Record<string, string>;
}

function categorize(tags?: Record<string, string>): NearbyPOI["category"] {
  if (tags?.shop === "supermarket") return "supermarket";
  if (tags?.railway === "station") return "train_station";
  if (tags?.railway === "tram_stop") return "tram_stop";
  return "bus_stop";
}

function buildBBoxQuery(south: number, west: number, north: number, east: number): string {
  return `[out:json][timeout:20];(node["shop"="supermarket"](${south},${west},${north},${east});node["highway"="bus_stop"](${south},${west},${north},${east});node["railway"="tram_stop"](${south},${west},${north},${east});node["railway"="station"](${south},${west},${north},${east}););out body;`;
}

function parseElements(elements: OverpassElement[], south: number, west: number, north: number, east: number): NearbyPOI[] {
  const seen = new Set<number>();
  const pois: NearbyPOI[] = [];
  const centerLat = (south + north) / 2;
  const centerLng = (west + east) / 2;
  for (const el of elements) {
    if (seen.has(el.id)) continue;
    seen.add(el.id);
    const dLat = ((el.lat - centerLat) * Math.PI) / 180;
    const dLng = ((el.lon - centerLng) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos((centerLat * Math.PI) / 180) *
        Math.cos((el.lat * Math.PI) / 180) *
        Math.sin(dLng / 2) ** 2;
    const distance = 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    pois.push({
      id: String(el.id),
      category: categorize(el.tags),
      name: el.tags?.name ?? null,
      lat: el.lat,
      lng: el.lon,
      distance: Math.round(distance),
    });
  }
  return pois;
}

export const GET = sessionRoute({}, async ({ userId, query }) => {
  const south = parseFloat(query.get("south") ?? "");
  const west = parseFloat(query.get("west") ?? "");
  const north = parseFloat(query.get("north") ?? "");
  const east = parseFloat(query.get("east") ?? "");

  if ([south, west, north, east].some(isNaN)) {
    return refuse(400, "south, west, north, east query parameters are required");
  }

  if (north - south > 0.2 || east - west > 0.2) {
    return refuse(400, "Bounding box too large (max ~20km)");
  }

  const cacheKey = `${south.toFixed(3)},${west.toFixed(3)},${north.toFixed(3)},${east.toFixed(3)}`;
  const cached = cache.get(cacheKey);
  if (cached && cached.expires > Date.now()) {
    return { pois: cached.pois };
  }

  const refused = await lookupRefusal(userId);
  if (refused) return refused;

  try {
    const query = buildBBoxQuery(south, west, north, east);
    // Nodes only (the query asks for nodes), so every element has its point.
    const elements = (await queryOverpass(query, { userAgent: "Rooftap/1.0 (apartment search tool)" })) as OverpassElement[];
    const pois = parseElements(elements, south, west, north, east);

    cache.set(cacheKey, { pois, expires: Date.now() + CACHE_TTL_MS });
    return { pois };
  } catch (err) {
    reportError("Overpass proxy error:", err);
    return refuse(502, "Failed to fetch POI data");
  }
});
