import crypto from "crypto";

/** Characters that avoid visual confusion (no 0/O, 1/I/L). */
const JOIN_CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const JOIN_CODE_LENGTH = 6;
export const DEFAULT_MAX_MEMBERS = 20;
export const DEFAULT_TRIP_DURATION_MS = 24 * 60 * 60 * 1000; // 24 hours
export const MAX_TRIP_DURATION_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
export const ENDED_TRIP_RETENTION_MS = 24 * 60 * 60 * 1000; // 24 hours after trip ends
export const JOIN_RATE_LIMIT_MAX_ATTEMPTS = 10;
export const JOIN_RATE_LIMIT_WINDOW_MS = 60 * 1000; // 1 minute

export function generateJoinCode(length = JOIN_CODE_LENGTH): string {
  const bytes = crypto.randomBytes(length);
  let code = "";
  for (let i = 0; i < length; i++) {
    code += JOIN_CODE_ALPHABET[bytes[i] % JOIN_CODE_ALPHABET.length];
  }
  return code;
}

export function normalizeJoinCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "").trim();
}

export function hashJoinCode(code: string): string {
  const normalized = normalizeJoinCode(code);
  return crypto.createHash("sha256").update(`ridetogether:${normalized}`).digest("hex");
}

export function isValidJoinCodeFormat(code: string): boolean {
  const normalized = normalizeJoinCode(code);
  return normalized.length === JOIN_CODE_LENGTH && /^[A-Z0-9]+$/.test(normalized);
}

export function sanitizeDisplayName(name: string): string {
  return name.trim().replace(/\s+/g, " ").slice(0, 50);
}

export function sanitizeBikeLabel(label: string | undefined | null): string | null {
  if (!label) return null;
  const cleaned = label.trim().replace(/\s+/g, " ").slice(0, 40);
  return cleaned.length > 0 ? cleaned : null;
}

export function buildMemberDeactivation(
  current: Record<string, unknown> | null,
  initialSnapshot: Record<string, unknown> | null,
  now: number,
  anonymize = false
): Record<string, unknown> | undefined {
  const member = current ?? initialSnapshot;
  if (!member || member.membershipStatus !== "active") return undefined;

  return {
    ...member,
    membershipStatus: "left",
    sharingEnabled: false,
    leftAt: now,
    updatedAt: now,
    ...(anonymize ? { displayName: "Deleted rider", bikeLabel: null } : {}),
  };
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

export function pickAvatarColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}
