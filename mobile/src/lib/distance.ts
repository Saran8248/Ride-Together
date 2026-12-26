import { LOCATION_THRESHOLDS, type RiderBadgeStatus, type RiderLocation } from "@/types";

export interface LatLng {
  latitude: number;
  longitude: number;
}

const EARTH_RADIUS_M = 6371000;
const toRad = (deg: number) => (deg * Math.PI) / 180;

/**
 * Haversine straight-line ("as the crow flies") distance in metres.
 * Label clearly as direct distance, never road distance.
 */
export function haversineMeters(a: LatLng, b: LatLng): number {
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(Math.min(1, Math.max(0, h))));
}

export function formatDirectDistance(meters: number | null | undefined): string {
  if (meters === null || meters === undefined || !Number.isFinite(meters) || meters < 0) {
    return "—";
  }
  if (meters < 1000) return `${Math.round(meters)} m direct`;
  if (meters < 10_000) return `${(meters / 1000).toFixed(1)} km direct`;
  return `${Math.round(meters / 1000)} km direct`;
}

export function formatRoadDistance(meters: number | null | undefined): string {
  if (meters === null || meters === undefined || !Number.isFinite(meters) || meters < 0) {
    return "";
  }
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

export function formatSpeedKmh(speedMps: number | null | undefined): string | null {
  if (speedMps === null || speedMps === undefined || !Number.isFinite(speedMps) || speedMps < 0) {
    return null;
  }
  return `${Math.round(speedMps * 3.6)} km/h`;
}

export function formatRelativeAge(timestampMs: number | null | undefined, nowMs = Date.now()): string {
  if (!timestampMs || !Number.isFinite(timestampMs)) return "No update";
  const diffSec = Math.max(0, Math.round((nowMs - timestampMs) / 1000));
  if (diffSec < 15) return "Just now";
  if (diffSec < 60) return `${diffSec} sec ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} min ago`;
  const diffHr = Math.floor(diffMin / 60);
  return `${diffHr} hr ago`;
}

export function classifyRiderBadge(
  sharingEnabled: boolean,
  location: RiderLocation | null,
  nowMs = Date.now()
): { status: RiderBadgeStatus; ageMs: number | null } {
  if (!sharingEnabled) {
    return { status: "not_sharing", ageMs: null };
  }
  if (!location) {
    return { status: "offline", ageMs: null };
  }
  const refTime = location.serverReceivedAt || location.recordedAt;
  const ageMs = Math.max(0, nowMs - refTime);

  if (ageMs >= LOCATION_THRESHOLDS.OFFLINE_AFTER_MS || location.status === "unavailable") {
    return { status: "offline", ageMs };
  }
  if (ageMs >= LOCATION_THRESHOLDS.STALE_AFTER_MS || location.status === "stale") {
    return { status: "stale", ageMs };
  }
  if (
    location.status === "stopped" ||
    (location.speedMps !== null && location.speedMps <= LOCATION_THRESHOLDS.STOPPED_SPEED_MPS)
  ) {
    return { status: "stopped", ageMs };
  }
  return { status: "riding", ageMs };
}

export function riderBadgeLabel(status: RiderBadgeStatus): string {
  switch (status) {
    case "riding":
      return "Riding";
    case "stopped":
      return "Stopped";
    case "stale":
      return "Stale";
    case "offline":
      return "Offline";
    case "not_sharing":
      return "Paused";
  }
}

export function validateGpsSample(
  sample: { latitude: number; longitude: number; accuracyMeters: number; recordedAt: number },
  previous: { latitude: number; longitude: number; recordedAt: number } | null = null,
  nowMs = Date.now()
): { valid: boolean; reason?: string } {
  if (!Number.isFinite(sample.latitude) || sample.latitude < -90 || sample.latitude > 90) {
    return { valid: false, reason: "Invalid latitude" };
  }
  if (!Number.isFinite(sample.longitude) || sample.longitude < -180 || sample.longitude > 180) {
    return { valid: false, reason: "Invalid longitude" };
  }
  if (sample.recordedAt < nowMs - LOCATION_THRESHOLDS.MAX_PAST_AGE_MS) {
    return { valid: false, reason: "GPS timestamp too old" };
  }
  if (sample.recordedAt > nowMs + LOCATION_THRESHOLDS.MAX_FUTURE_SKEW_MS) {
    return { valid: false, reason: "GPS timestamp in the future" };
  }
  if (sample.accuracyMeters > 500) {
    return { valid: false, reason: "GPS accuracy too low" };
  }
  if (previous && sample.recordedAt > previous.recordedAt) {
    const dt = (sample.recordedAt - previous.recordedAt) / 1000;
    const dist = haversineMeters(previous, sample);
    if (dt >= 0.5 && dist / dt > LOCATION_THRESHOLDS.MAX_PLAUSIBLE_SPEED_MPS && dist > 200) {
      return { valid: false, reason: "Implausible GPS jump filtered" };
    }
  }
  return { valid: true };
}

export function normalizeJoinCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function formatJoinCode(raw: string): string {
  const clean = normalizeJoinCode(raw);
  if (clean.length <= 3) return clean;
  return `${clean.slice(0, 3)}-${clean.slice(3, 6)}`;
}
