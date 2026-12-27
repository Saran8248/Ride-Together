import { Linking, Platform } from "react-native";
import { decodeGooglePolyline, simplifyRoadPolyline } from "./polyline";
import type { RoutePoint, TripRoute } from "@/types";
import type { LatLng } from "./distance";

export { decodeGooglePolyline, simplifyRoadPolyline };

const GEOCODE_URL = (process.env.EXPO_PUBLIC_GEOCODE_URL || "https://photon.komoot.io/api").replace(
  /\/+$/,
  ""
);
const ROUTING_URL = (
  process.env.EXPO_PUBLIC_ROUTING_BASE_URL || "https://router.project-osrm.org"
).replace(/\/+$/, "");

export async function searchPlaces(query: string, near?: LatLng | null): Promise<RoutePoint[]> {
  const q = query.trim();
  if (q.length < 3) return [];

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const biasParams = near
      ? `&lat=${encodeURIComponent(near.latitude.toFixed(4))}&lon=${encodeURIComponent(near.longitude.toFixed(4))}`
      : "";
    const res = await fetch(`${GEOCODE_URL}?q=${encodeURIComponent(q)}&limit=5${biasParams}`, {
      signal: controller.signal,
      headers: { "User-Agent": "RideTogetherMobile/1.0" },
    });
    if (!res.ok) throw new Error(`Place search failed (HTTP ${res.status})`);
    const data = (await res.json()) as {
      features?: Array<{
        geometry?: { coordinates?: [number, number] };
        properties?: { name?: string; street?: string; city?: string; state?: string };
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
        new Set(
          [p.name, p.street, p.city, p.state].filter((x): x is string => Boolean(x?.trim()))
        )
      );
      results.push({
        name: (parts.slice(0, 3).join(", ") || `${lat.toFixed(4)}, ${lng.toFixed(4)}`).slice(0, 80),
        latitude: lat,
        longitude: lng,
      });
    }
    return results;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Fetches full road-following geometry from OSRM (`overview=full`), preserving real turns,
 * corners, junctions, and left/right curves via Ramer–Douglas–Peucker simplification.
 * Optionally uses Google Directions API if `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY` is provided.
 */
export async function buildRoadRoute(start: RoutePoint, end: RoutePoint): Promise<TripRoute> {
  const googleKey = (process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY || "").trim();

  // 1. Optional Google Directions API (exact Google Maps road snapping when key is configured)
  if (googleKey) {
    try {
      const gUrl =
        `https://maps.googleapis.com/maps/api/directions/json?origin=${start.latitude},${start.longitude}` +
        `&destination=${end.latitude},${end.longitude}&mode=driving&key=${encodeURIComponent(googleKey)}`;
      const res = await fetch(gUrl);
      if (res.ok) {
        const gData = (await res.json()) as {
          status?: string;
          routes?: Array<{
            overview_polyline?: { points?: string };
            legs?: Array<{
              distance?: { value?: number };
              duration?: { value?: number };
            }>;
          }>;
        };
        const r = gData.routes?.[0];
        if (gData.status === "OK" && r?.overview_polyline?.points) {
          const decoded = decodeGooglePolyline(r.overview_polyline.points);
          if (decoded.length >= 2) {
            return {
              start,
              end,
              distanceMeters: r.legs?.[0]?.distance?.value ?? null,
              durationSeconds: r.legs?.[0]?.duration?.value ?? null,
              polyline: simplifyRoadPolyline(decoded, 4, 1500),
            };
          }
        }
      }
    } catch {
      // Fall through to OSRM road routing
    }
  }

  // 2. Full-resolution OSRM road-following geometry
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const url =
      `${ROUTING_URL}/route/v1/driving/` +
      `${start.longitude},${start.latitude};${end.longitude},${end.latitude}` +
      `?overview=full&geometries=geojson`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": "RideTogetherMobile/1.0" },
    });
    if (!res.ok) throw new Error(`Routing HTTP ${res.status}`);
    const data = (await res.json()) as {
      code?: string;
      routes?: Array<{
        distance?: number;
        duration?: number;
        geometry?: { coordinates?: Array<[number, number]> };
      }>;
    };
    const first = data.routes?.[0];
    if (data.code !== "Ok" || !first?.geometry?.coordinates?.length) {
      throw new Error("No drivable road route returned");
    }

    const latLngPairs: Array<[number, number]> = first.geometry.coordinates.map(([lng, lat]) => [
      Number(lat.toFixed(6)),
      Number(lng.toFixed(6)),
    ]);

    return {
      start,
      end,
      distanceMeters: typeof first.distance === "number" ? Math.round(first.distance) : null,
      durationSeconds: typeof first.duration === "number" ? Math.round(first.duration) : null,
      polyline: simplifyRoadPolyline(latLngPairs, 6, 1500),
    };
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Opens full turn-by-turn voice navigation in Google Maps / Apple Maps.
 */
export async function openExternalNavigation(dest: LatLng, label?: string | null): Promise<void> {
  const latLng = `${dest.latitude.toFixed(6)},${dest.longitude.toFixed(6)}`;
  const googleNavAndroid = `google.navigation:q=${latLng}&mode=d`;
  const appleMaps = `http://maps.apple.com/?daddr=${latLng}&dirflg=d`;
  const webFallback = `https://www.google.com/maps/dir/?api=1&destination=${latLng}&travelmode=driving`;

  const primary = Platform.OS === "android" ? googleNavAndroid : appleMaps;
  const ok = await Linking.canOpenURL(primary).catch(() => false);
  await Linking.openURL(ok ? primary : webFallback);
}
