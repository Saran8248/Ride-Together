import { httpsCallable } from "firebase/functions";
import {
  get,
  off,
  onValue,
  ref,
  remove,
  serverTimestamp,
  set,
  update,
} from "firebase/database";
import { getFirebaseServices } from "./client";
import {
  CreateTripResult,
  RideStatus,
  RiderLocation,
  Trip,
  TripEvent,
  TripMember,
  TripPreview,
  TripRoute,
  UserProfile,
  UserTripSummary,
} from "@/lib/types";
import { LocationPayloadInput } from "@/lib/validation";

export async function callCreateTrip(input: {
  name: string;
  expiresAt?: number | null;
  maxMembers?: number;
  route?: TripRoute | null;
}): Promise<CreateTripResult> {
  const { functions } = getFirebaseServices();
  const fn = httpsCallable<typeof input, CreateTripResult>(functions, "createTrip");
  const res = await fn(input);
  return res.data;
}

export async function callSetTripRoute(
  tripId: string,
  route: TripRoute
): Promise<{ updated: boolean; route: TripRoute }> {
  const { functions } = getFirebaseServices();
  const fn = httpsCallable<
    { tripId: string; route: TripRoute },
    { updated: boolean; route: TripRoute }
  >(functions, "setTripRoute");
  const res = await fn({ tripId, route });
  return res.data;
}

export async function callUpdateRideStatus(
  tripId: string,
  action: "start" | "pause" | "resume"
): Promise<{
  rideStatus: RideStatus;
  rideStartedAt: number | null;
  elapsedAccumulatedMs: number;
}> {
  const { functions } = getFirebaseServices();
  const fn = httpsCallable<
    { tripId: string; action: "start" | "pause" | "resume" },
    {
      rideStatus: RideStatus;
      rideStartedAt: number | null;
      elapsedAccumulatedMs: number;
    }
  >(functions, "updateRideStatus");
  const res = await fn({ tripId, action });
  return res.data;
}

export async function callSendStopRequest(tripId: string): Promise<{ sent: boolean }> {
  const { functions } = getFirebaseServices();
  const fn = httpsCallable<{ tripId: string }, { sent: boolean }>(functions, "sendStopRequest");
  const res = await fn({ tripId });
  return res.data;
}

export async function callPreviewTripByCode(code: string): Promise<TripPreview> {
  const { functions } = getFirebaseServices();
  const fn = httpsCallable<{ code: string }, TripPreview>(functions, "previewTripByCode");
  const res = await fn({ code });
  return res.data;
}

export async function callJoinTrip(
  code: string
): Promise<{ tripId: string; name: string; alreadyMember: boolean }> {
  const { functions } = getFirebaseServices();
  const fn = httpsCallable<
    { code: string },
    { tripId: string; name: string; alreadyMember: boolean }
  >(functions, "joinTrip");
  const res = await fn({ code });
  return res.data;
}

export async function callLeaveTrip(tripId: string): Promise<{ left: boolean }> {
  const { functions } = getFirebaseServices();
  const fn = httpsCallable<{ tripId: string }, { left: boolean }>(functions, "leaveTrip");
  const res = await fn({ tripId });
  return res.data;
}

export async function callEndTrip(
  tripId: string
): Promise<{ ended: boolean; alreadyEnded: boolean }> {
  const { functions } = getFirebaseServices();
  const fn = httpsCallable<{ tripId: string }, { ended: boolean; alreadyEnded: boolean }>(
    functions,
    "endTrip"
  );
  const res = await fn({ tripId });
  return res.data;
}

export async function callDeleteAccountData(): Promise<{ deleted: boolean }> {
  const { functions } = getFirebaseServices();
  const fn = httpsCallable<void, { deleted: boolean }>(functions, "deleteAccountData");
  const res = await fn();
  return res.data;
}

export async function fetchUserProfile(uid: string): Promise<UserProfile | null> {
  const { db } = getFirebaseServices();
  const snap = await get(ref(db, `users/${uid}`));
  if (!snap.exists()) return null;
  const val = snap.val() as Omit<UserProfile, "uid">;
  return {
    uid,
    displayName: val.displayName,
    bikeLabel: val.bikeLabel ?? null,
    avatarColor: val.avatarColor || "#2563EB",
    createdAt: val.createdAt,
    updatedAt: val.updatedAt || val.createdAt,
  };
}

export async function saveUserProfile(
  uid: string,
  profile: {
    displayName: string;
    bikeLabel: string | null;
    avatarColor: string;
    createdAt?: number;
  }
): Promise<void> {
  const { db } = getFirebaseServices();
  const existing = await get(ref(db, `users/${uid}/createdAt`));
  const createdAt = existing.exists()
    ? (existing.val() as number)
    : profile.createdAt || Date.now();
  await set(ref(db, `users/${uid}`), {
    displayName: profile.displayName,
    bikeLabel: profile.bikeLabel || null,
    avatarColor: profile.avatarColor,
    createdAt,
    updatedAt: Date.now(),
  });
}

export function subscribeUserTrips(
  uid: string,
  onChange: (trips: UserTripSummary[]) => void,
  onError?: (err: Error) => void
): () => void {
  const { db } = getFirebaseServices();
  const tripsRef = ref(db, `userTrips/${uid}`);
  const handler = onValue(
    tripsRef,
    (snap) => {
      const raw = (snap.val() || {}) as Record<string, Omit<UserTripSummary, "tripId">>;
      const list: UserTripSummary[] = Object.entries(raw)
        .map(([tripId, data]) => ({ tripId, ...data }))
        .sort((a, b) => {
          if (a.status !== b.status) return a.status === "active" ? -1 : 1;
          return b.joinedAt - a.joinedAt;
        });
      onChange(list);
    },
    (err) => onError?.(err)
  );
  return () => off(tripsRef, "value", handler);
}

export function subscribeTripRoom(
  tripId: string,
  handlers: {
    onTrip: (trip: Trip | null) => void;
    onMembers: (members: TripMember[]) => void;
    onLocations: (locations: Record<string, RiderLocation>) => void;
    onEvents: (events: TripEvent[]) => void;
    onError: (err: Error) => void;
  }
): () => void {
  const { db } = getFirebaseServices();
  const tripRef = ref(db, `trips/${tripId}`);
  const membersRef = ref(db, `tripMembers/${tripId}`);
  const locationsRef = ref(db, `tripLocations/${tripId}`);
  const eventsRef = ref(db, `tripEvents/${tripId}`);

  const tripCb = onValue(
    tripRef,
    (snap) => {
      if (!snap.exists()) {
        handlers.onTrip(null);
        return;
      }
      const val = snap.val() as Partial<Omit<Trip, "tripId">> & {
        name: string;
        createdBy: string;
        status: Trip["status"];
        maxMembers: number;
        memberCount: number;
        createdAt: number;
        expiresAt: number;
      };
      handlers.onTrip({
        tripId,
        name: val.name,
        createdBy: val.createdBy,
        status: val.status,
        rideStatus: val.rideStatus || (val.status === "ended" ? "finished" : "idle"),
        rideStartedAt: val.rideStartedAt ?? null,
        elapsedAccumulatedMs:
          typeof val.elapsedAccumulatedMs === "number" ? val.elapsedAccumulatedMs : 0,
        rideUpdatedAt: val.rideUpdatedAt ?? null,
        rideUpdatedBy: val.rideUpdatedBy ?? null,
        route: val.route ?? null,
        maxMembers: val.maxMembers,
        memberCount: val.memberCount,
        createdAt: val.createdAt,
        endedAt: val.endedAt ?? null,
        expiresAt: val.expiresAt,
      });
    },
    (err) => handlers.onError(err)
  );

  const membersCb = onValue(
    membersRef,
    (snap) => {
      const raw = (snap.val() || {}) as Record<string, Omit<TripMember, "uid">>;
      const list = Object.entries(raw)
        .map(([uid, data]) => ({
          uid,
          role: data.role,
          displayName: data.displayName,
          bikeLabel: data.bikeLabel ?? null,
          avatarColor: data.avatarColor || "#2563EB",
          joinedAt: data.joinedAt,
          updatedAt: data.updatedAt || data.joinedAt,
          sharingEnabled: Boolean(data.sharingEnabled),
          membershipStatus: data.membershipStatus,
          leftAt: data.leftAt ?? null,
        }))
        .filter((m) => m.membershipStatus === "active")
        .sort((a, b) => {
          if (a.role !== b.role) return a.role === "organiser" ? -1 : 1;
          return a.displayName.localeCompare(b.displayName);
        });
      handlers.onMembers(list);
    },
    (err) => handlers.onError(err)
  );

  const locationsCb = onValue(
    locationsRef,
    (snap) => {
      const raw = (snap.val() || {}) as Record<string, Omit<RiderLocation, "uid">>;
      const mapped: Record<string, RiderLocation> = {};
      for (const [uid, data] of Object.entries(raw)) {
        mapped[uid] = {
          uid,
          latitude: data.latitude,
          longitude: data.longitude,
          accuracyMeters: data.accuracyMeters,
          speedMps: data.speedMps ?? null,
          headingDegrees: data.headingDegrees ?? null,
          recordedAt: data.recordedAt,
          serverReceivedAt: data.serverReceivedAt,
          status: data.status,
          isSimulated: Boolean(data.isSimulated),
        };
      }
      handlers.onLocations(mapped);
    },
    (err) => handlers.onError(err)
  );

  const eventsCb = onValue(
    eventsRef,
    (snap) => {
      const raw = (snap.val() || {}) as Record<string, Omit<TripEvent, "eventId">>;
      const list = Object.entries(raw)
        .map(([eventId, data]) => ({ eventId, ...data }))
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, 25);
      handlers.onEvents(list);
    },
    () => {
      // supplementary
    }
  );

  return () => {
    off(tripRef, "value", tripCb);
    off(membersRef, "value", membersCb);
    off(locationsRef, "value", locationsCb);
    off(eventsRef, "value", eventsCb);
  };
}

export async function setMySharingEnabled(
  tripId: string,
  uid: string,
  enabled: boolean
): Promise<void> {
  const { db } = getFirebaseServices();
  await update(ref(db, `tripMembers/${tripId}/${uid}`), {
    sharingEnabled: enabled,
    updatedAt: Date.now(),
  });
  if (!enabled) {
    await remove(ref(db, `tripLocations/${tripId}/${uid}`));
  }
}

export async function publishMyLocation(
  tripId: string,
  uid: string,
  payload: LocationPayloadInput
): Promise<void> {
  const { db } = getFirebaseServices();
  const isStopped = payload.speedMps !== null && payload.speedMps <= 1.2;
  await set(ref(db, `tripLocations/${tripId}/${uid}`), {
    latitude: payload.latitude,
    longitude: payload.longitude,
    accuracyMeters: payload.accuracyMeters,
    speedMps: payload.speedMps,
    headingDegrees: payload.headingDegrees,
    recordedAt: payload.recordedAt,
    serverReceivedAt: serverTimestamp(),
    status: isStopped ? "stopped" : "current",
    isSimulated: Boolean(payload.isSimulated),
  });
}

export async function clearMyLocation(tripId: string, uid: string): Promise<void> {
  const { db } = getFirebaseServices();
  await remove(ref(db, `tripLocations/${tripId}/${uid}`));
}
