import { z } from "zod";
import {
  AVATAR_COLORS,
  LOCATION_THRESHOLDS,
  LocationStatus,
  RiderLocation,
  TripMember,
} from "@/lib/types";

export const signUpSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters.")
    .max(50, "Name must be 50 characters or fewer."),
  bikeLabel: z
    .string()
    .trim()
    .max(40, "Bike label must be 40 characters or fewer.")
    .optional(),
  email: z.string().trim().email("Enter a valid email address."),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters.")
    .max(128, "Password is too long."),
});

export const signInSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
  password: z.string().min(1, "Enter your password."),
});

export const profileSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters.")
    .max(50, "Name must be 50 characters or fewer."),
  bikeLabel: z
    .string()
    .trim()
    .max(40, "Bike label must be 40 characters or fewer.")
    .optional()
    .or(z.literal("")),
  avatarColor: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/, "Choose a valid color.")
    .optional(),
});

export const createTripSchema = z.object({
  name: z
    .string()
    .trim()
    .min(3, "Trip name must be at least 3 characters.")
    .max(80, "Trip name must be 80 characters or fewer."),
  durationHours: z.number().min(1).max(168).default(24),
  maxMembers: z.number().int().min(2).max(50).default(20),
});

export const joinCodeSchema = z
  .string()
  .transform((v) => normalizeJoinCode(v))
  .refine((v) => v.length === 6 && /^[A-Z0-9]{6}$/.test(v), {
    message: "Enter the 6-character trip code shared by your organiser.",
  });

export const locationPayloadSchema = z.object({
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
  accuracyMeters: z.number().finite().min(0).max(50_000),
  speedMps: z.number().finite().min(0).max(120).nullable(),
  headingDegrees: z.number().finite().min(0).max(360).nullable(),
  recordedAt: z.number().finite().positive(),
  isSimulated: z.boolean().optional(),
});

export type LocationPayloadInput = z.infer<typeof locationPayloadSchema>;

export function normalizeJoinCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "").trim();
}

export function safeInternalPath(raw: string | null | undefined, fallback = "/dashboard"): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return fallback;

  try {
    const base = "https://ridetogether.invalid";
    const target = new URL(raw, base);
    return target.origin === base ? `${target.pathname}${target.search}${target.hash}` : fallback;
  } catch {
    return fallback;
  }
}

export function formatJoinCode(code: string): string {
  const clean = normalizeJoinCode(code);
  if (clean.length === 6) {
    return `${clean.slice(0, 3)}-${clean.slice(3)}`;
  }
  return clean;
}

export function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "R";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function pickAvatarColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

/** Haversine distance between two WGS-84 coordinates in meters. */
export function distanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** Format approximate distance nicely for display (e.g. "450 m approx." or "2.4 km approx."). */
export function formatApproxDistance(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) return "Unknown";
  if (meters < 1000) {
    return `~${Math.round(meters / 10) * 10} m`;
  }
  return `~${(meters / 1000).toFixed(1)} km`;
}

/**
 * Determine whether a new location reading should be published based on
 * rate limiting, movement threshold, and implausible GPS jump filtering.
 */
export function shouldPublishLocation(
  previous: { latitude: number; longitude: number; recordedAt: number } | null,
  next: { latitude: number; longitude: number; accuracyMeters: number; recordedAt: number },
  nowMs = Date.now()
): { publish: boolean; reason: string } {
  if (!previous) {
    return { publish: true, reason: "first_fix" };
  }

  const elapsedMs = Math.max(0, next.recordedAt - previous.recordedAt);
  const serverGapMs = Math.max(0, nowMs - previous.recordedAt);
  const effectiveElapsed = Math.max(elapsedMs, serverGapMs);

  if (effectiveElapsed < LOCATION_THRESHOLDS.MIN_PUBLISH_INTERVAL_MS) {
    return { publish: false, reason: "throttled" };
  }

  const movedMeters = distanceMeters(
    previous.latitude,
    previous.longitude,
    next.latitude,
    next.longitude
  );

  // Filter implausible GPS drift jumps
  if (effectiveElapsed > 0) {
    const impliedSpeed = movedMeters / (effectiveElapsed / 1000);
    if (movedMeters > 200 && impliedSpeed > LOCATION_THRESHOLDS.MAX_PLAUSIBLE_SPEED_MPS) {
      return { publish: false, reason: "implausible_jump" };
    }
  }

  if (movedMeters >= LOCATION_THRESHOLDS.MIN_MOVEMENT_METERS) {
    return { publish: true, reason: "moved" };
  }

  if (effectiveElapsed >= LOCATION_THRESHOLDS.STATIONARY_HEARTBEAT_MS) {
    return { publish: true, reason: "heartbeat" };
  }

  return { publish: false, reason: "stationary_wait" };
}

/**
 * Derive honest location status from member consent + serverReceivedAt age + speed.
 * Never presents stale/offline/unshared coordinates as live.
 */
export function computeEffectiveStatus(
  member: Pick<TripMember, "sharingEnabled" | "membershipStatus">,
  location: Pick<RiderLocation, "serverReceivedAt" | "speedMps" | "status"> | null,
  nowMs = Date.now()
): LocationStatus {
  if (member.membershipStatus !== "active" || !member.sharingEnabled) {
    return "not_sharing";
  }

  if (!location || !location.serverReceivedAt) {
    return "unavailable";
  }

  const ageMs = Math.max(0, nowMs - location.serverReceivedAt);
  if (ageMs > LOCATION_THRESHOLDS.UNAVAILABLE_AFTER_MS) {
    return "unavailable";
  }
  if (ageMs > LOCATION_THRESHOLDS.STALE_AFTER_MS) {
    return "stale";
  }

  if (
    location.speedMps !== null &&
    location.speedMps !== undefined &&
    location.speedMps <= LOCATION_THRESHOLDS.STOPPED_SPEED_MPS
  ) {
    return "stopped";
  }

  return "current";
}

export function formatRelativeTime(timestampMs: number | null | undefined, nowMs = Date.now()): string {
  if (!timestampMs || !Number.isFinite(timestampMs)) return "No update yet";
  const diffSec = Math.max(0, Math.floor((nowMs - timestampMs) / 1000));
  if (diffSec < 5) return "Just now";
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

export function formatSpeedKmh(speedMps: number | null | undefined): string {
  if (speedMps === null || speedMps === undefined || !Number.isFinite(speedMps)) {
    return "—";
  }
  return `${Math.round(speedMps * 3.6)} km/h`;
}

export function getStatusMeta(status: LocationStatus): {
  label: string;
  shortLabel: string;
  description: string;
  badgeClass: string;
  dotClass: string;
  markerColor: string;
} {
  switch (status) {
    case "current":
      return {
        label: "Live",
        shortLabel: "Live",
        description: "Recent GPS fix received",
        badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
        dotClass: "bg-emerald-500",
        markerColor: "#059669",
      };
    case "stopped":
      return {
        label: "Stopped",
        shortLabel: "Stopped",
        description: "Recent fix · little or no movement",
        badgeClass: "bg-sky-50 text-sky-800 border-sky-200",
        dotClass: "bg-sky-500",
        markerColor: "#0284C7",
      };
    case "stale":
      return {
        label: "Stale / delayed",
        shortLabel: "Stale",
        description: "No recent update — showing last known point",
        badgeClass: "bg-amber-50 text-amber-800 border-amber-300",
        dotClass: "bg-amber-500",
        markerColor: "#D97706",
      };
    case "unavailable":
      return {
        label: "Unavailable",
        shortLabel: "Offline",
        description: "Location updates stopped or pending first fix",
        badgeClass: "bg-rose-50 text-rose-800 border-rose-200",
        dotClass: "bg-rose-500",
        markerColor: "#DC2626",
      };
    case "not_sharing":
    default:
      return {
        label: "Not sharing",
        shortLabel: "Not sharing",
        description: "Rider has location sharing paused or off",
        badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
        dotClass: "bg-slate-400",
        markerColor: "#64748B",
      };
  }
}

export function formatFirebaseError(err: unknown): string {
  const error = err as { code?: string; message?: string } | null;
  const code = error?.code || "";
  switch (code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "Incorrect email or password. Please try again.";
    case "auth/email-already-in-use":
      return "An account with this email already exists. Try signing in instead.";
    case "auth/weak-password":
      return "Password is too weak. Use at least 8 characters.";
    case "auth/invalid-email":
      return "Please enter a valid email address.";
    case "auth/too-many-requests":
      return "Too many attempts. Please wait a moment before trying again.";
    case "auth/network-request-failed":
      if (
        typeof window !== "undefined" &&
        window.location.hostname !== "localhost" &&
        window.location.hostname !== "127.0.0.1" &&
        process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATOR === "true"
      ) {
        return "Cannot reach local Firebase emulators from a remote link (like devtunnels.ms). Ask the organiser to connect a live Firebase project in .env.local so remote riders can sign up.";
      }
      return "Network error. Check your internet connection (or local Firebase emulators on localhost) and try again.";
    case "auth/requires-recent-login":
      return "For your security, please sign out and sign back in before deleting your account.";
    default: {
      const msg = error?.message || "Something went wrong. Please try again.";
      return msg.replace(/^Firebase:\s*/i, "").replace(/\s*\(auth\/[^)]+\)\.?/i, "");
    }
  }
}
