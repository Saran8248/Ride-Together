import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { colors, radii } from "@/theme/tokens";
import type { FreshnessStatus } from "@/types";
import type { MemberRole, TripStatus } from "@/types/database";
import { freshnessLabel } from "@/utils/locationValidation";

interface BadgeProps {
  label: string;
  tone: "live" | "stale" | "offline" | "danger" | "info" | "accent" | "neutral";
}

export function Badge({ label, tone }: BadgeProps) {
  return (
    <View style={[styles.badge, toneBg[tone]]}>
      <View style={[styles.dot, toneDot[tone]]} />
      <Text style={[styles.text, toneText[tone]]}>{label}</Text>
    </View>
  );
}

export function TripStatusBadge({ status }: { status: TripStatus }) {
  switch (status) {
    case "active":
      return <Badge label="Active" tone="live" />;
    case "waiting":
      return <Badge label="Waiting" tone="accent" />;
    case "completed":
      return <Badge label="Completed" tone="info" />;
    case "cancelled":
      return <Badge label="Cancelled" tone="danger" />;
  }
}

export function FreshnessBadge({ status }: { status: FreshnessStatus }) {
  const tone =
    status === "live"
      ? "live"
      : status === "stale"
        ? "stale"
        : status === "offline"
          ? "offline"
          : status === "unavailable"
            ? "info"
            : "neutral";
  return <Badge label={freshnessLabel(status)} tone={tone} />;
}

export function RoleBadge({ role }: { role: MemberRole }) {
  return <Badge label={role === "host" ? "Host" : "Member"} tone={role === "host" ? "accent" : "neutral"} />;
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.pill,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  text: {
    fontSize: 12,
    fontWeight: "700",
  },
});

const toneBg = StyleSheet.create({
  live: { backgroundColor: colors.liveSoft },
  stale: { backgroundColor: colors.staleSoft },
  offline: { backgroundColor: colors.offlineSoft },
  danger: { backgroundColor: colors.dangerSoft },
  info: { backgroundColor: colors.infoSoft },
  accent: { backgroundColor: colors.accentSoft },
  neutral: { backgroundColor: colors.bgElevated },
});

const toneDot = StyleSheet.create({
  live: { backgroundColor: colors.live },
  stale: { backgroundColor: colors.stale },
  offline: { backgroundColor: colors.offline },
  danger: { backgroundColor: colors.danger },
  info: { backgroundColor: colors.info },
  accent: { backgroundColor: colors.accent },
  neutral: { backgroundColor: colors.textMuted },
});

const toneText = StyleSheet.create({
  live: { color: colors.live },
  stale: { color: colors.stale },
  offline: { color: colors.offline },
  danger: { color: colors.danger },
  info: { color: colors.info },
  accent: { color: colors.accent },
  neutral: { color: colors.textSecondary },
});
