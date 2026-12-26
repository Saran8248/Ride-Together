export type TripStatus = "waiting" | "active" | "completed" | "cancelled";
export type MemberRole = "host" | "member";
export type MembershipStatus = "invited" | "joined" | "left" | "removed";
export type SharingState = "sharing" | "stopped" | "unavailable" | "stale";

export interface ProfileRow {
  id: string;
  display_name: string;
  avatar_url: string | null;
  phone: string | null;
  created_at: string;
  updated_at: string;
}

export interface TripRow {
  id: string;
  host_user_id: string;
  title: string;
  note: string | null;
  invite_code_hash: string;
  invite_expires_at: string;
  invite_revoked_at: string | null;
  max_members: number;
  start_label: string | null;
  start_lat: number | null;
  start_lng: number | null;
  destination_label: string | null;
  destination_lat: number | null;
  destination_lng: number | null;
  departure_at: string | null;
  status: TripStatus;
  created_at: string;
  started_at: string | null;
  ended_at: string | null;
}

export interface TripMemberRow {
  trip_id: string;
  user_id: string;
  role: MemberRole;
  membership_status: MembershipStatus;
  sharing_enabled: boolean;
  joined_at: string;
  left_at: string | null;
  updated_at: string;
}

export interface LiveLocationRow {
  trip_id: string;
  user_id: string;
  latitude: number;
  longitude: number;
  accuracy_m: number | null;
  speed_mps: number | null;
  heading_deg: number | null;
  sharing_state: SharingState;
  is_suspect: boolean;
  recorded_at: string;
  received_at: string;
}

export interface RouteGeometryGeoJSON {
  type: "LineString";
  coordinates: Array<[number, number]>; // [longitude, latitude]
}

export interface TripRouteRow {
  id: string;
  trip_id: string;
  provider: string;
  geometry: RouteGeometryGeoJSON;
  distance_m: number | null;
  duration_s: number | null;
  created_at: string;
  updated_at: string;
}

export interface TripHistoryRow {
  id: string;
  trip_id: string;
  user_id: string | null;
  event_type: string;
  event_data: Record<string, unknown>;
  created_at: string;
}

export interface CreateTripResult {
  trip_id: string;
  title: string;
  status: TripStatus;
  invite_code: string;
  invite_expires_at: string;
  max_members: number;
}

export interface InvitePreviewResult {
  trip_id: string;
  title: string;
  status: TripStatus;
  host_name: string;
  start_label: string | null;
  destination_label: string | null;
  departure_at: string | null;
  member_count: number;
  max_members: number;
  is_full: boolean;
  already_member: boolean;
  invite_expires_at: string;
}

export interface RedeemInviteResult {
  trip_id: string;
  title: string;
  already_member: boolean;
}

export interface RegenerateInviteResult {
  invite_code: string;
  invite_expires_at: string;
}

// Public-facing Trip projection used in UI (never needs invite_code_hash)
export type TripSummary = Omit<TripRow, "invite_code_hash">;
