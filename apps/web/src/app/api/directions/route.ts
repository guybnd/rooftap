import { mapToken, routeBetween } from "@/lib/gateways/maps";
import { lookupRefusal } from "@/lib/limits";
import { refuse, sessionRoute } from "@/lib/api-route";

export const GET = sessionRoute({}, async ({ userId, query }) => {
  if (!mapToken()) {
    return refuse(500, "Mapbox token not configured");
  }

  const coordinates = query.get("coordinates");
  const profile = query.get("profile") || "walking";

  if (!coordinates) {
    return refuse(400, "coordinates parameter required");
  }

  if (profile !== "walking" && profile !== "driving" && profile !== "cycling") {
    return refuse(400, "profile must be 'walking', 'driving', or 'cycling'");
  }

  const points = coordinates.split(";");
  if (points.length < 2) {
    return refuse(400, "At least 2 coordinate pairs required");
  }

  const refused = await lookupRefusal(userId);
  if (refused) return refused;

  const answer = await routeBetween(profile, coordinates, { full: true });
  if (!answer) return refuse(500, "Mapbox token not configured");
  if (!answer.ok) {
    return refuse(answer.status, `Mapbox API error: ${answer.error}`);
  }

  const data = answer.data;
  const route = data.routes?.[0];

  if (!route) {
    return refuse(404, "No route found");
  }

  const legs = route.legs.map((leg: { duration: number; distance: number; steps: { geometry: GeoJSON.LineString }[] }) => {
    const legCoords: [number, number][] = [];
    for (const step of leg.steps || []) {
      if (step.geometry?.coordinates) {
        for (const coord of step.geometry.coordinates as [number, number][]) {
          if (legCoords.length === 0 || coord[0] !== legCoords[legCoords.length - 1][0] || coord[1] !== legCoords[legCoords.length - 1][1]) {
            legCoords.push(coord);
          }
        }
      }
    }
    return {
      duration: leg.duration,
      distance: leg.distance,
      geometry: { type: "LineString" as const, coordinates: legCoords },
    };
  });

  return {
    geometry: route.geometry,
    legs,
    totalDuration: route.duration,
    totalDistance: route.distance,
  };
});
