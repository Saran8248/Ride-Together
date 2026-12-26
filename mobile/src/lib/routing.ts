import { Linking, Platform } from "react-native";
import type { RoutePoint, TripRoute } from "@/types";
import type { LatLng } from "./distance";

const GEOCODE_URL = (process.env.EXPO_PUBLIC_GEOCODE_URL || "https://photon.komoot.io/api").replace(/\/+$/, "");
const ROUTING_URL = (process.env.EXPO_PUBLIC_ROUTING_BASE_URL || "https://router.project-osrm.org").replace(/\/+$/, "");

function downsample(coords: Array<[number, number]>, maxPoints = 90): Array<[number, number]> {
  if (coords.length <= maxPoints) return coords;
  const step = (coords.length - 1) / (maxPoints - 1);
  const out: Array<[number, number]> = [];
  for (let i = 0; i < maxPoints; i++) {
    const pt = coords[Math.round(i * step)];
    if (pt) out.push(pt);
  }
  return out;
}

export async function searchPlaces(query: string): Promise<RoutePoint[]> {
  const q = query.trim();
  if (q.length < 3) return [];

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`${GEOCODE_URL}?q=${encodeURIComponent(q)}&limit=5`, {
      signal: controller.signal,
      headers: { "User-Agent": "RideTogetherMobile/1.0" },
    });
    if (!res.ok) throw new Error(`Place search failed (HTTP ${res.status})`);
    const data = (await res.json()) as {
      features?: Array<{
        geometry?: { coordinates?: [number, number] };
        properties?: { name?: string; city?: string; state?: string; country?: string };
      }>;
    };
    const results: RoutePoint[] = [];
    for (const f of data.features ?? []) {
      const c = f.geometry?.coordinates;
      if (!c || c.length < 2) continue;
      const [lng, lat] = c;
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      const p = f.properties ?? {};
      const parts = Array.from(
        new Set([p.name, p.city, p.state].filter((x): x is string => Boolean(x?.trim())))
      );
      results.push({
        name: (parts.slice(0, 2).join(", ") || `${lat.toFixed(4)}, ${lng.toFixed(4)}`).slice(0, 80),
        latitude: lat,
        longitude: lng,
      });
    }
    return results;
  } finally {
    clearTimeout(timeout);
  }
}

export async function buildRoadRoute(start: RoutePoint, end: RoutePoint): Promise<TripRoute> {
  const fallback: TripRoute = {
    start,
    end,
    distanceMeters: null,
    durationSeconds: null,
    polyline: [
      [start.latitude, start.longitude],
      [end.latitude, end.longitude],
    ],
  };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const url = `${ROUTING_URL}/route/v1/driving/${start.longitude},${start.latitude};${end.longitude},${end.latitude}?overview=full&geometries=geojson`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return fallback;
    const data = (await res.json()) as {
      code?: string;
      routes?: Array<{
        distance?: number;
        duration?: number;
        geometry?: { coordinates?: Array<[number, number]> };
      }>;
    };
    const first = data.routes?.[0];
    if (data.code !== "Ok" || !first?.geometry?.coordinates?.length) return fallback;

    const latLngPairs: Array<[number, number]> = first.geometry.coordinates.map(([lng, lat]) => [
      Number(lat.toFixed(5)),
      Number(lng.toFixed(5)),
    ]);

    return {
      start,
      end,
      distanceMeters: typeof first.distance === "number" ? Math.round(first.distance) : null,
      durationSeconds: typeof first.duration === "number" ? Math.round(first.duration) : null,
      polyline: downsample(latLngPairs, 90),
    };
  } catch {
    return fallback;
  } finally {
    clearTimeout(timeout);
  }
}

export async function openExternalNavigation(dest: LatLng, label?: string | null): Promise<void> {
  const latLng = `${dest.latitude.toFixed(6)},${dest.longitude.toFixed(6)}`;
  const encLabel = encodeURIComponent(label || "Destination");
  const primary =
    Platform.OS === "android"
      ? `geo:${latLng}?q=${latLng}(${encLabel})`
      : `http://maps.apple.com/?daddr=${latLng}&dirflg=d`;
  const fallback = `https://www.google.com/maps/dir/?api=1&destination=${latLng}&travelmode=driving`;

  const ok = await Linking.canOpenURL(primary).catch(() => false);
  await Linking.openURL(ok ? primary : fallback);
}
