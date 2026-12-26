import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/features/auth/AuthContext";
import { fetchTripRoomSnapshot, type TripRoomSnapshot } from "@/services/tripService";
import { subscribeToTripRoom, type RealtimeConnectionState } from "@/services/realtimeService";
import { stopTripLocationSharing } from "@/services/locationService";
import { haversineMeters } from "@/utils/distance";
import { classifyFreshness } from "@/utils/locationValidation";
import { pickRiderColor } from "@/theme/tokens";
import { toReadableError } from "@/utils/validation";
import type { LiveLocationRow, TripMemberRow, TripRouteRow, TripSummary } from "@/types/database";
import type { RiderWithLocation } from "@/types";

export interface UseTripRoomResult {
  trip: TripSummary | null;
  route: TripRouteRow | null;
  riders: RiderWithLocation[];
  myMember: TripMemberRow | null;
  isHost: boolean;
  loading: boolean;
  error: string | null;
  realtimeState: RealtimeConnectionState;
  refresh: () => Promise<void>;
  history: TripRoomSnapshot["history"];
}

/**
 * Shared real-time trip room state hook.
 * Re-evaluates update freshness every 5 seconds so stale/offline riders are NEVER shown as live.
 */
export function useTripRoom(tripId: string | undefined): UseTripRoomResult {
  const { user, configured } = useAuth();
  const [snapshot, setSnapshot] = useState<TripRoomSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [realtimeState, setRealtimeState] = useState<RealtimeConnectionState>("connecting");
  const [nowMs, setNowMs] = useState(() => Date.now());

  const refresh = useCallback(async () => {
    if (!tripId || !configured || !user) {
      setLoading(false);
      return;
    }
    try {
      setError(null);
      const next = await fetchTripRoomSnapshot(tripId);
      setSnapshot(next);
    } catch (err) {
      setError(toReadableError(err, "Could not load trip room. You may no longer be a member."));
    } finally {
      setLoading(false);
    }
  }, [tripId, configured, user]);

  useEffect(() => {
    setLoading(true);
    void refresh();
  }, [refresh]);

  // Periodically re-check staleness even when no new realtime event arrives
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 5_000);
    return () => clearInterval(timer);
  }, []);

  // Real-time room subscriptions
  useEffect(() => {
    if (!tripId || !configured || !user) return;

    const unsubscribe = subscribeToTripRoom(tripId, {
      onConnectionState: setRealtimeState,
      onLocationChange: (eventType, row) => {
        setSnapshot((prev) => {
          if (!prev) return prev;
          const nextLocations = { ...prev.locations };
          const uid = row.user_id;
          if (!uid) return prev;
          if (eventType === "DELETE") {
            delete nextLocations[uid];
          } else {
            nextLocations[uid] = row as LiveLocationRow;
          }
          return { ...prev, locations: nextLocations };
        });
      },
      onMemberChange: (eventType, row) => {
        if (eventType === "DELETE" || row.membership_status === "left" || row.membership_status === "removed") {
          // If WE were removed, immediately stop local foreground GPS service
          if (row.user_id && row.user_id === user.id) {
            void stopTripLocationSharing(tripId);
            setError("Your membership in this trip has ended.");
          }
          setSnapshot((prev) => {
            if (!prev) return prev;
            const nextMembers = prev.members.filter((m) => m.user_id !== row.user_id);
            const nextLocations = { ...prev.locations };
            if (row.user_id) delete nextLocations[row.user_id];
            return { ...prev, members: nextMembers, locations: nextLocations };
          });
          return;
        }
        // New member joined or flag changed => refresh cleanly to include profile display name
        void refresh();
      },
      onTripChange: (row) => {
        setSnapshot((prev) => {
          if (!prev) return prev;
          const merged = { ...prev.trip, ...row } as TripSummary;
          if (merged.status === "completed" || merged.status === "cancelled") {
            void stopTripLocationSharing(tripId);
          }
          return { ...prev, trip: merged };
        });
      },
      onRouteChange: (eventType, row) => {
        setSnapshot((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            route: eventType === "DELETE" ? null : (row as TripRouteRow),
          };
        });
      },
    });

    return unsubscribe;
  }, [tripId, configured, user, refresh]);

  const myMember = useMemo(
    () => snapshot?.members.find((m) => m.user_id === user?.id) ?? null,
    [snapshot?.members, user?.id]
  );

  const riders = useMemo<RiderWithLocation[]>(() => {
    if (!snapshot || !user) return [];
    const myLoc = snapshot.locations[user.id] ?? null;

    return snapshot.members.map((m) => {
      const loc = snapshot.locations[m.user_id] ?? null;
      const profile = snapshot.profiles[m.user_id] ?? {
        id: m.user_id,
        display_name: m.user_id === user.id ? "You" : "Rider",
        avatar_url: null,
      };
      const freshness = classifyFreshness(m.sharing_enabled, loc, nowMs);

      const directDistanceMeters =
        m.user_id !== user.id && myLoc && loc
          ? haversineMeters(
              { latitude: myLoc.latitude, longitude: myLoc.longitude },
              { latitude: loc.latitude, longitude: loc.longitude }
            )
          : null;

      return {
        userId: m.user_id,
        profile,
        role: m.role,
        membershipStatus: m.membership_status,
        sharingEnabled: m.sharing_enabled,
        joinedAt: m.joined_at,
        location: loc,
        freshness,
        directDistanceMeters,
        color: pickRiderColor(m.user_id),
        isSelf: m.user_id === user.id,
      };
    });
  }, [snapshot, user, nowMs]);

  return {
    trip: snapshot?.trip ?? null,
    route: snapshot?.route ?? null,
    riders,
    myMember,
    isHost: Boolean(snapshot && user && snapshot.trip.host_user_id === user.id),
    loading,
    error,
    realtimeState,
    refresh,
    history: snapshot?.history ?? [],
  };
}
