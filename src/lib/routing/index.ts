import { RoutePoint, TripRoute } from "@/lib/types";
import { distanceMeters } from "@/lib/validation";

export interface PlaceSuggestion {
  id: string;
  name: string;
  displayName: string;
  latitude: number;
  longitude: number;
  distanceMeters?: number | null;
}

export interface GeolocationFix {
  latitude: number;
  longitude: number;
  accuracyMeters: number;
  quality: "high" | "medium" | "approximate";
}

export interface ReverseGeocodeResult {
  shortName: string;
  fullAddress: string;
}

export function classifyAccuracy(accuracyMeters: number): GeolocationFix["quality"] {
  if (accuracyMeters <= 35) return "high";
  if (accuracyMeters <= 120) return "medium";
  return "approximate";
}

/**
 * Multi-fix GPS refinement (similar to how Google Maps locks your exact blue dot).
 * Never trusts a single rough/stale cached IP fix: watches fresh positions (`maximumAge: 0`)
 * for up to `maxWaitMs`, always keeping the lowest-accuracyMeters reading, and exits early
 * once accuracy <= `targetAccuracyMeters`.
 */
export function acquireBestPosition(options?: {
  maxWaitMs?: number;
  targetAccuracyMeters?: number;
  onProgress?: (best: GeolocationFix) => void;
}): Promise<GeolocationFix> {
  const maxWaitMs = options?.maxWaitMs ?? 6000;
  const targetAccuracyMeters = options?.targetAccuracyMeters ?? 25;

  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      reject({ code: 0, message: "Geolocation is not supported in this browser." });
      return;
    }

    let best: GeolocationFix | null = null;
    let settled = false;
    let watchId: number | null = null;

    const cleanup = () => {
      if (watchId !== null) {
        navigator.geolocation.clearWatch(watchId);
        watchId = null;
      }
      clearTimeout(timer);
    };

    const finish = (fix: GeolocationFix) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(fix);
    };

    const timer = setTimeout(() => {
      if (best) {
        finish(best);
      } else if (!settled) {
        settled = true;
        cleanup();
        reject({ code: 3, message: "Timed out waiting for a GPS fix." });
      }
    }, maxWaitMs);

    watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const accuracy = Number.isFinite(pos.coords.accuracy)
          ? Math.max(1, Math.round(pos.coords.accuracy))
          : 500;
        const fix: GeolocationFix = {
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracyMeters: accuracy,
          quality: classifyAccuracy(accuracy),
        };

        if (!best || fix.accuracyMeters < best.accuracyMeters) {
          best = fix;
          options?.onProgress?.(fix);
        }

        if (fix.accuracyMeters <= targetAccuracyMeters) {
          finish(fix);
        }
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          if (!settled) {
            settled = true;
            cleanup();
            reject(err);
          }
          return;
        }
        // Keep waiting until timeout if transient unavailable/timeout
        if (best && err.code === err.TIMEOUT) {
          finish(best);
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 0, // NEVER accept stale cached positions
        timeout: maxWaitMs,
      }
    );
  });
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
 * Search places like Google Maps autocomplete with proximity bias around `biasCoords`.
 * 1. Google Places Autocomplete (when Google Maps API key is configured).
 * 2. Komoot Photon biased by user's current location/start pin (fast, fuzzy, free).
 * 3. OpenStreetMap Nominatim fallback.
 */
export async function searchPlaces(
  query: string,
  biasCoords?: { latitude: number; longitude: number } | null
): Promise<PlaceSuggestion[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  // 1. Google Places Autocomplete when available
  if (typeof window !== "undefined" && window.google?.maps?.places) {
    try {
      const googleResults = await searchPlacesGoogle(trimmed, biasCoords);
      if (googleResults.length > 0) return googleResults;
    } catch {
      // fall through to Photon
    }
  }

  // 2. Komoot Photon with location proximity bias
  try {
    const biasParams = biasCoords
      ? `&lat=${biasCoords.latitude.toFixed(5)}&lon=${biasCoords.longitude.toFixed(5)}&location_bias_scale=0.6`
      : "";
    const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(trimmed)}&limit=7&lang=en${biasParams}`;
    const res = await fetch(url, { headers: { Accept: "application/json" } });
    if (res.ok) {
      const data = (await res.json()) as {
        features?: Array<{
          geometry?: { coordinates?: [number, number] };
          properties?: {
            osm_id?: number;
            name?: string;
            street?: string;
            district?: string;
            locality?: string;
            city?: string;
            county?: string;
            state?: string;
            country?: string;
          };
        }>;
      };
      const results: PlaceSuggestion[] = [];
      for (const f of data.features || []) {
        const coords = f.geometry?.coordinates;
        if (!coords || coords.length < 2) continue;
        const [lng, lat] = coords;
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
        const p = f.properties || {};
        const primary = p.name || p.street || p.locality || p.district || p.city || "";
        if (!primary) continue;
        const areaParts = [p.locality, p.district, p.city, p.county, p.state, p.country]
          .filter((v): v is string => Boolean(v && v !== primary))
          .filter((v, idx, arr) => arr.indexOf(v) === idx);
        const dist = biasCoords
          ? distanceMeters(biasCoords.latitude, biasCoords.longitude, lat, lng)
          : null;

        results.push({
          id: `photon-${p.osm_id || results.length}-${lat.toFixed(4)}`,
          name: areaParts[0] && primary.length < 24 && isGenericStreet(primary)
            ? `${primary}, ${areaParts[0]}`
            : primary,
          displayName: areaParts.length > 0 ? `${primary}, ${areaParts.join(", ")}` : primary,
          latitude: lat,
          longitude: lng,
          distanceMeters: dist,
        });
      }

      if (results.length > 0) {
        if (biasCoords) {
          results.sort((a, b) => (a.distanceMeters ?? Infinity) - (b.distanceMeters ?? Infinity));
        }
        return results.slice(0, 6);
      }
    }
  } catch {
    // fall through to Nominatim
  }

  // 3. Fallback: OpenStreetMap Nominatim (bounded preference near biasCoords)
  try {
    const viewboxParam = biasCoords
      ? `&viewbox=${(biasCoords.longitude - 1.5).toFixed(3)},${(biasCoords.latitude + 1.5).toFixed(3)},${(biasCoords.longitude + 1.5).toFixed(3)},${(biasCoords.latitude - 1.5).toFixed(3)}`
      : "";
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&addressdetails=1&q=${encodeURIComponent(
      trimmed
    )}${viewboxParam}`;
    const res = await fetch(url, { headers: { Accept: "application/json" } });
    if (!res.ok) return [];
    const data = (await res.json()) as Array<{
      place_id: number;
      name?: string;
      display_name: string;
      lat: string;
      lon: string;
    }>;
    const mapped = data
      .map((item) => {
        const lat = Number(item.lat);
        const lng = Number(item.lon);
        return {
          id: `nom-${item.place_id}`,
          name: item.name?.trim() || item.display_name.split(",")[0].trim(),
          displayName: item.display_name,
          latitude: lat,
          longitude: lng,
          distanceMeters: biasCoords
            ? distanceMeters(biasCoords.latitude, biasCoords.longitude, lat, lng)
            : null,
        };
      })
      .filter((p) => Number.isFinite(p.latitude) && Number.isFinite(p.longitude));

    if (biasCoords) {
      mapped.sort((a, b) => (a.distanceMeters ?? Infinity) - (b.distanceMeters ?? Infinity));
    }
    return mapped;
  } catch {
    return [];
  }
}

function isGenericStreet(name: string): boolean {
  return /\b(cross|main|road|street|lane|avenue|block|stage|sector|phase)\b/i.test(name);
}

async function searchPlacesGoogle(
  query: string,
  biasCoords?: { latitude: number; longitude: number } | null
): Promise<PlaceSuggestion[]> {
  const service = new google.maps.places.AutocompleteService();
  const req: google.maps.places.AutocompletionRequest = { input: query };
  if (biasCoords) {
    req.locationBias = {
      center: { lat: biasCoords.latitude, lng: biasCoords.longitude },
      radius: 50_000,
    };
  }
  const predictions = await new Promise<google.maps.places.AutocompletePrediction[]>(
    (resolve, reject) => {
      service.getPlacePredictions(req, (results, status) => {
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
        distanceMeters: biasCoords
          ? distanceMeters(biasCoords.latitude, biasCoords.longitude, loc.lat(), loc.lng())
          : null,
      });
    } catch {
      // skip
    }
  }
  return out;
}

/**
 * Reverse geocode coordinates to a clear Google Maps–style label:
 * e.g. shortName = "1st B Cross Road, Koramangala, Bengaluru"
 *      fullAddress = "1st B Cross Road, Koramangala, Bengaluru, Karnataka, India"
 */
export async function reverseGeocodeDetailed(
  lat: number,
  lng: number
): Promise<ReverseGeocodeResult> {
  const fallback = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;

  // 1. Google Geocoder when available
  if (typeof window !== "undefined" && window.google?.maps) {
    try {
      const geocoder = new google.maps.Geocoder();
      const geo = await geocoder.geocode({ location: { lat, lng } });
      const first = geo.results?.[0];
      if (first?.formatted_address) {
        const parts = first.formatted_address.split(",").map((s) => s.trim());
        return {
          shortName: parts.slice(0, 3).join(", "),
          fullAddress: first.formatted_address,
        };
      }
    } catch {
      // fall through
    }
  }

  // 2. Nominatim gives richer Indian suburb/neighborhood/pincode detail for reverse lookup
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`;
    const res = await fetch(url, { headers: { Accept: "application/json" } });
    if (res.ok) {
      const data = (await res.json()) as {
        display_name?: string;
        address?: {
          road?: string;
          neighbourhood?: string;
          suburb?: string;
          city_district?: string;
          city?: string;
          town?: string;
          village?: string;
          state?: string;
          postcode?: string;
        };
      };
      const a = data.address;
      if (a) {
        const shortParts = [
          a.road || a.neighbourhood,
          a.suburb || a.neighbourhood || a.city_district,
          a.city || a.town || a.village,
        ]
          .filter((v): v is string => Boolean(v))
          .filter((v, i, arr) => arr.indexOf(v) === i);
        if (shortParts.length > 0) {
          return {
            shortName: shortParts.slice(0, 3).join(", "),
            fullAddress: data.display_name || shortParts.join(", "),
          };
        }
      }
      if (data.display_name) {
        const parts = data.display_name.split(",").map((s) => s.trim());
        return {
          shortName: parts.slice(0, 3).join(", "),
          fullAddress: data.display_name,
        };
      }
    }
  } catch {
    // fallback to Photon
  }

  // 3. Photon reverse fallback
  try {
    const url = `https://photon.komoot.io/reverse?lat=${lat}&lon=${lng}&lang=en`;
    const res = await fetch(url, { headers: { Accept: "application/json" } });
    if (res.ok) {
      const data = (await res.json()) as {
        features?: Array<{
          properties?: {
            name?: string;
            street?: string;
            locality?: string;
            district?: string;
            city?: string;
            state?: string;
          };
        }>;
      };
      const p = data.features?.[0]?.properties;
      const parts = [p?.name || p?.street, p?.locality || p?.district, p?.city, p?.state]
        .filter((v): v is string => Boolean(v))
        .filter((v, i, arr) => arr.indexOf(v) === i);
      if (parts.length > 0) {
        return {
          shortName: parts.slice(0, 3).join(", "),
          fullAddress: parts.join(", "),
        };
      }
    }
  } catch {
    // fall through
  }

  return { shortName: fallback, fullAddress: fallback };
}

export async function reverseGeocode(lat: number, lng: number): Promise<string> {
  const res = await reverseGeocodeDetailed(lat, lng);
  return res.shortName;
}

/**
 * Fetch road-following driving route between start & end via OSRM public server.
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
