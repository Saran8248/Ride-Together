import type { Coordinates } from "@/types";

const EARTH_RADIUS_METERS = 6371000;

const toRad = (deg: number): number => (deg * Math.PI) / 180;

/**
 * Haversine straight-line surface distance between two WGS84 coordinates (metres).
 * Always label this in the UI as "direct distance" or "as the crow flies" —
 * it is NOT road distance or time-to-reach.
 */
export function haversineMeters(a: Coordinates, b: Coordinates): number {
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLon = Math.sin(dLon / 2);
  const h = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLon * sinDLon;
  const clamped = Math.min(1, Math.max(0, h));
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.sqrt(clamped));
}

export function formatDirectDistance(meters: number | null | undefined): string {
  if (meters === null || meters === undefined || !Number.isFinite(meters) || meters < 0) {
    return "Distance unavailable";
  }
  if (meters < 1000) {
    return `${Math.round(meters)} m direct`;
  }
  if (meters < 10_000) {
    return `${(meters / 1000).toFixed(2)} km direct`;
  }
  return `${(meters / 1000).toFixed(1)} km direct`;
}

export function formatRoadDistance(meters: number | null | undefined): string {
  if (meters === null || meters === undefined || !Number.isFinite(meters) || meters < 0) {
    return "—";
  }
  if (meters < 1000) {
    return `${Math.round(meters)} m`;
  }
  return `${(meters / 1000).toFixed(1)} km`;
}

export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) {
    return "—";
  }
  const totalMinutes = Math.max(1, Math.round(seconds / 60));
  if (totalMinutes < 60) {
    return `${totalMinutes} min`;
  }
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return mins === 0 ? `${hours} hr` : `${hours} hr ${mins} min`;
}

/**
 * Returns [ne, sw] bounding coordinates compatible with MapLibre Camera.fitBounds.
 * Format: ne = [maxLng, maxLat], sw = [minLng, minLat].
 */
export function computeBounds(
  points: Coordinates[]
): { ne: [number, number]; sw: [number, number] } | null {
  if (points.length === 0) return null;
  let minLat = 90;
  let maxLat = -90;
  let minLng = 180;
  let maxLng = -180;

  for (const pt of points) {
    if (pt.latitude < minLat) minLat = pt.latitude;
    if (pt.latitude > maxLat) maxLat = pt.latitude;
    if (pt.longitude < minLng) minLng = pt.longitude;
    if (pt.longitude > maxLng) maxLng = pt.longitude;
  }

  // Ensure a small visual span when only one point exists
  const latPad = maxLat - minLat < 0.002 ? 0.002 : 0;
  const lngPad = maxLng - minLng < 0.002 ? 0.002 : 0;

  return {
    ne: [Math.min(180, maxLng + lngPad), Math.min(90, maxLat + latPad)],
    sw: [Math.max(-180, minLng - lngPad), Math.max(-90, minLat - latPad)],
  };
}
