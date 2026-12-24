export type TripStatus = "active" | "ended";
export type RideStatus = "idle" | "started" | "paused" | "finished";
export type MemberRole = "organiser" | "rider";
export type MembershipStatus = "active" | "left";

/**
 * Location status values defined in RideTogether Blueprint (Page 5):
 * Current, stale, unavailable, stopped or not sharing.
 */
export type LocationStatus =
  | "current"
  | "stopped"
  | "stale"
  | "unavailable"
  | "not_sharing";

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
  /** Compact downsampled [[lat, lng], ...] road polyline for map rendering. */
  polyline: Array<[number, number]>;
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

export interface TripEvent {
  eventId: string;
  type:
    | "trip_created"
    | "member_joined"
    | "member_left"
    | "sharing_started"
    | "sharing_stopped"
    | "route_updated"
    | "ride_started"
    | "ride_paused"
    | "ride_resumed"
    | "stop_requested"
    | "trip_ended";
  actorUid: string;
  createdAt: number;
  metadata?: {
    tripName?: string;
    actorName?: string;
    message?: string;
    startName?: string;
    endName?: string;
  };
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
  effectiveStatus: LocationStatus;
  ageMs: number | null;
  formattedUpdated: string;
  isCurrentUser: boolean;
}

export const AVATAR_COLORS = [
  "#2563EB",
  "#059669",
  "#D97706",
  "#7C3AED",
  "#DB2777",
  "#0891B2",
  "#EA580C",
  "#4F46E5",
];

/** Default freshness thresholds (tunable after real-world pilot per Blueprint p. 6). */
export const LOCATION_THRESHOLDS = {
  MIN_PUBLISH_INTERVAL_MS: 8_000,
  MIN_MOVEMENT_METERS: 15,
  STATIONARY_HEARTBEAT_MS: 20_000,
  STALE_AFTER_MS: 30_000,
  UNAVAILABLE_AFTER_MS: 180_000,
  STOPPED_SPEED_MPS: 1.2,
  MAX_PLAUSIBLE_SPEED_MPS: 65,
  POOR_ACCURACY_METERS: 100,
} as const;
