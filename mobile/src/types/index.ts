export type TripStatus = "active" | "ended";
export type RideStatus = "idle" | "started" | "paused" | "finished";
export type MemberRole = "organiser" | "rider";
export type MembershipStatus = "active" | "left";

export type LocationStatus =
  | "current"
  | "stopped"
  | "stale"
  | "unavailable"
  | "not_sharing";

/** Display labels matching the uploaded mobile UI mockup */
export type RiderBadgeStatus = "riding" | "stopped" | "stale" | "offline" | "not_sharing";

export interface RoutePoint {
  name: string;
  latitude: number;
  longitude: number;
}

export interface TripRoute {
  start: RoutePoint | null;
  end: RoutePoint | null;
  distanceMeters: number | null;
  durationSeconds: number | null;
  polyline: Array<[number, number]>; // [latitude, longitude]
}

export interface UserProfile {
  uid: string;
  displayName: string;
  bikeLabel: string | null;
  avatarColor: string;
  createdAt: number;
  updatedAt: number;
}

export interface Trip {
  tripId: string;
  name: string;
  createdBy: string;
  joinCode?: string | null;
  status: TripStatus;
  rideStatus: RideStatus;
  rideStartedAt: number | null;
  elapsedAccumulatedMs: number;
  rideUpdatedAt: number | null;
  rideUpdatedBy: string | null;
  route: TripRoute | null;
  maxMembers: number;
  memberCount: number;
  createdAt: number;
  endedAt: number | null;
  expiresAt: number;
}

export interface UserTripSummary {
  tripId: string;
  name: string;
  role: MemberRole;
  joinCode?: string | null;
  status: TripStatus;
  rideStatus?: RideStatus;
  startName?: string | null;
  endName?: string | null;
  joinedAt: number;
  expiresAt: number;
}

export interface TripMember {
  uid: string;
  role: MemberRole;
  displayName: string;
  bikeLabel: string | null;
  avatarColor: string;
  joinedAt: number;
  updatedAt: number;
  sharingEnabled: boolean;
  membershipStatus: MembershipStatus;
  leftAt: number | null;
}

export interface RiderLocation {
  uid: string;
  latitude: number;
  longitude: number;
  accuracyMeters: number;
  speedMps: number | null;
  headingDegrees: number | null;
  recordedAt: number;
  serverReceivedAt: number;
  status: LocationStatus;
  isSimulated?: boolean;
}

export interface TripPreview {
  tripId: string;
  name: string;
  organiserName: string;
  status: "active" | "ended" | "expired";
  rideStatus?: RideStatus;
  startName?: string | null;
  endName?: string | null;
  routeDistanceMeters?: number | null;
  memberCount: number;
  maxMembers: number;
  isFull: boolean;
  expiresAt: number;
  alreadyMember: boolean;
}

export interface CreateTripResult {
  tripId: string;
  name: string;
  joinCode: string;
  status: TripStatus;
  maxMembers: number;
  createdAt: number;
  expiresAt: number;
}

export interface RiderViewModel {
  member: TripMember;
  location: RiderLocation | null;
  badgeStatus: RiderBadgeStatus;
  ageMs: number | null;
  relativeAge: string;
  directDistanceMeters: number | null;
  isCurrentUser: boolean;
}

export const LOCATION_THRESHOLDS = {
  MIN_PUBLISH_INTERVAL_MS: 8_000,
  MIN_MOVEMENT_METERS: 15,
  STALE_AFTER_MS: 30_000,
  OFFLINE_AFTER_MS: 180_000,
  STOPPED_SPEED_MPS: 1.2,
  MAX_PLAUSIBLE_SPEED_MPS: 65,
  POOR_ACCURACY_METERS: 100,
  MAX_PAST_AGE_MS: 5 * 60_000,
  MAX_FUTURE_SKEW_MS: 2 * 60_000,
} as const;
