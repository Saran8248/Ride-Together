import AsyncStorage from "@react-native-async-storage/async-storage";
import { httpsCallable } from "firebase/functions";
import {
  get,
  off,
  onValue,
  push,
  ref,
  remove,
  serverTimestamp,
  set,
  update,
} from "firebase/database";
import { getFirebaseMobile } from "./firebase";
import { generateJoinCode, hashJoinCode } from "./sha256";
import { formatJoinCode, normalizeJoinCode } from "./distance";
import { pickAvatarColor } from "@/theme/tokens";
import type {
  CreateTripResult,
  RideStatus,
  RiderLocation,
  Trip,
  TripMember,
  TripPreview,
  TripRoute,
  UserProfile,
  UserTripSummary,
} from "@/types";
import { LOCATION_THRESHOLDS } from "@/types";

const DEFAULT_TRIP_DURATION_MS = 48 * 60 * 60 * 1000;
const DEFAULT_MAX_MEMBERS = 20;
const USE_CLOUD_FUNCTIONS = process.env.EXPO_PUBLIC_USE_CLOUD_FUNCTIONS === "true";
const joinCodeCacheKey = (tripId: string) => `ridetogether:join_code:${tripId}`;

export async function cacheTripJoinCode(tripId: string, code: string): Promise<void> {
  const formatted = formatJoinCode(code);
  if (formatted) {
    await AsyncStorage.setItem(joinCodeCacheKey(tripId), formatted);
  }
}

export async function getCachedTripJoinCode(tripId: string): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(joinCodeCacheKey(tripId));
  } catch {
    return null;
  }
}

function requireCurrentUid(): string {
  const { auth } = getFirebaseMobile();
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error("You must be signed in.");
  return uid;
}

async function loadMyProfileSnapshot(uid: string): Promise<{
  displayName: string;
  bikeLabel: string | null;
  avatarColor: string;
}> {
  const { auth, db } = getFirebaseMobile();
  const snap = await get(ref(db, `users/${uid}`));
  const val = snap.val() as {
    displayName?: string;
    bikeLabel?: string | null;
    avatarColor?: string;
  } | null;

  return {
    displayName: val?.displayName || auth.currentUser?.displayName || "Rider",
    bikeLabel: val?.bikeLabel ?? null,
    avatarColor: val?.avatarColor || pickAvatarColor(uid),
  };
}

/**
 * Create Trip:
 * - Uses Cloud Functions when EXPO_PUBLIC_USE_CLOUD_FUNCTIONS=true (Blaze plan).
 * - Otherwise writes directly to Firebase RTDB under strict Spark-compatible security rules.
 */
export async function callCreateTrip(input: {
  name: string;
  expiresAt?: number | null;
  maxMembers?: number;
  route?: TripRoute | null;
}): Promise<CreateTripResult> {
  if (USE_CLOUD_FUNCTIONS) {
    const { functions } = getFirebaseMobile();
    const fn = httpsCallable<typeof input, CreateTripResult>(functions, "createTrip");
    const res = await fn(input);
    return res.data;
  }

  const uid = requireCurrentUid();
  const { db } = getFirebaseMobile();
  const name = input.name.trim().replace(/\s+/g, " ");
  if (name.length < 3 || name.length > 80) {
    throw new Error("Trip name must be between 3 and 80 characters.");
  }

  const now = Date.now();
  const expiresAt =
    typeof input.expiresAt === "number" && Number.isFinite(input.expiresAt)
      ? Math.floor(input.expiresAt)
      : now + DEFAULT_TRIP_DURATION_MS;
  const maxMembers = Math.min(Math.max(Math.floor(input.maxMembers ?? DEFAULT_MAX_MEMBERS), 2), 50);

  let joinCode = "";
  let joinCodeHash = "";
  for (let i = 0; i < 5; i++) {
    const candidate = generateJoinCode(6);
    const hash = hashJoinCode(candidate);
    const existing = await get(ref(db, `joinCodes/${hash}`));
    if (!existing.exists()) {
      joinCode = candidate;
      joinCodeHash = hash;
      break;
    }
  }
  if (!joinCode) {
    throw new Error("Could not allocate a unique join code. Please retry.");
  }

  const profile = await loadMyProfileSnapshot(uid);
  const tripId = push(ref(db, "trips")).key!;
  const eventId = push(ref(db, `tripEvents/${tripId}`)).key!;

  const formattedCode = formatJoinCode(joinCode);

  // 1. Create trip node first so root.child('trips').child(tripId) exists for subsequent rules
  // joinCode is stored inside the private member-only trip node so joined riders always see it.
  await set(ref(db, `trips/${tripId}`), {
    name,
    createdBy: uid,
    joinCode: formattedCode,
    joinCodeHash,
    status: "active",
    rideStatus: "idle",
    rideStartedAt: null,
    elapsedAccumulatedMs: 0,
    rideUpdatedAt: now,
    rideUpdatedBy: null,
    route: input.route ?? null,
    maxMembers,
    memberCount: 1,
    createdAt: now,
    endedAt: null,
    expiresAt,
  });

  // 2. Add organiser membership (rule verifies root.trips[tripId].createdBy === auth.uid)
  await set(ref(db, `tripMembers/${tripId}/${uid}`), {
    role: "organiser",
    displayName: profile.displayName,
    bikeLabel: profile.bikeLabel,
    avatarColor: profile.avatarColor,
    joinedAt: now,
    updatedAt: serverTimestamp(),
    sharingEnabled: false,
    membershipStatus: "active",
    leftAt: null,
    joinCodeHash,
  });

  // 3. Save joinCode lookup, userTrips index, and initial trip_created event
  await update(ref(db), {
    [`joinCodes/${joinCodeHash}`]: {
      tripId,
      createdBy: uid,
      organiserName: profile.displayName,
      tripName: name,
      startName: input.route?.start?.name || null,
      endName: input.route?.end?.name || null,
      routeDistanceMeters: input.route?.distanceMeters ?? null,
      maxMembers,
      createdAt: now,
      expiresAt,
      status: "active",
    },
    [`userTrips/${uid}/${tripId}`]: {
      name,
      role: "organiser",
      joinCode: formattedCode,
      status: "active",
      rideStatus: "idle",
      startName: input.route?.start?.name || null,
      endName: input.route?.end?.name || null,
      joinedAt: now,
      expiresAt,
    },
    [`tripEvents/${tripId}/${eventId}`]: {
      type: "trip_created",
      actorUid: uid,
      createdAt: now,
      metadata: { tripName: name, actorName: profile.displayName },
    },
  });

  await cacheTripJoinCode(tripId, formattedCode);

  return {
    tripId,
    name,
    joinCode: formattedCode,
    status: "active",
    maxMembers,
    createdAt: now,
    expiresAt,
  };
}

export async function callSetTripRoute(
  tripId: string,
  route: TripRoute
): Promise<{ updated: boolean; route: TripRoute }> {
  if (USE_CLOUD_FUNCTIONS) {
    const { functions } = getFirebaseMobile();
    const fn = httpsCallable<{ tripId: string; route: TripRoute }, { updated: boolean; route: TripRoute }>(
      functions,
      "setTripRoute"
    );
    const res = await fn({ tripId, route });
    return res.data;
  }

  const uid = requireCurrentUid();
  const { db } = getFirebaseMobile();
  await update(ref(db), {
    [`trips/${tripId}/route`]: route,
    [`userTrips/${uid}/${tripId}/startName`]: route.start?.name || null,
    [`userTrips/${uid}/${tripId}/endName`]: route.end?.name || null,
  });
  return { updated: true, route };
}

export async function callUpdateRideStatus(
  tripId: string,
  action: "start" | "pause" | "resume"
): Promise<{ rideStatus: RideStatus; rideStartedAt: number | null; elapsedAccumulatedMs: number }> {
  if (USE_CLOUD_FUNCTIONS) {
    const { functions } = getFirebaseMobile();
    const fn = httpsCallable<
      { tripId: string; action: "start" | "pause" | "resume" },
      { rideStatus: RideStatus; rideStartedAt: number | null; elapsedAccumulatedMs: number }
    >(functions, "updateRideStatus");
    const res = await fn({ tripId, action });
    return res.data;
  }

  const uid = requireCurrentUid();
  const { db } = getFirebaseMobile();
  const snap = await get(ref(db, `trips/${tripId}`));
  if (!snap.exists()) throw new Error("Trip not found.");
  const trip = snap.val() as {
    createdBy: string;
    rideStatus?: RideStatus;
    rideStartedAt?: number | null;
    elapsedAccumulatedMs?: number;
  };
  if (trip.createdBy !== uid) throw new Error("Only the organiser can control ride status.");

  const now = Date.now();
  const baseElapsed = typeof trip.elapsedAccumulatedMs === "number" ? trip.elapsedAccumulatedMs : 0;
  let nextStatus: RideStatus = "started";
  let nextStartedAt: number | null = now;
  let nextElapsed = baseElapsed;

  if (action === "pause") {
    nextStatus = "paused";
    if (trip.rideStatus === "started" && trip.rideStartedAt) {
      nextElapsed = baseElapsed + Math.max(0, now - trip.rideStartedAt);
    }
    nextStartedAt = null;
  }

  await update(ref(db, `trips/${tripId}`), {
    rideStatus: nextStatus,
    rideStartedAt: nextStartedAt,
    elapsedAccumulatedMs: nextElapsed,
    rideUpdatedAt: now,
    rideUpdatedBy: uid,
  });

  return { rideStatus: nextStatus, rideStartedAt: nextStartedAt, elapsedAccumulatedMs: nextElapsed };
}

export async function callPreviewTripByCode(code: string): Promise<TripPreview> {
  if (USE_CLOUD_FUNCTIONS) {
    const { functions } = getFirebaseMobile();
    const fn = httpsCallable<{ code: string }, TripPreview>(functions, "previewTripByCode");
    const res = await fn({ code });
    return res.data;
  }

  const uid = requireCurrentUid();
  const { db } = getFirebaseMobile();
  const normalized = normalizeJoinCode(code);
  if (normalized.length !== 6) {
    throw new Error("Enter a valid 6-character join code.");
  }

  const codeHash = hashJoinCode(normalized);
  const codeSnap = await get(ref(db, `joinCodes/${codeHash}`));
  if (!codeSnap.exists()) {
    throw new Error("Join code not found. Double-check the code with your organiser.");
  }

  const codeData = codeSnap.val() as {
    tripId: string;
    tripName?: string;
    organiserName?: string;
    startName?: string | null;
    endName?: string | null;
    routeDistanceMeters?: number | null;
    maxMembers?: number;
    status: string;
    expiresAt: number;
  };

  const myTripSnap = await get(ref(db, `userTrips/${uid}/${codeData.tripId}`));
  const alreadyMember = myTripSnap.exists();
  const now = Date.now();
  const status =
    codeData.status !== "active" ? "ended" : codeData.expiresAt <= now ? "expired" : "active";

  return {
    tripId: codeData.tripId,
    name: codeData.tripName || "RideTogether Trip",
    organiserName: codeData.organiserName || "Organiser",
    status,
    startName: codeData.startName ?? null,
    endName: codeData.endName ?? null,
    routeDistanceMeters: codeData.routeDistanceMeters ?? null,
    memberCount: 1,
    maxMembers: codeData.maxMembers ?? DEFAULT_MAX_MEMBERS,
    isFull: false,
    expiresAt: codeData.expiresAt,
    alreadyMember,
  };
}

export async function callJoinTrip(
  code: string
): Promise<{ tripId: string; name: string; alreadyMember: boolean }> {
  if (USE_CLOUD_FUNCTIONS) {
    const { functions } = getFirebaseMobile();
    const fn = httpsCallable<
      { code: string },
      { tripId: string; name: string; alreadyMember: boolean }
    >(functions, "joinTrip");
    const res = await fn({ code });
    return res.data;
  }

  const uid = requireCurrentUid();
  const { db } = getFirebaseMobile();
  const normalized = normalizeJoinCode(code);
  if (normalized.length !== 6) {
    throw new Error("Enter a valid 6-character join code.");
  }

  const codeHash = hashJoinCode(normalized);
  const codeSnap = await get(ref(db, `joinCodes/${codeHash}`));
  if (!codeSnap.exists()) {
    throw new Error("Join code not found. Double-check the code with your organiser.");
  }

  const codeData = codeSnap.val() as {
    tripId: string;
    tripName?: string;
    startName?: string | null;
    endName?: string | null;
    status: string;
    expiresAt: number;
    createdBy: string;
  };
  const now = Date.now();
  if (codeData.status !== "active") {
    throw new Error("This trip has already ended and cannot be joined.");
  }
  if (codeData.expiresAt <= now) {
    throw new Error("This join code has expired.");
  }

  const tripId = codeData.tripId;
  const formattedCode = formatJoinCode(normalized);
  const profile = await loadMyProfileSnapshot(uid);

  // Add self membership first (proving knowledge of exact joinCodeHash per database.rules.json)
  await set(ref(db, `tripMembers/${tripId}/${uid}`), {
    role: codeData.createdBy === uid ? "organiser" : "rider",
    displayName: profile.displayName,
    bikeLabel: profile.bikeLabel,
    avatarColor: profile.avatarColor,
    joinedAt: now,
    updatedAt: serverTimestamp(),
    sharingEnabled: false,
    membershipStatus: "active",
    leftAt: null,
    joinCodeHash: codeHash,
  });

  await cacheTripJoinCode(tripId, formattedCode);

  // Read full trip now that we are an active member
  const tripSnap = await get(ref(db, `trips/${tripId}`));
  const trip = tripSnap.val() as { name?: string; rideStatus?: RideStatus; memberCount?: number } | null;
  const tripName = trip?.name || codeData.tripName || "RideTogether Trip";

  const eventId = push(ref(db, `tripEvents/${tripId}`)).key!;
  await update(ref(db), {
    [`trips/${tripId}/memberCount`]: Math.min(50, (trip?.memberCount ?? 1) + 1),
    [`userTrips/${uid}/${tripId}`]: {
      name: tripName,
      role: codeData.createdBy === uid ? "organiser" : "rider",
      joinCode: formattedCode,
      status: "active",
      rideStatus: trip?.rideStatus || "idle",
      startName: codeData.startName ?? null,
      endName: codeData.endName ?? null,
      joinedAt: now,
      expiresAt: codeData.expiresAt,
    },
    [`tripEvents/${tripId}/${eventId}`]: {
      type: "member_joined",
      actorUid: uid,
      createdAt: now,
      metadata: { actorName: profile.displayName },
    },
  });

  return { tripId, name: tripName, alreadyMember: false };
}

export async function callLeaveTrip(tripId: string): Promise<{ left: boolean }> {
  if (USE_CLOUD_FUNCTIONS) {
    const { functions } = getFirebaseMobile();
    const fn = httpsCallable<{ tripId: string }, { left: boolean }>(functions, "leaveTrip");
    const res = await fn({ tripId });
    return res.data;
  }

  const uid = requireCurrentUid();
  const { db } = getFirebaseMobile();
  const now = Date.now();

  await remove(ref(db, `tripLocations/${tripId}/${uid}`)).catch(() => undefined);
  await update(ref(db, `tripMembers/${tripId}/${uid}`), {
    membershipStatus: "left",
    sharingEnabled: false,
    leftAt: now,
    updatedAt: now,
  });
  await remove(ref(db, `userTrips/${uid}/${tripId}`));
  return { left: true };
}

export async function callEndTrip(
  tripId: string
): Promise<{ ended: boolean; alreadyEnded: boolean }> {
  if (USE_CLOUD_FUNCTIONS) {
    const { functions } = getFirebaseMobile();
    const fn = httpsCallable<{ tripId: string }, { ended: boolean; alreadyEnded: boolean }>(
      functions,
      "endTrip"
    );
    const res = await fn({ tripId });
    return res.data;
  }

  const uid = requireCurrentUid();
  const { db } = getFirebaseMobile();
  const tripSnap = await get(ref(db, `trips/${tripId}`));
  if (!tripSnap.exists()) throw new Error("Trip not found.");
  const trip = tripSnap.val() as {
    createdBy: string;
    status: string;
    joinCodeHash?: string;
  };
  if (trip.createdBy !== uid) throw new Error("Only the organiser can end this trip.");
  if (trip.status === "ended") return { ended: true, alreadyEnded: true };

  const now = Date.now();
  const membersSnap = await get(ref(db, `tripMembers/${tripId}`)).catch(() => null);
  const members = (membersSnap?.val() || {}) as Record<string, unknown>;

  // 1. Update trip status first (organiser-only rule)
  await update(ref(db, `trips/${tripId}`), {
    status: "ended",
    rideStatus: "finished",
    rideStartedAt: null,
    endedAt: now,
  });

  // 2. Update organiser's userTrips index
  await update(ref(db, `userTrips/${uid}/${tripId}`), {
    status: "ended",
    rideStatus: "finished",
  }).catch(() => undefined);

  // 3. Turn off sharing for every joined member & clear each member's location pin safely
  await Promise.all(
    Object.keys(members).map(async (mUid) => {
      await update(ref(db, `tripMembers/${tripId}/${mUid}`), {
        sharingEnabled: false,
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);
      await remove(ref(db, `tripLocations/${tripId}/${mUid}`)).catch(() => undefined);
    })
  );

  // 4. Mark joinCode as ended (only if it exists and belongs to this organiser)
  if (trip.joinCodeHash) {
    const codeSnap = await get(ref(db, `joinCodes/${trip.joinCodeHash}`)).catch(() => null);
    if (codeSnap?.exists()) {
      await update(ref(db, `joinCodes/${trip.joinCodeHash}`), {
        status: "ended",
      }).catch(() => undefined);
    }
  }

  return { ended: true, alreadyEnded: false };
}

export async function callDeleteAccountData(): Promise<{ deleted: boolean }> {
  if (USE_CLOUD_FUNCTIONS) {
    const { functions } = getFirebaseMobile();
    const fn = httpsCallable<void, { deleted: boolean }>(functions, "deleteAccountData");
    const res = await fn();
    return res.data;
  }

  const uid = requireCurrentUid();
  const { db } = getFirebaseMobile();
  await remove(ref(db, `users/${uid}`)).catch(() => undefined);
  await remove(ref(db, `userTrips/${uid}`)).catch(() => undefined);
  return { deleted: true };
}

export async function fetchUserProfile(uid: string): Promise<UserProfile | null> {
  const { db } = getFirebaseMobile();
  const snap = await get(ref(db, `users/${uid}`));
  if (!snap.exists()) return null;
  const val = snap.val() as Omit<UserProfile, "uid">;
  return {
    uid,
    displayName: val.displayName,
    bikeLabel: val.bikeLabel ?? null,
    avatarColor: val.avatarColor || "#1F6344",
    createdAt: val.createdAt,
    updatedAt: val.updatedAt || val.createdAt,
  };
}

export async function saveUserProfile(
  uid: string,
  profile: { displayName: string; bikeLabel: string | null; avatarColor: string; createdAt?: number }
): Promise<void> {
  const { db } = getFirebaseMobile();
  const existing = await get(ref(db, `users/${uid}/createdAt`));
  const createdAt = existing.exists() ? (existing.val() as number) : profile.createdAt || Date.now();
  await set(ref(db, `users/${uid}`), {
    displayName: profile.displayName.trim(),
    bikeLabel: profile.bikeLabel?.trim() || null,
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
  const { db } = getFirebaseMobile();
  const tripsRef = ref(db, `userTrips/${uid}`);
  const handler = onValue(
    tripsRef,
    (snap) => {
      const raw = (snap.val() || {}) as Record<string, Omit<UserTripSummary, "tripId">>;
      const list = Object.entries(raw)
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
    onError: (err: Error) => void;
  }
): () => void {
  const { db } = getFirebaseMobile();
  const tripRef = ref(db, `trips/${tripId}`);
  const membersRef = ref(db, `tripMembers/${tripId}`);
  const locationsRef = ref(db, `tripLocations/${tripId}`);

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
        joinCode: val.joinCode ?? null,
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
          avatarColor: data.avatarColor || "#1F6344",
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

  return () => {
    off(tripRef, "value", tripCb);
    off(membersRef, "value", membersCb);
    off(locationsRef, "value", locationsCb);
  };
}

export async function setMySharingEnabled(
  tripId: string,
  uid: string,
  enabled: boolean
): Promise<void> {
  const { db } = getFirebaseMobile();
  await update(ref(db, `tripMembers/${tripId}/${uid}`), {
    sharingEnabled: enabled,
    updatedAt: serverTimestamp(),
  });
  if (!enabled) {
    await remove(ref(db, `tripLocations/${tripId}/${uid}`));
  }
}

export async function publishMyLocation(
  tripId: string,
  uid: string,
  input: {
    latitude: number;
    longitude: number;
    accuracyMeters: number;
    speedMps: number | null;
    headingDegrees: number | null;
    recordedAt: number;
  }
): Promise<void> {
  const { db } = getFirebaseMobile();
  const isStopped =
    input.speedMps !== null && input.speedMps <= LOCATION_THRESHOLDS.STOPPED_SPEED_MPS;

  await set(ref(db, `tripLocations/${tripId}/${uid}`), {
    latitude: input.latitude,
    longitude: input.longitude,
    accuracyMeters: input.accuracyMeters,
    speedMps: input.speedMps,
    headingDegrees: input.headingDegrees,
    recordedAt: input.recordedAt,
    serverReceivedAt: serverTimestamp(),
    status: isStopped ? "stopped" : "current",
    isSimulated: false,
  });
}

export async function clearMyLocation(tripId: string, uid: string): Promise<void> {
  const { db } = getFirebaseMobile();
  await remove(ref(db, `tripLocations/${tripId}/${uid}`));
}

export async function pauseSharingAcrossAllTrips(uid: string, tripIds: string[]): Promise<void> {
  await Promise.all(
    tripIds.map((id) => setMySharingEnabled(id, uid, false).catch(() => undefined))
  );
}
