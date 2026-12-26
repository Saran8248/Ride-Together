import type { LiveLocationRow } from "@/types/database";
import type { FreshnessStatus, LocationValidationResult } from "@/types";
import { haversineMeters } from "./distance";

export const STALE_AFTER_MS = 30_000; // 30s without updates => stale
export const OFFLINE_AFTER_MS = 120_000; // 2 min without updates => offline
export const MAX_PAST_AGE_MS = 5 * 60_000; // Reject device timestamps > 5 min old
export const MAX_FUTURE_SKEW_MS = 2 * 60_000; // Reject device timestamps > 2 min in future
export const POOR_ACCURACY_M = 50;
export const UNUSABLE_ACCURACY_M = 500;
export const MAX_PLAUSIBLE_SPEED_MPS = 100; // ~360 km/h ceiling for jump detection

export interface RawLocationSample {
  latitude: number;
  longitude: number;
  accuracyM: number | null;
  speedMps: number | null;
  headingDeg: number | null;
  recordedAtMs: number;
}

export interface PreviousLocationSample {
  latitude: number;
  longitude: number;
  recordedAtMs: number;
}

/**
 * Validates coordinates, timestamp plausibility, accuracy metadata, and impossible jumps
 * per Blueprint Section 5.5.
 */
export function validateLocationSample(
  sample: RawLocationSample,
  previous: PreviousLocationSample | null = null,
  nowMs: number = Date.now()
): LocationValidationResult {
  const reasons: string[] = [];
  let valid = true;
  let isSuspect = false;
  let poorAccuracy = false;

  if (!Number.isFinite(sample.latitude) || sample.latitude < -90 || sample.latitude > 90) {
    valid = false;
    reasons.push("Latitude out of valid WGS84 range (-90 to 90).");
  }
  if (!Number.isFinite(sample.longitude) || sample.longitude < -180 || sample.longitude > 180) {
    valid = false;
    reasons.push("Longitude out of valid WGS84 range (-180 to 180).");
  }

  if (!Number.isFinite(sample.recordedAtMs) || sample.recordedAtMs <= 0) {
    valid = false;
    reasons.push("Invalid capture timestamp.");
  } else {
    if (sample.recordedAtMs < nowMs - MAX_PAST_AGE_MS) {
      valid = false;
      reasons.push("Timestamp is too old to be treated as a live update.");
    }
    if (sample.recordedAtMs > nowMs + MAX_FUTURE_SKEW_MS) {
      valid = false;
      reasons.push("Timestamp is too far in the future (check device clock).");
    }
  }

  if (sample.accuracyM !== null) {
    if (!Number.isFinite(sample.accuracyM) || sample.accuracyM < 0) {
      isSuspect = true;
      reasons.push("Invalid accuracy value.");
    } else if (sample.accuracyM > UNUSABLE_ACCURACY_M) {
      isSuspect = true;
      poorAccuracy = true;
      reasons.push(`Very poor GPS accuracy (±${Math.round(sample.accuracyM)}m).`);
    } else if (sample.accuracyM > POOR_ACCURACY_M) {
      poorAccuracy = true;
      reasons.push(`Low GPS accuracy (±${Math.round(sample.accuracyM)}m).`);
    }
  }

  if (valid && previous && sample.recordedAtMs > previous.recordedAtMs) {
    const dtSeconds = (sample.recordedAtMs - previous.recordedAtMs) / 1000;
    const distanceM = haversineMeters(previous, sample);
    if (dtSeconds >= 0.5) {
      const impliedSpeedMps = distanceM / dtSeconds;
      if (impliedSpeedMps > MAX_PLAUSIBLE_SPEED_MPS && distanceM > 200) {
        isSuspect = true;
        reasons.push(
          `Implausible jump detected (${Math.round(distanceM)}m in ${dtSeconds.toFixed(1)}s).`
        );
      }
    }
  }

  return { valid, isSuspect, reasons, poorAccuracy };
}

/**
 * Classifies rider update freshness honestly. Old data is NEVER labelled live.
 */
export function classifyFreshness(
  sharingEnabled: boolean,
  location: Pick<LiveLocationRow, "received_at" | "recorded_at" | "sharing_state"> | null,
  nowMs: number = Date.now()
): FreshnessStatus {
  if (!sharingEnabled) return "stopped";
  if (!location) return "unavailable";
  if (location.sharing_state === "stopped") return "stopped";
  if (location.sharing_state === "unavailable") return "unavailable";

  const receivedMs = Date.parse(location.received_at);
  const referenceMs = Number.isFinite(receivedMs) ? receivedMs : Date.parse(location.recorded_at);
  if (!Number.isFinite(referenceMs)) return "unavailable";

  const ageMs = Math.max(0, nowMs - referenceMs);
  if (ageMs >= OFFLINE_AFTER_MS) return "offline";
  if (ageMs >= STALE_AFTER_MS || location.sharing_state === "stale") return "stale";
  return "live";
}

export function freshnessLabel(status: FreshnessStatus): string {
  switch (status) {
    case "live":
      return "Live";
    case "stale":
      return "Stale · Last known";
    case "offline":
      return "Offline · Last known";
    case "stopped":
      return "Not sharing";
    case "unavailable":
      return "Waiting for GPS";
  }
}

export function formatRelativeAge(isoTimestamp: string | null | undefined, nowMs: number = Date.now()): string {
  if (!isoTimestamp) return "No update yet";
  const ts = Date.parse(isoTimestamp);
  if (!Number.isFinite(ts)) return "Unknown time";
  const diffSec = Math.max(0, Math.round((nowMs - ts) / 1000));
  if (diffSec < 5) return "Just now";
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${Math.floor(diffHr / 24)}d ago`;
}

export function formatAccuracy(accuracyM: number | null | undefined): string {
  if (accuracyM === null || accuracyM === undefined || !Number.isFinite(accuracyM)) {
    return "Accuracy unknown";
  }
  const rounded = Math.round(accuracyM);
  if (rounded > POOR_ACCURACY_M) {
    return `±${rounded}m (poor GPS)`;
  }
  return `±${rounded}m approx.`;
}

export function formatSpeedKmh(speedMps: number | null | undefined): string | null {
  if (speedMps === null || speedMps === undefined || !Number.isFinite(speedMps) || speedMps < 0) {
    return null;
  }
  return `${Math.round(speedMps * 3.6)} km/h`;
}
