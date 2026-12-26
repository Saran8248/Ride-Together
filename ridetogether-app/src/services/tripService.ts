import { getSupabaseClient } from "@/lib/supabase";
import type {
  CreateTripResult,
  InvitePreviewResult,
  LiveLocationRow,
  ProfileRow,
  RedeemInviteResult,
  RegenerateInviteResult,
  TripHistoryRow,
  TripMemberRow,
  TripRouteRow,
  TripStatus,
  TripSummary,
} from "@/types/database";
import type { RouteCalculationResult } from "@/types";

export interface TripRoomSnapshot {
  trip: TripSummary;
  members: TripMemberRow[];
  profiles: Record<string, Pick<ProfileRow, "id" | "display_name" | "avatar_url">>;
  locations: Record<string, LiveLocationRow>;
  route: TripRouteRow | null;
  history: TripHistoryRow[];
}

export interface CreateTripInput {
  title: string;
  startLabel?: string | null;
  startLat?: number | null;
  startLng?: number | null;
  destinationLabel?: string | null;
  destinationLat?: number | null;
  destinationLng?: number | null;
  note?: string | null;
  departureAt?: string | null;
  expiresInHours?: number;
  maxMembers?: number;
}

export async function createTrip(input: CreateTripInput): Promise<CreateTripResult> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc("create_trip", {
    p_title: input.title.trim(),
    p_start_label: input.startLabel?.trim() || null,
    p_start_lat: input.startLat ?? null,
    p_start_lng: input.startLng ?? null,
    p_destination_label: input.destinationLabel?.trim() || null,
    p_destination_lat: input.destinationLat ?? null,
    p_destination_lng: input.destinationLng ?? null,
    p_note: input.note?.trim() || null,
    p_departure_at: input.departureAt ?? null,
    p_expires_in_hours: input.expiresInHours ?? 48,
    p_max_members: input.maxMembers ?? 20,
  });
  if (error) throw new Error(error.message);
  return data as CreateTripResult;
}

export async function previewInviteCode(code: string): Promise<InvitePreviewResult> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc("preview_invite_code", { p_code: code.trim() });
  if (error) throw new Error(error.message);
  return data as InvitePreviewResult;
}

export async function redeemInviteCode(code: string): Promise<RedeemInviteResult> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc("redeem_invite_code", { p_code: code.trim() });
  if (error) throw new Error(error.message);
  return data as RedeemInviteResult;
}

export async function regenerateInviteCode(
  tripId: string,
  expiresInHours = 48
): Promise<RegenerateInviteResult> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc("regenerate_invite_code", {
    p_trip_id: tripId,
    p_expires_in_hours: expiresInHours,
  });
  if (error) throw new Error(error.message);
  return data as RegenerateInviteResult;
}

export async function revokeInviteCode(tripId: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.rpc("revoke_invite_code", { p_trip_id: tripId });
  if (error) throw new Error(error.message);
}

export async function setTripStatus(tripId: string, status: Exclude<TripStatus, "waiting">): Promise<TripSummary> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc("set_trip_status", {
    p_trip_id: tripId,
    p_status: status,
  });
  if (error) throw new Error(error.message);
  return data as TripSummary;
}

export async function setLocationSharing(tripId: string, enabled: boolean): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.rpc("set_location_sharing", {
    p_trip_id: tripId,
    p_enabled: enabled,
  });
  if (error) throw new Error(error.message);
}

export async function leaveTrip(tripId: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.rpc("leave_trip", { p_trip_id: tripId });
  if (error) throw new Error(error.message);
}

export async function removeTripMember(tripId: string, targetUserId: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.rpc("remove_trip_member", {
    p_trip_id: tripId,
    p_target_user_id: targetUserId,
  });
  if (error) throw new Error(error.message);
}

export async function fetchMyTrips(): Promise<TripSummary[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("trips")
    .select(
      "id, host_user_id, title, note, invite_expires_at, invite_revoked_at, max_members, start_label, start_lat, start_lng, destination_label, destination_lat, destination_lng, departure_at, status, created_at, started_at, ended_at"
    )
    .order("created_at", { ascending: false });

  if (error) throw new Error(error.message);
  return (data ?? []) as TripSummary[];
}

export async function fetchTripRoomSnapshot(tripId: string): Promise<TripRoomSnapshot> {
  const supabase = getSupabaseClient();

  const [tripRes, membersRes, locationsRes, routeRes, historyRes] = await Promise.all([
    supabase
      .from("trips")
      .select(
        "id, host_user_id, title, note, invite_expires_at, invite_revoked_at, max_members, start_label, start_lat, start_lng, destination_label, destination_lat, destination_lng, departure_at, status, created_at, started_at, ended_at"
      )
      .eq("id", tripId)
      .single(),
    supabase
      .from("trip_members")
      .select("*")
      .eq("trip_id", tripId)
      .eq("membership_status", "joined")
      .order("joined_at", { ascending: true }),
    supabase.from("live_locations").select("*").eq("trip_id", tripId),
    supabase.from("trip_routes").select("*").eq("trip_id", tripId).maybeSingle(),
    supabase
      .from("trip_history")
      .select("*")
      .eq("trip_id", tripId)
      .order("created_at", { ascending: false })
      .limit(20),
  ]);

  if (tripRes.error) throw new Error(tripRes.error.message);
  if (membersRes.error) throw new Error(membersRes.error.message);
  if (locationsRes.error) throw new Error(locationsRes.error.message);
  if (routeRes.error) throw new Error(routeRes.error.message);

  const members = (membersRes.data ?? []) as TripMemberRow[];
  const userIds = Array.from(new Set(members.map((m) => m.user_id)));

  const profiles: Record<string, Pick<ProfileRow, "id" | "display_name" | "avatar_url">> = {};
  if (userIds.length > 0) {
    const profileRes = await supabase
      .from("profiles")
      .select("id, display_name, avatar_url")
      .in("id", userIds);
    if (!profileRes.error && profileRes.data) {
      for (const p of profileRes.data as Array<Pick<ProfileRow, "id" | "display_name" | "avatar_url">>) {
        profiles[p.id] = p;
      }
    }
  }

  const locations: Record<string, LiveLocationRow> = {};
  for (const loc of (locationsRes.data ?? []) as LiveLocationRow[]) {
    locations[loc.user_id] = loc;
  }

  return {
    trip: tripRes.data as TripSummary,
    members,
    profiles,
    locations,
    route: (routeRes.data as TripRouteRow | null) ?? null,
    history: ((historyRes.data ?? []) as TripHistoryRow[]) ?? [],
  };
}

export async function saveTripRoute(tripId: string, route: RouteCalculationResult): Promise<TripRouteRow> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("trip_routes")
    .upsert(
      {
        trip_id: tripId,
        provider: route.provider,
        geometry: route.geometry,
        distance_m: route.distanceMeters,
        duration_s: route.durationSeconds,
      },
      { onConflict: "trip_id" }
    )
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  return data as TripRouteRow;
}

export async function deleteMyAccountViaEdgeFunction(): Promise<{
  fullAuthDeleted: boolean;
  message: string;
}> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.functions.invoke("delete-account");
  if (!error && (data as { deleted?: boolean } | null)?.deleted) {
    return {
      fullAuthDeleted: true,
      message: "Your account and all trip location data have been permanently deleted.",
    };
  }

  // Fallback if optional Edge Function is not deployed yet: purge data safely via RPC
  const { error: rpcError } = await supabase.rpc("purge_my_account_data");
  if (rpcError) throw new Error(rpcError.message);
  return {
    fullAuthDeleted: false,
    message:
      "Your profile, memberships, and live locations were cleared and anonymized. Deploy the Supabase Edge Function `delete-account` to complete Auth record removal.",
  };
}
