export type TripStatus = "active" | "ended";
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
    | "trip_ended";
  actorUid: string;
  createdAt: number;
  metadata?: {
    tripName?: string;
    actorName?: string;
  };
}

export interface TripPreview {
  tripId: string;
  name: string;
  organiserName: string;
  status: "active" | "ended" | "expired";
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
  /** Minimum interval between browser location writes (ms). Do NOT send every second by default. */
  MIN_PUBLISH_INTERVAL_MS: 8_000,
  /** Minimum movement threshold (meters) before sending an update before heartbeat window. */
  MIN_MOVEMENT_METERS: 15,
  /** Maximum heartbeat gap while stationary (ms). */
  STATIONARY_HEARTBEAT_MS: 20_000,
  /** Age <= 30s is considered live/current. */
  STALE_AFTER_MS: 30_000,
  /** Age > 180s (3 min) is marked unavailable. */
  UNAVAILABLE_AFTER_MS: 180_000,
  /** Speed <= 1.2 m/s (~4.3 km/h) marks a fresh rider as stopped. */
  STOPPED_SPEED_MPS: 1.2,
  /** Reject implausible jumps faster than ~65 m/s (~234 km/h) as GPS drift spikes. */
  MAX_PLAUSIBLE_SPEED_MPS: 65,
  /** Poor accuracy threshold warning (meters). */
  POOR_ACCURACY_METERS: 100,
} as const;
