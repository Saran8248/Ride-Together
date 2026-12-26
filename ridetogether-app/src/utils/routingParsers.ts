import type { RouteCalculationResult } from "@/types";

/**
 * Pure parser for OSRM JSON response into a typed RouteCalculationResult.
 * Never invents fake ETA or route geometry.
 */
export function parseOsrmResponse(
  json: unknown,
  attribution: string
): RouteCalculationResult {
  const data = json as {
    code?: string;
    routes?: Array<{
      distance?: number;
      duration?: number;
      geometry?: { type?: string; coordinates?: Array<[number, number]> };
    }>;
  };

  if (data?.code !== "Ok" || !data.routes || data.routes.length === 0) {
    throw new Error("No drivable route was found between the selected points.");
  }

  const route = data.routes[0];
  if (
    !route?.geometry ||
    route.geometry.type !== "LineString" ||
    !Array.isArray(route.geometry.coordinates) ||
    route.geometry.coordinates.length < 2
  ) {
    throw new Error("Routing provider returned invalid route geometry.");
  }

  return {
    provider: "osrm",
    geometry: {
      type: "LineString",
      coordinates: route.geometry.coordinates,
    },
    distanceMeters: Math.max(0, Number(route.distance ?? 0)),
    durationSeconds: Math.max(0, Number(route.duration ?? 0)),
    attribution,
  };
}

/**
 * Pure parser for OpenRouteService GeoJSON response.
 */
export function parseOpenRouteServiceResponse(
  json: unknown,
  attribution: string
): RouteCalculationResult {
  const data = json as {
    features?: Array<{
      geometry?: { type?: string; coordinates?: Array<[number, number]> };
      properties?: { summary?: { distance?: number; duration?: number } };
    }>;
  };

  const feature = data?.features?.[0];
  if (
    !feature?.geometry ||
    feature.geometry.type !== "LineString" ||
    !Array.isArray(feature.geometry.coordinates) ||
    feature.geometry.coordinates.length < 2
  ) {
    throw new Error("No route found from OpenRouteService.");
  }

  return {
    provider: "openrouteservice",
    geometry: {
      type: "LineString",
      coordinates: feature.geometry.coordinates,
    },
    distanceMeters: Math.max(0, Number(feature.properties?.summary?.distance ?? 0)),
    durationSeconds: Math.max(0, Number(feature.properties?.summary?.duration ?? 0)),
    attribution,
  };
}
