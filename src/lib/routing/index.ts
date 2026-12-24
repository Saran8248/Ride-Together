import { RoutePoint, TripRoute } from "@/lib/types";
import { distanceMeters } from "@/lib/validation";

export interface PlaceSuggestion {
  id: string;
  name: string;
  displayName: string;
  latitude: number;
  longitude: number;
}

/**
 * Downsample a polyline array to at most `maxPoints` while always keeping start & end.
 * Keeps Firebase Realtime Database payloads fast and compact.
 */
export function downsamplePolyline(
  points: Array<[number, number]>,
  maxPoints = 100
): Array<[number, number]> {
  if (points.length <= maxPoints) return points;
  const result: Array<[number, number]> = [points[0]];
  const step = (points.length - 1) / (maxPoints - 1);
  for (let i = 1; i < maxPoints - 1; i++) {
    result.push(points[Math.round(i * step)]);
  }
  result.push(points[points.length - 1]);
  return result;
}

/** Search places via OpenStreetMap Nominatim (no API key required). */
export async function searchPlaces(query: string): Promise<PlaceSuggestion[]> {
  const trimmed = query.trim();
  if (trimmed.length < 3) return [];

  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&addressdetails=1&q=${encodeURIComponent(
      trimmed
    )}`;
    const res = await fetch(url, {
      headers: {
        Accept: "application/json",
      },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as Array<{
      place_id: number;
      name?: string;
      display_name: string;
      lat: string;
      lon: string;
    }>;
    return data
      .map((item) => ({
        id: String(item.place_id),
        name: item.name?.trim() || item.display_name.split(",")[0].trim(),
        displayName: item.display_name,
        latitude: Number(item.lat),
        longitude: Number(item.lon),
      }))
      .filter((p) => Number.isFinite(p.latitude) && Number.isFinite(p.longitude));
  } catch {
    return [];
  }
}

/** Reverse geocode coordinates to a readable place name via Nominatim. */
export async function reverseGeocode(lat: number, lng: number): Promise<string> {
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=14`;
    const res = await fetch(url, { headers: { Accept: "application/json" } });
    if (!res.ok) return `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
    const data = (await res.json()) as { name?: string; display_name?: string };
    const first = data.name?.trim() || data.display_name?.split(",")[0]?.trim();
    return first || `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
  } catch {
    return `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
  }
}

/**
 * Fetch road-following driving route between start & end via OSRM public server.
 * Falls back cleanly to a straight-line estimate with Haversine distance if offline.
 */
export async function fetchDrivingRoute(
  start: RoutePoint,
  end: RoutePoint
): Promise<TripRoute> {
  const fallbackDist = distanceMeters(
    start.latitude,
    start.longitude,
    end.latitude,
    end.longitude
  );
  const fallback: TripRoute = {
    start,
    end,
    distanceMeters: Math.round(fallbackDist),
    durationSeconds: Math.round(fallbackDist / 13.9), // ~50 km/h rough fallback
    polyline: [
      [start.latitude, start.longitude],
      [end.latitude, end.longitude],
    ],
  };

  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${start.longitude},${start.latitude};${end.longitude},${end.latitude}?overview=simplified&geometries=geojson`;
    const res = await fetch(url, { headers: { Accept: "application/json" } });
    if (!res.ok) return fallback;
    const data = (await res.json()) as {
      code?: string;
      routes?: Array<{
        distance: number;
        duration: number;
        geometry?: { coordinates?: Array<[number, number]> };
      }>;
    };
    const route = data.routes?.[0];
    if (!route || !route.geometry?.coordinates?.length) return fallback;

    const latLngs: Array<[number, number]> = route.geometry.coordinates.map(([lng, lat]) => [
      Number(lat.toFixed(5)),
      Number(lng.toFixed(5)),
    ]);

    return {
      start,
      end,
      distanceMeters: Math.round(route.distance),
      durationSeconds: Math.round(route.duration),
      polyline: downsamplePolyline(latLngs, 100),
    };
  } catch {
    return fallback;
  }
}

/** Format HH:MM:SS elapsed timer from milliseconds. */
export function formatElapsedTimer(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return [hrs, mins, secs].map((v) => String(v).padStart(2, "0")).join(":");
}

/** Format route distance in km (e.g. "61.4 km" or "840 m"). */
export function formatRouteDistance(meters: number | null | undefined): string {
  if (meters === null || meters === undefined || !Number.isFinite(meters) || meters < 0) {
    return "—";
  }
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(meters >= 100_000 ? 1 : 2)} km`;
}

/** Format duration nicely (e.g. "1h 24m"). */
export function formatDuration(seconds: number | null | undefined): string {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return "—";
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
}

/**
 * Compute max spread distance (meters) between any two riders currently sharing a coordinate.
 * Shown in the bottom HUD card ("SPREAD") like the reference motorcycle navigation screen.
 */
export function computeGroupSpreadMeters(
  coords: Array<{ latitude: number; longitude: number }>
): number | null {
  if (coords.length < 2) return null;
  let maxDist = 0;
  for (let i = 0; i < coords.length; i++) {
    for (let j = i + 1; j < coords.length; j++) {
      const d = distanceMeters(
        coords[i].latitude,
        coords[i].longitude,
        coords[j].latitude,
        coords[j].longitude
      );
      if (d > maxDist) maxDist = d;
    }
  }
  return maxDist;
}

/** Preset route suggestions (helpful instant quick-picks without network geocoding). */
export const QUICK_ROUTE_PRESETS: Array<{ label: string; start: RoutePoint; end: RoutePoint }> = [
  {
    label: "Bengaluru → Nandi Hills",
    start: { name: "Hebbal, Bengaluru", latitude: 13.0358, longitude: 77.597 },
    end: { name: "Nandi Hills Viewpoint", latitude: 13.3702, longitude: 77.6835 },
  },
  {
    label: "Mumbai → Lonavala",
    start: { name: "Vashi, Navi Mumbai", latitude: 19.0748, longitude: 72.9978 },
    end: { name: "Lonavala, Maharashtra", latitude: 18.7557, longitude: 73.4091 },
  },
  {
    label: "Gangtok → Nathu La",
    start: { name: "Gangtok, Sikkim", latitude: 27.3389, longitude: 88.6065 },
    end: { name: "Nathu La Pass", latitude: 27.3866, longitude: 88.8309 },
  },
];
