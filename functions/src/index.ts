import * as admin from "firebase-admin";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";
import {
  DEFAULT_MAX_MEMBERS,
  DEFAULT_TRIP_DURATION_MS,
  ENDED_TRIP_RETENTION_MS,
  JOIN_RATE_LIMIT_MAX_ATTEMPTS,
  JOIN_RATE_LIMIT_WINDOW_MS,
  MAX_TRIP_DURATION_MS,
  buildMemberDeactivation,
  generateJoinCode,
  hashJoinCode,
  isValidJoinCodeFormat,
  normalizeJoinCode,
  pickAvatarColor,
  sanitizeBikeLabel,
  sanitizeDisplayName,
} from "./helpers";

if (!admin.apps.length) {
  const emulatorHost = process.env.FIREBASE_DATABASE_EMULATOR_HOST;
  const projectId =
    process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT || "ridetogether-demo";
  const databaseURL = emulatorHost
    ? `http://${emulatorHost}/?ns=${projectId}-default-rtdb`
    : undefined;
  admin.initializeApp(databaseURL ? { databaseURL } : undefined);
}

const db = admin.database();

interface RawRoutePoint {
  name?: unknown;
  latitude?: unknown;
  longitude?: unknown;
}

interface ValidatedRoute {
  start: { name: string; latitude: number; longitude: number } | null;
  end: { name: string; latitude: number; longitude: number } | null;
  distanceMeters: number | null;
  durationSeconds: number | null;
  polyline: Array<[number, number]>;
}

function validateRoutePoint(raw: unknown): { name: string; latitude: number; longitude: number } | null {
  if (!raw || typeof raw !== "object") return null;
  const p = raw as RawRoutePoint;
  const lat = Number(p.latitude);
  const lng = Number(p.longitude);
  const name = typeof p.name === "string" ? p.name.trim().replace(/\s+/g, " ").slice(0, 80) : "";
  if (
    !Number.isFinite(lat) ||
    lat < -90 ||
    lat > 90 ||
    !Number.isFinite(lng) ||
    lng < -180 ||
    lng > 180 ||
    name.length === 0
  ) {
    throw new HttpsError("invalid-argument", "Route location must include a valid name and coordinates.");
  }
  return { name, latitude: Number(lat.toFixed(6)), longitude: Number(lng.toFixed(6)) };
}

function validateRouteInput(raw: unknown): ValidatedRoute | null {
  if (!raw || typeof raw !== "object") return null;
  const input = raw as {
    start?: unknown;
    end?: unknown;
    distanceMeters?: unknown;
    durationSeconds?: unknown;
    polyline?: unknown;
  };
  const start = validateRoutePoint(input.start);
  const end = validateRoutePoint(input.end);
  if (!start && !end) return null;

  const distNum =
    typeof input.distanceMeters === "number" && Number.isFinite(input.distanceMeters)
      ? Math.max(0, Math.min(Math.round(input.distanceMeters), 20_000_000))
      : null;
  const durNum =
    typeof input.durationSeconds === "number" && Number.isFinite(input.durationSeconds)
      ? Math.max(0, Math.min(Math.round(input.durationSeconds), 1_000_000))
      : null;

  const polyline: Array<[number, number]> = [];
  if (Array.isArray(input.polyline)) {
    const capped = input.polyline.slice(0, 120);
    for (const pair of capped) {
      if (
        Array.isArray(pair) &&
        pair.length >= 2 &&
        typeof pair[0] === "number" &&
        typeof pair[1] === "number" &&
        Number.isFinite(pair[0]) &&
        Number.isFinite(pair[1]) &&
        pair[0] >= -90 &&
        pair[0] <= 90 &&
        pair[1] >= -180 &&
        pair[1] <= 180
      ) {
        polyline.push([Number(pair[0].toFixed(5)), Number(pair[1].toFixed(5))]);
      }
    }
  }
  if (polyline.length === 0 && start && end) {
    polyline.push([start.latitude, start.longitude], [end.latitude, end.longitude]);
  }

  return {
    start,
    end,
    distanceMeters: distNum,
    durationSeconds: durNum,
    polyline,
  };
}

function requireAuth(auth: { uid: string } | undefined): string {
  if (!auth?.uid) {
    throw new HttpsError("unauthenticated", "You must be signed in to perform this action.");
  }
  return auth.uid;
}

async function checkJoinRateLimit(uid: string): Promise<void> {
  const ref = db.ref(`rateLimits/${uid}/joinAttempts`);
  const now = Date.now();
  const result = await ref.transaction((current: { count?: number; windowStart?: number } | null) => {
    if (!current || !current.windowStart || now - current.windowStart > JOIN_RATE_LIMIT_WINDOW_MS) {
      return { count: 1, windowStart: now };
    }
    return { count: (current.count ?? 0) + 1, windowStart: current.windowStart };
  });

  const val = result.snapshot.val() as { count: number } | null;
  if (val && val.count > JOIN_RATE_LIMIT_MAX_ATTEMPTS) {
    throw new HttpsError(
      "resource-exhausted",
      "Too many join attempts. Please wait a minute and try again."
    );
  }
}

async function loadUserSnapshot(uid: string): Promise<{
  displayName: string;
  bikeLabel: string | null;
  avatarColor: string;
}> {
  const userSnap = await db.ref(`users/${uid}`).get();
  const data = userSnap.val() as {
    displayName?: string;
    bikeLabel?: string | null;
    avatarColor?: string | null;
  } | null;

  return {
    displayName: sanitizeDisplayName(data?.displayName || "Rider"),
    bikeLabel: sanitizeBikeLabel(data?.bikeLabel),
    avatarColor: data?.avatarColor || pickAvatarColor(uid),
  };
}

/**
 * Trusted trip creation: generates a random join code, stores only its SHA-256 hash,
 * saves optional Start/End route, initializes rideStatus='idle', and sets sharingEnabled=false.
 */
export const createTrip = onCall(async (request) => {
  const uid = requireAuth(request.auth);
  const input = (request.data || {}) as {
    name?: string;
    expiresAt?: number | null;
    maxMembers?: number;
    route?: unknown;
  };

  const name = typeof input.name === "string" ? input.name.trim().replace(/\s+/g, " ") : "";
  if (name.length < 3 || name.length > 80) {
    throw new HttpsError("invalid-argument", "Trip name must be between 3 and 80 characters.");
  }

  const now = Date.now();
  let expiresAt = now + DEFAULT_TRIP_DURATION_MS;
  if (typeof input.expiresAt === "number" && Number.isFinite(input.expiresAt)) {
    if (input.expiresAt <= now + 5 * 60 * 1000) {
      throw new HttpsError("invalid-argument", "End time must be at least 5 minutes in the future.");
    }
    if (input.expiresAt > now + MAX_TRIP_DURATION_MS) {
      throw new HttpsError("invalid-argument", "Trip duration cannot exceed 7 days.");
    }
    expiresAt = Math.floor(input.expiresAt);
  }

  const rawMax = typeof input.maxMembers === "number" ? Math.floor(input.maxMembers) : DEFAULT_MAX_MEMBERS;
  const maxMembers = Math.min(Math.max(rawMax, 2), 50);
  const validatedRoute = validateRouteInput(input.route);

  let joinCode = "";
  let joinCodeHash = "";
  for (let attempt = 0; attempt < 5; attempt++) {
    const candidate = generateJoinCode();
    const candidateHash = hashJoinCode(candidate);
    const existing = await db.ref(`joinCodes/${candidateHash}`).get();
    if (!existing.exists()) {
      joinCode = candidate;
      joinCodeHash = candidateHash;
      break;
    }
  }

  if (!joinCode) {
    throw new HttpsError("internal", "Could not allocate a unique join code. Please try again.");
  }

  const tripRef = db.ref("trips").push();
  const tripId = tripRef.key!;
  const eventRef = db.ref(`tripEvents/${tripId}`).push();
  const profile = await loadUserSnapshot(uid);

  const updates: Record<string, unknown> = {
    [`trips/${tripId}`]: {
      name,
      createdBy: uid,
      joinCodeHash,
      status: "active",
      rideStatus: "idle",
      rideStartedAt: null,
      elapsedAccumulatedMs: 0,
      rideUpdatedAt: now,
      rideUpdatedBy: null,
      route: validatedRoute,
      maxMembers,
      memberCount: 1,
      createdAt: now,
      endedAt: null,
      expiresAt,
    },
    [`joinCodes/${joinCodeHash}`]: {
      tripId,
      createdAt: now,
      expiresAt,
      status: "active",
    },
    [`tripMembers/${tripId}/${uid}`]: {
      role: "organiser",
      displayName: profile.displayName,
      bikeLabel: profile.bikeLabel,
      avatarColor: profile.avatarColor,
      joinedAt: now,
      updatedAt: now,
      sharingEnabled: false,
      membershipStatus: "active",
      leftAt: null,
    },
    [`userTrips/${uid}/${tripId}`]: {
      name,
      role: "organiser",
      status: "active",
      rideStatus: "idle",
      startName: validatedRoute?.start?.name || null,
      endName: validatedRoute?.end?.name || null,
      joinedAt: now,
      expiresAt,
    },
    [`tripEvents/${tripId}/${eventRef.key}`]: {
      type: "trip_created",
      actorUid: uid,
      createdAt: now,
      metadata: {
        tripName: name,
        actorName: profile.displayName,
        startName: validatedRoute?.start?.name || "",
        endName: validatedRoute?.end?.name || "",
      },
    },
  };

  await db.ref().update(updates);

  return {
    tripId,
    name,
    joinCode,
    status: "active",
    maxMembers,
    createdAt: now,
    expiresAt,
  };
});

/**
 * Organiser-only: add or update the trip's Start and End locations + road polyline.
 * Immediately syncs across all connected riders and future joiners.
 */
export const setTripRoute = onCall(async (request) => {
  const uid = requireAuth(request.auth);
  const tripId = typeof request.data?.tripId === "string" ? request.data.tripId.trim() : "";
  if (!tripId) {
    throw new HttpsError("invalid-argument", "tripId is required.");
  }

  const tripSnap = await db.ref(`trips/${tripId}`).get();
  if (!tripSnap.exists()) {
    throw new HttpsError("not-found", "Trip not found.");
  }
  const trip = tripSnap.val() as { createdBy: string; status: string };
  if (trip.createdBy !== uid) {
    throw new HttpsError("permission-denied", "Only the trip organiser can edit the route.");
  }
  if (trip.status !== "active") {
    throw new HttpsError("failed-precondition", "Cannot update the route of an ended trip.");
  }

  const validatedRoute = validateRouteInput(request.data?.route);
  if (!validatedRoute) {
    throw new HttpsError("invalid-argument", "Provide a valid start and/or end location.");
  }

  const now = Date.now();
  const profile = await loadUserSnapshot(uid);
  const membersSnap = await db.ref(`tripMembers/${tripId}`).get();
  const members = (membersSnap.val() || {}) as Record<string, unknown>;
  const eventRef = db.ref(`tripEvents/${tripId}`).push();

  const updates: Record<string, unknown> = {
    [`trips/${tripId}/route`]: validatedRoute,
    [`tripEvents/${tripId}/${eventRef.key}`]: {
      type: "route_updated",
      actorUid: uid,
      createdAt: now,
      metadata: {
        actorName: profile.displayName,
        startName: validatedRoute.start?.name || "",
        endName: validatedRoute.end?.name || "",
      },
    },
  };

  for (const memberUid of Object.keys(members)) {
    updates[`userTrips/${memberUid}/${tripId}/startName`] = validatedRoute.start?.name || null;
    updates[`userTrips/${memberUid}/${tripId}/endName`] = validatedRoute.end?.name || null;
  }

  await db.ref().update(updates);
  return { updated: true, route: validatedRoute };
});

/**
 * Organiser-only: Start, Pause, or Resume the live group ride.
 * Synced in real time to ALL currently connected riders and any rider who joins afterward.
 */
export const updateRideStatus = onCall(async (request) => {
  const uid = requireAuth(request.auth);
  const tripId = typeof request.data?.tripId === "string" ? request.data.tripId.trim() : "";
  const action = typeof request.data?.action === "string" ? request.data.action : "";

  if (!tripId || !["start", "pause", "resume"].includes(action)) {
    throw new HttpsError("invalid-argument", "Provide tripId and action (start | pause | resume).");
  }

  const tripSnap = await db.ref(`trips/${tripId}`).get();
  if (!tripSnap.exists()) {
    throw new HttpsError("not-found", "Trip not found.");
  }

  const trip = tripSnap.val() as {
    createdBy: string;
    status: string;
    rideStatus?: string;
    rideStartedAt?: number | null;
    elapsedAccumulatedMs?: number;
  };

  if (trip.createdBy !== uid) {
    throw new HttpsError("permission-denied", "Only the trip organiser can control ride start/pause.");
  }
  if (trip.status !== "active") {
    throw new HttpsError("failed-precondition", "This trip has already ended.");
  }

  const now = Date.now();
  const currentElapsed = typeof trip.elapsedAccumulatedMs === "number" ? trip.elapsedAccumulatedMs : 0;
  let nextStatus: "started" | "paused" = "started";
  let nextStartedAt: number | null = trip.rideStartedAt ?? null;
  let nextElapsed = currentElapsed;
  let eventType: "ride_started" | "ride_paused" | "ride_resumed" = "ride_started";

  if (action === "start") {
    if (trip.rideStatus === "started") {
      return {
        rideStatus: "started",
        rideStartedAt: trip.rideStartedAt ?? now,
        elapsedAccumulatedMs: currentElapsed,
      };
    }
    nextStatus = "started";
    nextStartedAt = now;
    nextElapsed = currentElapsed;
    eventType = trip.rideStatus === "paused" ? "ride_resumed" : "ride_started";
  } else if (action === "pause") {
    if (trip.rideStatus === "started" && trip.rideStartedAt) {
      nextElapsed = currentElapsed + Math.max(0, now - trip.rideStartedAt);
    }
    nextStatus = "paused";
    nextStartedAt = null;
    eventType = "ride_paused";
  } else if (action === "resume") {
    nextStatus = "started";
    nextStartedAt = now;
    eventType = "ride_resumed";
  }

  const profile = await loadUserSnapshot(uid);
  const membersSnap = await db.ref(`tripMembers/${tripId}`).get();
  const members = (membersSnap.val() || {}) as Record<string, unknown>;
  const eventRef = db.ref(`tripEvents/${tripId}`).push();

  const updates: Record<string, unknown> = {
    [`trips/${tripId}/rideStatus`]: nextStatus,
    [`trips/${tripId}/rideStartedAt`]: nextStartedAt,
    [`trips/${tripId}/elapsedAccumulatedMs`]: nextElapsed,
    [`trips/${tripId}/rideUpdatedAt`]: now,
    [`trips/${tripId}/rideUpdatedBy`]: uid,
    [`tripEvents/${tripId}/${eventRef.key}`]: {
      type: eventType,
      actorUid: uid,
      createdAt: now,
      metadata: {
        actorName: profile.displayName,
      },
    },
  };

  for (const memberUid of Object.keys(members)) {
    updates[`userTrips/${memberUid}/${tripId}/rideStatus`] = nextStatus;
  }

  await db.ref().update(updates);

  return {
    rideStatus: nextStatus,
    rideStartedAt: nextStartedAt,
    elapsedAccumulatedMs: nextElapsed,
  };
});

/**
 * One-tap safe coordination message for active members ("Please stop at the next safe place").
 * Never pretends to be emergency/SOS dispatch.
 */
export const sendStopRequest = onCall(async (request) => {
  const uid = requireAuth(request.auth);
  const tripId = typeof request.data?.tripId === "string" ? request.data.tripId.trim() : "";
  if (!tripId) {
    throw new HttpsError("invalid-argument", "tripId is required.");
  }

  const memberSnap = await db.ref(`tripMembers/${tripId}/${uid}`).get();
  const member = memberSnap.val() as { membershipStatus?: string; displayName?: string } | null;
  if (!member || member.membershipStatus !== "active") {
    throw new HttpsError("permission-denied", "Only active trip members can send a stop request.");
  }

  const tripSnap = await db.ref(`trips/${tripId}/status`).get();
  if (tripSnap.val() !== "active") {
    throw new HttpsError("failed-precondition", "This trip has already ended.");
  }

  const now = Date.now();
  const eventRef = db.ref(`tripEvents/${tripId}`).push();
  await eventRef.set({
    type: "stop_requested",
    actorUid: uid,
    createdAt: now,
    metadata: {
      actorName: member.displayName || "Rider",
      message: "Please stop at the next safe place.",
    },
  });

  return { sent: true };
});

/**
 * Preview trip details for a join code BEFORE accepting membership (consent first).
 */
export const previewTripByCode = onCall(async (request) => {
  const uid = requireAuth(request.auth);
  await checkJoinRateLimit(uid);

  const rawCode = typeof request.data?.code === "string" ? request.data.code : "";
  const normalized = normalizeJoinCode(rawCode);
  if (!isValidJoinCodeFormat(normalized)) {
    throw new HttpsError("invalid-argument", "Enter a valid 6-character join code.");
  }

  const codeHash = hashJoinCode(normalized);
  const codeSnap = await db.ref(`joinCodes/${codeHash}`).get();
  if (!codeSnap.exists()) {
    throw new HttpsError("not-found", "Join code not found. Double-check the code with your organiser.");
  }

  const codeData = codeSnap.val() as { tripId: string; status: string; expiresAt: number };
  const tripSnap = await db.ref(`trips/${codeData.tripId}`).get();
  if (!tripSnap.exists()) {
    throw new HttpsError("not-found", "This trip is no longer available.");
  }

  const trip = tripSnap.val() as {
    name: string;
    createdBy: string;
    status: string;
    rideStatus?: string;
    route?: { start?: { name?: string }; end?: { name?: string }; distanceMeters?: number | null } | null;
    maxMembers: number;
    memberCount: number;
    expiresAt: number;
  };
  const now = Date.now();
  const isExpired = trip.expiresAt <= now;
  const isEnded = trip.status !== "active";
  const isFull = trip.memberCount >= trip.maxMembers;

  const existingMemberSnap = await db.ref(`tripMembers/${codeData.tripId}/${uid}`).get();
  const alreadyMember =
    existingMemberSnap.exists() &&
    (existingMemberSnap.val() as { membershipStatus?: string }).membershipStatus === "active";

  const organiserSnap = await db.ref(`tripMembers/${codeData.tripId}/${trip.createdBy}/displayName`).get();
  const organiserName = (organiserSnap.val() as string | null) || "Organiser";

  return {
    tripId: codeData.tripId,
    name: trip.name,
    organiserName,
    status: isEnded ? "ended" : isExpired ? "expired" : "active",
    rideStatus: trip.rideStatus || "idle",
    startName: trip.route?.start?.name || null,
    endName: trip.route?.end?.name || null,
    routeDistanceMeters: trip.route?.distanceMeters ?? null,
    memberCount: trip.memberCount,
    maxMembers: trip.maxMembers,
    isFull,
    expiresAt: trip.expiresAt,
    alreadyMember,
  };
});

/**
 * Join an active, non-expired, non-full trip using a validated join code.
 */
export const joinTrip = onCall(async (request) => {
  const uid = requireAuth(request.auth);
  await checkJoinRateLimit(uid);

  const rawCode = typeof request.data?.code === "string" ? request.data.code : "";
  const normalized = normalizeJoinCode(rawCode);
  if (!isValidJoinCodeFormat(normalized)) {
    throw new HttpsError("invalid-argument", "Enter a valid 6-character join code.");
  }

  const codeHash = hashJoinCode(normalized);
  const codeSnap = await db.ref(`joinCodes/${codeHash}`).get();
  if (!codeSnap.exists()) {
    throw new HttpsError("not-found", "Join code not found. Double-check the code with your organiser.");
  }

  const { tripId } = codeSnap.val() as { tripId: string };
  const tripSnap = await db.ref(`trips/${tripId}`).get();
  if (!tripSnap.exists()) {
    throw new HttpsError("not-found", "This trip no longer exists.");
  }

  const trip = tripSnap.val() as {
    name: string;
    status: string;
    rideStatus?: string;
    route?: { start?: { name?: string }; end?: { name?: string } } | null;
    maxMembers: number;
    memberCount: number;
    expiresAt: number;
    createdBy: string;
  };
  const now = Date.now();

  if (trip.status !== "active") {
    throw new HttpsError("failed-precondition", "This trip has already ended and cannot be joined.");
  }
  if (trip.expiresAt <= now) {
    throw new HttpsError("failed-precondition", "This join code has expired.");
  }

  const memberRef = db.ref(`tripMembers/${tripId}/${uid}`);
  const existingMemberSnap = await memberRef.get();
  const existingMember = existingMemberSnap.val() as {
    membershipStatus?: string;
    role?: string;
  } | null;

  if (existingMember?.membershipStatus === "active") {
    return { tripId, name: trip.name, alreadyMember: true };
  }

  const countResult = await db.ref(`trips/${tripId}/memberCount`).transaction((current: number | null) => {
    const val = current ?? 0;
    if (val >= trip.maxMembers) {
      return undefined;
    }
    return val + 1;
  });

  if (!countResult.committed) {
    throw new HttpsError("resource-exhausted", "This trip is full and cannot accept more riders.");
  }

  const profile = await loadUserSnapshot(uid);
  const role = existingMember?.role === "organiser" || trip.createdBy === uid ? "organiser" : "rider";
  const eventRef = db.ref(`tripEvents/${tripId}`).push();

  const updates: Record<string, unknown> = {
    [`tripMembers/${tripId}/${uid}`]: {
      role,
      displayName: profile.displayName,
      bikeLabel: profile.bikeLabel,
      avatarColor: profile.avatarColor,
      joinedAt: now,
      updatedAt: now,
      sharingEnabled: false,
      membershipStatus: "active",
      leftAt: null,
    },
    [`userTrips/${uid}/${tripId}`]: {
      name: trip.name,
      role,
      status: "active",
      rideStatus: trip.rideStatus || "idle",
      startName: trip.route?.start?.name || null,
      endName: trip.route?.end?.name || null,
      joinedAt: now,
      expiresAt: trip.expiresAt,
    },
    [`tripEvents/${tripId}/${eventRef.key}`]: {
      type: "member_joined",
      actorUid: uid,
      createdAt: now,
      metadata: {
        actorName: profile.displayName,
      },
    },
  };

  await db.ref().update(updates);

  return { tripId, name: trip.name, alreadyMember: false };
});

async function deactivateTripMember(
  tripId: string,
  uid: string,
  now: number,
  anonymize = false
): Promise<{ exists: boolean; wasActive: boolean; displayName: string }> {
  const memberRef = db.ref(`tripMembers/${tripId}/${uid}`);
  const initialSnapshot = (await memberRef.get()).val() as Record<string, unknown> | null;
  if (!initialSnapshot) {
    return { exists: false, wasActive: false, displayName: anonymize ? "Deleted rider" : "Rider" };
  }
  if (initialSnapshot.membershipStatus !== "active") {
    return {
      exists: true,
      wasActive: false,
      displayName: typeof initialSnapshot.displayName === "string" ? initialSnapshot.displayName : "Rider",
    };
  }

  let useInitialSnapshot = true;
  const result = await memberRef.transaction(
    (current: Record<string, unknown> | null) => {
      const fallback = useInitialSnapshot ? initialSnapshot : null;
      useInitialSnapshot = false;
      return buildMemberDeactivation(current, fallback, now, anonymize);
    }
  );
  const member = (result.snapshot.val() || initialSnapshot) as { displayName?: string };
  return {
    exists: true,
    wasActive: result.committed,
    displayName: member?.displayName || (anonymize ? "Deleted rider" : "Rider"),
  };
}

/**
 * Leave a trip: revokes active membership, turns off sharing, deletes live location record.
 */
export const leaveTrip = onCall(async (request) => {
  const uid = requireAuth(request.auth);
  const tripId = typeof request.data?.tripId === "string" ? request.data.tripId.trim() : "";
  if (!tripId) {
    throw new HttpsError("invalid-argument", "tripId is required.");
  }

  const now = Date.now();
  const deactivation = await deactivateTripMember(tripId, uid, now);
  if (!deactivation.exists) {
    throw new HttpsError("not-found", "You are not a member of this trip.");
  }

  const updates: Record<string, unknown> = {
    [`tripLocations/${tripId}/${uid}`]: null,
    [`userTrips/${uid}/${tripId}`]: null,
  };
  if (deactivation.wasActive) {
    const eventRef = db.ref(`tripEvents/${tripId}`).push();
    updates[`tripEvents/${tripId}/${eventRef.key}`] = {
      type: "member_left",
      actorUid: uid,
      createdAt: now,
      metadata: { actorName: deactivation.displayName },
    };
  }

  await db.ref().update(updates);
  if (deactivation.wasActive) {
    await db.ref(`trips/${tripId}/memberCount`).transaction((current: number | null) => {
      return Math.max(0, (current ?? 1) - 1);
    });
  }

  return { left: true };
});

/**
 * Organiser-only action to end a trip.
 */
export const endTrip = onCall(async (request) => {
  const uid = requireAuth(request.auth);
  const tripId = typeof request.data?.tripId === "string" ? request.data.tripId.trim() : "";
  if (!tripId) {
    throw new HttpsError("invalid-argument", "tripId is required.");
  }

  const tripSnap = await db.ref(`trips/${tripId}`).get();
  if (!tripSnap.exists()) {
    throw new HttpsError("not-found", "Trip not found.");
  }

  const trip = tripSnap.val() as {
    createdBy: string;
    status: string;
    rideStatus?: string;
    rideStartedAt?: number | null;
    elapsedAccumulatedMs?: number;
    joinCodeHash: string;
  };

  if (trip.createdBy !== uid) {
    throw new HttpsError("permission-denied", "Only the trip organiser can end this trip.");
  }

  if (trip.status === "ended") {
    return { ended: true, alreadyEnded: true };
  }

  const now = Date.now();
  const baseElapsed = typeof trip.elapsedAccumulatedMs === "number" ? trip.elapsedAccumulatedMs : 0;
  const finalElapsed =
    trip.rideStatus === "started" && trip.rideStartedAt
      ? baseElapsed + Math.max(0, now - trip.rideStartedAt)
      : baseElapsed;

  const membersSnap = await db.ref(`tripMembers/${tripId}`).get();
  const members = (membersSnap.val() || {}) as Record<string, { displayName?: string }>;
  const eventRef = db.ref(`tripEvents/${tripId}`).push();

  const updates: Record<string, unknown> = {
    [`trips/${tripId}/status`]: "ended",
    [`trips/${tripId}/rideStatus`]: "finished",
    [`trips/${tripId}/rideStartedAt`]: null,
    [`trips/${tripId}/elapsedAccumulatedMs`]: finalElapsed,
    [`trips/${tripId}/endedAt`]: now,
    [`joinCodes/${trip.joinCodeHash}/status`]: "ended",
    [`tripLocations/${tripId}`]: null,
    [`tripEvents/${tripId}/${eventRef.key}`]: {
      type: "trip_ended",
      actorUid: uid,
      createdAt: now,
      metadata: {
        actorName: members[uid]?.displayName || "Organiser",
      },
    },
  };

  for (const memberUid of Object.keys(members)) {
    updates[`tripMembers/${tripId}/${memberUid}/sharingEnabled`] = false;
    updates[`tripMembers/${tripId}/${memberUid}/updatedAt`] = now;
    updates[`userTrips/${memberUid}/${tripId}/status`] = "ended";
    updates[`userTrips/${memberUid}/${tripId}/rideStatus`] = "finished";
  }

  await db.ref().update(updates);

  return { ended: true, alreadyEnded: false };
});

/**
 * Deletes the authenticated user's profile, active locations, and removes them from trips.
 */
export const deleteAccountData = onCall(async (request) => {
  const uid = requireAuth(request.auth);
  const now = Date.now();

  const userTripsSnap = await db.ref(`userTrips/${uid}`).get();
  const userTrips = (userTripsSnap.val() || {}) as Record<string, unknown>;
  const updates: Record<string, unknown> = {
    [`users/${uid}`]: null,
    [`userTrips/${uid}`]: null,
    [`rateLimits/${uid}`]: null,
  };
  const releasedTripIds: string[] = [];

  for (const tripId of Object.keys(userTrips)) {
    const deactivation = await deactivateTripMember(tripId, uid, now, true);
    if (deactivation.wasActive) releasedTripIds.push(tripId);
    updates[`tripLocations/${tripId}/${uid}`] = null;
    updates[`tripMembers/${tripId}/${uid}/displayName`] = "Deleted rider";
    updates[`tripMembers/${tripId}/${uid}/bikeLabel`] = null;
    updates[`tripMembers/${tripId}/${uid}/leftAt`] = now;
    updates[`tripMembers/${tripId}/${uid}/updatedAt`] = now;
  }

  await db.ref().update(updates);
  await Promise.all(
    releasedTripIds.map((tripId) =>
      db.ref(`trips/${tripId}/memberCount`).transaction((current: number | null) => {
        return Math.max(0, (current ?? 1) - 1);
      })
    )
  );
  await admin.auth().deleteUser(uid);

  return { deleted: true };
});

/**
 * Scheduled retention cleanup for ended/expired trips.
 */
export const cleanupExpiredTrips = onSchedule("every 6 hours", async () => {
  const now = Date.now();
  const tripsSnap = await db.ref("trips").get();
  if (!tripsSnap.exists()) return;

  const trips = tripsSnap.val() as Record<
    string,
    { status: string; endedAt?: number | null; expiresAt: number; joinCodeHash: string }
  >;
  const updates: Record<string, unknown> = {};

  for (const [tripId, trip] of Object.entries(trips)) {
    const expiredCutoff = trip.expiresAt + ENDED_TRIP_RETENTION_MS;
    const endedCutoff = trip.endedAt ? trip.endedAt + ENDED_TRIP_RETENTION_MS : null;
    const shouldPurgeLocations = trip.status === "ended" || trip.expiresAt <= now;

    if (shouldPurgeLocations) {
      updates[`tripLocations/${tripId}`] = null;
      if (trip.status === "active" && trip.expiresAt <= now) {
        updates[`trips/${tripId}/status`] = "ended";
        updates[`trips/${tripId}/rideStatus`] = "finished";
        updates[`trips/${tripId}/endedAt`] = now;
        updates[`joinCodes/${trip.joinCodeHash}/status`] = "ended";
      }
    }

    if ((endedCutoff && now >= endedCutoff) || now >= expiredCutoff) {
      updates[`joinCodes/${trip.joinCodeHash}`] = null;
      updates[`tripEvents/${tripId}`] = null;
    }
  }

  if (Object.keys(updates).length > 0) {
    await db.ref().update(updates);
  }
});
