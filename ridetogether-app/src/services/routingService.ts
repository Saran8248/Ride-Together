import { Linking, Platform } from "react-native";
import { envState } from "@/lib/env";
import {
  parseOpenRouteServiceResponse,
  parseOsrmResponse,
} from "@/utils/routingParsers";
import type { Coordinates, PlaceSelection, RouteCalculationResult } from "@/types";

export { parseOpenRouteServiceResponse, parseOsrmResponse };

export interface PhotonFeature {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    name?: string;
    city?: string;
    state?: string;
    country?: string;
    street?: string;
  };
}

export function isRoutingConfigured(): boolean {
  return envState.routingConfigured;
}

/**
 * Calculates a road route using the configured routing provider.
 * Throws cleanly if unconfigured, offline, or no route exists — never invents data.
 */
export async function calculateRoadRoute(
  start: Coordinates,
  destination: Coordinates
): Promise<RouteCalculationResult> {
  const { routingProvider, routingBaseUrl, routingApiKey, routingAttribution } = envState.config;

  if (!envState.routingConfigured) {
    throw new Error(
      "No routing provider configured. Set EXPO_PUBLIC_ROUTING_PROVIDER and EXPO_PUBLIC_ROUTING_BASE_URL in .env."
    );
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);

  try {
    if (routingProvider === "osrm") {
      const url = `${routingBaseUrl}/route/v1/driving/${start.longitude},${start.latitude};${destination.longitude},${destination.latitude}?overview=full&geometries=geojson`;
      const res = await fetch(url, {
        signal: controller.signal,
        headers: { "User-Agent": "RideTogetherApp/1.0" },
      });
      if (!res.ok) {
        throw new Error(`Routing service returned HTTP ${res.status}.`);
      }
      const json: unknown = await res.json();
      return parseOsrmResponse(json, routingAttribution);
    }

    if (routingProvider === "openrouteservice") {
      const url = `${routingBaseUrl}/v2/directions/driving-car/geojson`;
      const res = await fetch(url, {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          Authorization: routingApiKey,
        },
        body: JSON.stringify({
          coordinates: [
            [start.longitude, start.latitude],
            [destination.longitude, destination.latitude],
          ],
        }),
      });
      if (!res.ok) {
        throw new Error(`OpenRouteService returned HTTP ${res.status}.`);
      }
      const json: unknown = await res.json();
      return parseOpenRouteServiceResponse(json, routingAttribution);
    }

    throw new Error("Routing provider is disabled.");
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new Error("Routing request timed out. Check your network connection.");
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Search places via configurable Photon-compatible geocoding endpoint.
 */
export async function searchPlaces(query: string): Promise<PlaceSelection[]> {
  const trimmed = query.trim();
  if (trimmed.length < 3) return [];

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8_000);

  try {
    const url = `${envState.config.geocodeUrl}?q=${encodeURIComponent(trimmed)}&limit=5`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": "RideTogetherApp/1.0" },
    });
    if (!res.ok) {
      throw new Error(`Place search failed (HTTP ${res.status}).`);
    }
    const data = (await res.json()) as { features?: PhotonFeature[] };
    const results: PlaceSelection[] = [];

    for (const f of data.features ?? []) {
      const coords = f.geometry?.coordinates;
      if (!coords || coords.length < 2) continue;
      const [lng, lat] = coords;
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      const p = f.properties ?? {};
      const parts = [p.name, p.street, p.city, p.state, p.country].filter(
        (v): v is string => typeof v === "string" && v.trim().length > 0
      );
      const uniqueParts = Array.from(new Set(parts));
      const label = uniqueParts.slice(0, 3).join(", ") || `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
      results.push({ label, latitude: lat, longitude: lng });
    }
    return results;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Hands off turn-by-turn navigation to an installed maps app (Blueprint Section 6.4).
 */
export async function openExternalNavigation(destination: Coordinates, label?: string | null): Promise<void> {
  const latLng = `${destination.latitude.toFixed(6)},${destination.longitude.toFixed(6)}`;
  const encodedLabel = encodeURIComponent(label?.trim() || "Trip Destination");

  const primaryUrl =
    Platform.OS === "android"
      ? `geo:${latLng}?q=${latLng}(${encodedLabel})`
      : `http://maps.apple.com/?daddr=${latLng}&dirflg=d`;

  const fallbackUrl = `https://www.google.com/maps/dir/?api=1&destination=${latLng}&travelmode=driving`;

  const canOpenPrimary = await Linking.canOpenURL(primaryUrl).catch(() => false);
  if (canOpenPrimary) {
    await Linking.openURL(primaryUrl);
    return;
  }
  await Linking.openURL(fallbackUrl);
}
