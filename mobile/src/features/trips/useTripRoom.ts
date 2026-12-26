import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/features/auth/AuthContext";
import { subscribeTripRoom } from "@/lib/trips";
import { classifyRiderBadge, formatRelativeAge, haversineMeters } from "@/lib/distance";
import { stopTripSharing } from "@/features/location/locationService";
import type { RiderLocation, RiderViewModel, Trip, TripMember } from "@/types";

export function useTripRoom(tripId: string | null | undefined) {
  const { user } = useAuth();
  const [trip, setTrip] = useState<Trip | null>(null);
  const [members, setMembers] = useState<TripMember[]>([]);
  const [locations, setLocations] = useState<Record<string, RiderLocation>>({});
  const [loading, setLoading] = useState(Boolean(tripId));
  const [error, setError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 5_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!tripId || !user) {
      setTrip(null);
      setMembers([]);
      setLocations({});
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    const unsub = subscribeTripRoom(tripId, {
      onTrip: (next) => {
        setTrip(next);
        setLoading(false);
        if (next?.status === "ended") {
          void stopTripSharing(tripId, user.uid);
        }
      },
      onMembers: setMembers,
      onLocations: setLocations,
      onError: (err) => {
        setError(err.message);
        setLoading(false);
      },
    });
    return unsub;
  }, [tripId, user]);

  const myMember = useMemo(
    () => members.find((m) => m.uid === user?.uid) ?? null,
    [members, user?.uid]
  );

  const riders = useMemo<RiderViewModel[]>(() => {
    const myLoc = user ? locations[user.uid] ?? null : null;
    return members.map((member) => {
      const location = locations[member.uid] ?? null;
      const { status, ageMs } = classifyRiderBadge(member.sharingEnabled, location, nowMs);
      const refTime = location ? location.serverReceivedAt || location.recordedAt : null;
      const directDistanceMeters =
        user && member.uid !== user.uid && myLoc && location
          ? haversineMeters(
              { latitude: myLoc.latitude, longitude: myLoc.longitude },
              { latitude: location.latitude, longitude: location.longitude }
            )
          : null;

      return {
        member,
        location,
        badgeStatus: status,
        ageMs,
        relativeAge: member.sharingEnabled ? formatRelativeAge(refTime, nowMs) : "Paused",
        directDistanceMeters,
        isCurrentUser: Boolean(user && member.uid === user.uid),
      };
    });
  }, [members, locations, user, nowMs]);

  const sharingLiveCount = useMemo(
    () => riders.filter((r) => r.badgeStatus === "riding" || r.badgeStatus === "stopped").length,
    [riders]
  );

  return {
    trip,
    riders,
    myMember,
    sharingLiveCount,
    isOrganiser: Boolean(trip && user && trip.createdBy === user.uid),
    loading,
    error,
  };
}
