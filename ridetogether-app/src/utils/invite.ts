/**
 * Invite code formatting & deep link utilities.
 * Server stores only SHA-256 hash of normalized alphanumeric code.
 */
export function normalizeInviteCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function formatInviteCodeDisplay(raw: string): string {
  const norm = normalizeInviteCode(raw);
  if (norm.length <= 5) return norm;
  return `${norm.slice(0, 5)}-${norm.slice(5, 10)}`;
}

export function isValidInviteCodeInput(raw: string): boolean {
  const norm = normalizeInviteCode(raw);
  return norm.length >= 6 && norm.length <= 16;
}

export function buildInviteDeepLink(code: string): string {
  const formatted = formatInviteCodeDisplay(code);
  return `ridetogether://trip/join?code=${encodeURIComponent(formatted)}`;
}

export function extractInviteCodeFromInput(raw: string): string {
  const trimmed = raw.trim();
  const match = trimmed.match(/[?&]code=([^&]+)/i);
  if (match && match[1]) {
    try {
      return formatInviteCodeDisplay(decodeURIComponent(match[1]));
    } catch {
      return formatInviteCodeDisplay(match[1]);
    }
  }
  return formatInviteCodeDisplay(trimmed);
}
