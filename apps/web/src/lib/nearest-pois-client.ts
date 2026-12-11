import { api } from "@/lib/api-client";
import { haversineMeters, type NearbyPOI } from '@homeup/core';


export async function fetchNearestPoiDistancesClient(
  lat: number,
  lng: number,
  radius = 1000
): Promise<{ nearest_supermarket_m: number | null; nearest_transport_m: number | null }> {
  const pad = radius / 111000;
  const params = new URLSearchParams({
    south: (lat - pad).toFixed(5),
    west: (lng - pad).toFixed(5),
    north: (lat + pad).toFixed(5),
    east: (lng + pad).toFixed(5),
  });

  try {
    const res = await api.fetch(`/api/nearby-pois?${params}`);
    if (!res.ok) return { nearest_supermarket_m: null, nearest_transport_m: null };

    const json = await res.json();
    const pois: NearbyPOI[] = json.pois ?? [];

    let nearestSuper = Infinity;
    let nearestTransport = Infinity;

    for (const poi of pois) {
      const dist = haversineMeters(lat, lng, poi.lat, poi.lng);
      if (poi.category === "supermarket") {
        nearestSuper = Math.min(nearestSuper, dist);
      } else {
        nearestTransport = Math.min(nearestTransport, dist);
      }
    }

    return {
      nearest_supermarket_m: nearestSuper === Infinity ? null : Math.round(nearestSuper),
      nearest_transport_m: nearestTransport === Infinity ? null : Math.round(nearestTransport),
    };
  } catch {
    return { nearest_supermarket_m: null, nearest_transport_m: null };
  }
}
