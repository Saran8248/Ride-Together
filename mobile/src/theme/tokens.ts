export interface ThemeColors {
  mode: "light" | "dark";
  bg: string;
  surface: string;
  surfaceMuted: string;
  surfaceElevated: string;
  border: string;
  borderStrong: string;
  text: string;
  textSecondary: string;
  textMuted: string;

  // Forest green brand palette from RideTogether mobile UI mockup
  primary: string;
  primaryPressed: string;
  primarySoft: string;
  primaryText: string;

  // Rider freshness pill colors matching mockup: Riding / Stopped / Stale / Offline
  ridingBg: string;
  ridingText: string;
  stoppedBg: string;
  stoppedText: string;
  staleBg: string;
  staleText: string;
  offlineBg: string;
  offlineText: string;

  danger: string;
  dangerSoft: string;
  white: string;
  overlay: string;
  routeLine: string;
  routeCasing: string;
  tabBg: string;
}

export const lightTheme: ThemeColors = {
  mode: "light",
  bg: "#F4F5F3",
  surface: "#FFFFFF",
  surfaceMuted: "#F1F3F2",
  surfaceElevated: "#FFFFFF",
  border: "#E5E7E4",
  borderStrong: "#D1D5D0",
  text: "#111816",
  textSecondary: "#5A6560",
  textMuted: "#848F8A",

  primary: "#1F6344",
  primaryPressed: "#174B33",
  primarySoft: "#E6F2EC",
  primaryText: "#FFFFFF",

  ridingBg: "#E6F2EC",
  ridingText: "#1F6344",
  stoppedBg: "#EFEFEF",
  stoppedText: "#4B5563",
  staleBg: "#FEF3C7",
  staleText: "#B45309",
  offlineBg: "#EEF0F2",
  offlineText: "#6B7280",

  danger: "#DC2626",
  dangerSoft: "#FEE2E2",
  white: "#FFFFFF",
  overlay: "rgba(17, 24, 22, 0.55)",
  routeLine: "#1F6344",
  routeCasing: "#FFFFFF",
  tabBg: "#FFFFFF",
};

export const darkTheme: ThemeColors = {
  mode: "dark",
  bg: "#0B100E",
  surface: "#131B17",
  surfaceMuted: "#1B2620",
  surfaceElevated: "#18221D",
  border: "#24322B",
  borderStrong: "#31443A",
  text: "#F3F6F4",
  textSecondary: "#9AA8A1",
  textMuted: "#6F7F77",

  primary: "#2EA86F",
  primaryPressed: "#258C5C",
  primarySoft: "rgba(46, 168, 111, 0.16)",
  primaryText: "#09110D",

  ridingBg: "rgba(46, 168, 111, 0.16)",
  ridingText: "#4ADE80",
  stoppedBg: "rgba(148, 163, 184, 0.14)",
  stoppedText: "#CBD5E1",
  staleBg: "rgba(245, 158, 11, 0.18)",
  staleText: "#FBBF24",
  offlineBg: "rgba(100, 116, 139, 0.18)",
  offlineText: "#94A3B8",

  danger: "#EF4444",
  dangerSoft: "rgba(239, 68, 68, 0.16)",
  white: "#FFFFFF",
  overlay: "rgba(0, 0, 0, 0.72)",
  routeLine: "#2EA86F",
  routeCasing: "#0B100E",
  tabBg: "#111815",
};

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
  xl: 22,
  pill: 999,
} as const;

export const AVATAR_COLORS = [
  "#1F6344",
  "#2563EB",
  "#D97706",
  "#7C3AED",
  "#DB2777",
  "#0891B2",
  "#EA580C",
  "#4F46E5",
] as const;

export function pickAvatarColor(uid: string): string {
  let hash = 0;
  for (let i = 0; i < uid.length; i++) {
    hash = (hash * 31 + uid.charCodeAt(i)) >>> 0;
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length] ?? "#1F6344";
}

export const TOUCH_TARGET = 48;
