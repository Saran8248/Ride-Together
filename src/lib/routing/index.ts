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

/**
 * Search places like Google Maps autocomplete:
 * 1. Uses Google Places Autocomplete when Google Maps JS API + Places library are loaded.
 * 2. Otherwise uses Komoot Photon (fast, fuzzy, typo-tolerant, no API key required).
 * 3. Falls back cleanly to OpenStreetMap Nominatim if Photon is unreachable.
 */
export async function searchPlaces(query: string): Promise<PlaceSuggestion[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  // 1. Try Google Places Autocomplete if loaded with a valid key
  if (typeof window !== "undefined" && window.google?.maps?.places) {
    try {
      const googleResults = await searchPlacesGoogle(trimmed);
      if (googleResults.length > 0) return googleResults;
    } catch {
      // fall through to Photon
    }
  }

  // 2. Komoot Photon (fast fuzzy geocoder, handles Indian & global addresses well)
  try {
    const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(trimmed)}&limit=6&lang=en`;
    const res = await fetch(url, { headers: { Accept: "application/json" } });
    if (res.ok) {
      const data = (await res.json()) as {
        features?: Array<{
          geometry?: { coordinates?: [number, number] };
          properties?: {
            osm_id?: number;
            name?: string;
            city?: string;
            state?: string;
            country?: string;
            street?: string;
            district?: string;
          };
        }>;
      };
      const results: PlaceSuggestion[] = [];
      for (const f of data.features || []) {
        const coords = f.geometry?.coordinates;
        if (!coords || coords.length < 2) continue;
        const [lng, lat] = coords;
        const p = f.properties || {};
        const primary = p.name || p.street || p.district || p.city || "";
        if (!primary || !Number.isFinite(lat) || !Number.isFinite(lng)) continue;
        const details = [p.district, p.city, p.state, p.country]
          .filter((v): v is string => Boolean(v && v !== primary))
          .filter((v, idx, arr) => arr.indexOf(v) === idx)
          .join(", ");
        results.push({
          id: `photon-${p.osm_id || results.length}-${lat.toFixed(4)}`,
          name: primary,
          displayName: details ? `${primary}, ${details}` : primary,
          latitude: lat,
          longitude: lng,
        });
      }
      if (results.length > 0) return results;
    }
  } catch {
    // fall through to Nominatim
  }

  // 3. Fallback: OpenStreetMap Nominatim
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&addressdetails=1&q=${encodeURIComponent(
      trimmed
    )}`;
    const res = await fetch(url, { headers: { Accept: "application/json" } });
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
        id: `nom-${item.place_id}`,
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

async function searchPlacesGoogle(query: string): Promise<PlaceSuggestion[]> {
  const service = new google.maps.places.AutocompleteService();
  const predictions = await new Promise<google.maps.places.AutocompletePrediction[]>(
    (resolve, reject) => {
      service.getPlacePredictions({ input: query }, (results, status) => {
        if (status === google.maps.places.PlacesServiceStatus.OK && results) {
          resolve(results.slice(0, 5));
        } else {
          reject(new Error(status));
        }
      });
    }
  );

  const geocoder = new google.maps.Geocoder();
  const out: PlaceSuggestion[] = [];
  for (const pred of predictions) {
    try {
      const geo = await geocoder.geocode({ placeId: pred.place_id });
      const loc = geo.results?.[0]?.geometry?.location;
      if (!loc) continue;
      out.push({
        id: pred.place_id,
        name: pred.structured_formatting?.main_text || pred.description.split(",")[0],
        displayName: pred.description,
        latitude: loc.lat(),
        longitude: loc.lng(),
      });
    } catch {
      // skip individual prediction error
    }
  }
  return out;
}

/** Reverse geocode coordinates to a readable place name via Photon with Nominatim fallback. */
export async function reverseGeocode(lat: number, lng: number): Promise<string> {
  try {
    const url = `https://photon.komoot.io/reverse?lat=${lat}&lon=${lng}&lang=en`;
    const res = await fetch(url, { headers: { Accept: "application/json" } });
    if (res.ok) {
      const data = (await res.json()) as {
        features?: Array<{
          properties?: { name?: string; street?: string; city?: string; district?: string };
        }>;
      };
      const p = data.features?.[0]?.properties;
      const label = [p?.name || p?.street || p?.district, p?.city]
        .filter((v): v is string => Boolean(v))
        .filter((v, i, arr) => arr.indexOf(v) === i)
        .join(", ");
      if (label) return label;
    }
  } catch {
    // fallback below
  }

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
    durationSeconds: Math.round(fallbackDist / 13.9),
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

export function formatElapsedTimer(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return [hrs, mins, secs].map((v) => String(v).padStart(2, "0")).join(":");
}

export function formatRouteDistance(meters: number | null | undefined): string {
  if (meters === null || meters === undefined || !Number.isFinite(meters) || meters < 0) {
    return "—";
  }
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(meters >= 100_000 ? 1 : 2)} km`;
}

export function formatDuration(seconds: number | null | undefined): string {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return "—";
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
}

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
