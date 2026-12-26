import type { LiveLocationRow, MemberRole, MembershipStatus, ProfileRow } from "./database";

export interface Coordinates {
  latitude: number;
  longitude: number;
}

export interface PlaceSelection {
  label: string;
  latitude: number;
  longitude: number;
}

export type FreshnessStatus = "live" | "stale" | "offline" | "stopped" | "unavailable";

export interface RiderWithLocation {
  userId: string;
  profile: Pick<ProfileRow, "id" | "display_name" | "avatar_url">;
  role: MemberRole;
  membershipStatus: MembershipStatus;
  sharingEnabled: boolean;
  joinedAt: string;
  location: LiveLocationRow | null;
  freshness: FreshnessStatus;
  directDistanceMeters: number | null;
  color: string;
  isSelf: boolean;
}

export interface LocationValidationResult {
  valid: boolean;
  isSuspect: boolean;
  reasons: string[];
  poorAccuracy: boolean;
}

export interface PermissionDiagnostics {
  servicesEnabled: boolean;
  foregroundStatus: "granted" | "denied" | "undetermined";
  backgroundStatus: "granted" | "denied" | "undetermined";
  accuracyScope: "fine" | "coarse" | "unknown";
  canAskForegroundAgain: boolean;
  canAskBackgroundAgain: boolean;
}

export interface ActiveTrackingState {
  tripId: string;
  startedAt: string;
  lastUploadedAt: string | null;
  lastRecordedAt: string | null;
  lastError: string | null;
  lastSample: {
    latitude: number;
    longitude: number;
    accuracyM: number | null;
    recordedAtMs: number;
  } | null;
  pendingRetryCount: number;
}

export interface RouteCalculationResult {
  provider: string;
  geometry: {
    type: "LineString";
    coordinates: Array<[number, number]>;
  };
  distanceMeters: number;
  durationSeconds: number;
  attribution: string;
}

export type RoutingProviderType = "osrm" | "openrouteservice" | "none";
