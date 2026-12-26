/**
 * RideTogether dark motorcycle-inspired theme tokens.
 * Optimized for high contrast, quick legibility while stopped, and generous >=48dp touch targets.
 */
export const colors = {
  bg: "#0B0F14",
  bgElevated: "#121821",
  surface: "#171F2B",
  surfacePressed: "#1E2938",
  border: "#253142",
  borderStrong: "#334257",

  text: "#F3F6FA",
  textSecondary: "#9AA8BA",
  textMuted: "#6F7E91",

  // Brand amber/orange inspired by motorcycle instruments & hazard visibility
  accent: "#F59E0B",
  accentPressed: "#D97706",
  accentSoft: "rgba(245, 158, 11, 0.14)",
  accentText: "#0B0F14",

  // Status tokens (never ambiguous!)
  live: "#22C55E",
  liveSoft: "rgba(34, 197, 94, 0.14)",
  stale: "#F59E0B",
  staleSoft: "rgba(245, 158, 11, 0.14)",
  offline: "#94A3B8",
  offlineSoft: "rgba(148, 163, 184, 0.14)",
  danger: "#EF4444",
  dangerPressed: "#DC2626",
  dangerSoft: "rgba(239, 68, 68, 0.14)",
  info: "#38BDF8",
  infoSoft: "rgba(56, 189, 248, 0.14)",

  white: "#FFFFFF",
  black: "#000000",
  overlay: "rgba(5, 8, 12, 0.78)",
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const radii = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  pill: 999,
} as const;

export const typography = {
  display: { fontSize: 30, fontWeight: "800" as const, letterSpacing: -0.5, color: colors.text },
  title: { fontSize: 22, fontWeight: "700" as const, letterSpacing: -0.3, color: colors.text },
  heading: { fontSize: 17, fontWeight: "700" as const, color: colors.text },
  body: { fontSize: 15, fontWeight: "400" as const, lineHeight: 22, color: colors.text },
  bodyBold: { fontSize: 15, fontWeight: "600" as const, color: colors.text },
  caption: { fontSize: 13, fontWeight: "500" as const, lineHeight: 18, color: colors.textSecondary },
  micro: { fontSize: 11, fontWeight: "600" as const, letterSpacing: 0.4, color: colors.textMuted },
} as const;

export const riderPalette = [
  "#F59E0B",
  "#38BDF8",
  "#22C55E",
  "#A78BFA",
  "#FB7185",
  "#2DD4BF",
  "#F97316",
  "#EAB308",
  "#60A5FA",
  "#34D399",
] as const;

export function pickRiderColor(userId: string): string {
  let hash = 0;
  for (let i = 0; i < userId.length; i++) {
    hash = (hash * 31 + userId.charCodeAt(i)) >>> 0;
  }
  return riderPalette[hash % riderPalette.length] ?? colors.accent;
}

export const TOUCH_TARGET_MIN = 48;
