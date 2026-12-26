import type { RealtimeChannel } from "@supabase/supabase-js";
import { getSupabaseClient } from "@/lib/supabase";
import type { LiveLocationRow, TripMemberRow, TripRouteRow, TripSummary } from "@/types/database";

export type RealtimeConnectionState = "connecting" | "connected" | "disconnected" | "error";

export interface TripRealtimeCallbacks {
  onLocationChange: (eventType: "INSERT" | "UPDATE" | "DELETE", row: Partial<LiveLocationRow>) => void;
  onMemberChange: (eventType: "INSERT" | "UPDATE" | "DELETE", row: Partial<TripMemberRow>) => void;
  onTripChange: (row: Partial<TripSummary>) => void;
  onRouteChange: (eventType: "INSERT" | "UPDATE" | "DELETE", row: Partial<TripRouteRow>) => void;
  onConnectionState?: (state: RealtimeConnectionState) => void;
}

/**
 * Subscribes to authorised Supabase Realtime changes scoped to a single trip room.
 * IMPORTANT: Always verify Realtime privacy with a non-member account (Blueprint Section 7.4).
 */
export function subscribeToTripRoom(tripId: string, callbacks: TripRealtimeCallbacks): () => void {
  const supabase = getSupabaseClient();
  callbacks.onConnectionState?.("connecting");

  const channel: RealtimeChannel = supabase
    .channel(`trip-room:${tripId}`)
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "live_locations", filter: `trip_id=eq.${tripId}` },
      (payload) => {
        const eventType = payload.eventType as "INSERT" | "UPDATE" | "DELETE";
        const row = (eventType === "DELETE" ? payload.old : payload.new) as Partial<LiveLocationRow>;
        callbacks.onLocationChange(eventType, row);
      }
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "trip_members", filter: `trip_id=eq.${tripId}` },
      (payload) => {
        const eventType = payload.eventType as "INSERT" | "UPDATE" | "DELETE";
        const row = (eventType === "DELETE" ? payload.old : payload.new) as Partial<TripMemberRow>;
        callbacks.onMemberChange(eventType, row);
      }
    )
    .on(
      "postgres_changes",
      { event: "UPDATE", schema: "public", table: "trips", filter: `id=eq.${tripId}` },
      (payload) => {
        callbacks.onTripChange(payload.new as Partial<TripSummary>);
      }
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "trip_routes", filter: `trip_id=eq.${tripId}` },
      (payload) => {
        const eventType = payload.eventType as "INSERT" | "UPDATE" | "DELETE";
        const row = (eventType === "DELETE" ? payload.old : payload.new) as Partial<TripRouteRow>;
        callbacks.onRouteChange(eventType, row);
      }
    )
    .subscribe((status) => {
      if (status === "SUBSCRIBED") {
        callbacks.onConnectionState?.("connected");
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        callbacks.onConnectionState?.("error");
      } else if (status === "CLOSED") {
        callbacks.onConnectionState?.("disconnected");
      }
    });

  return () => {
    void supabase.removeChannel(channel);
  };
}
