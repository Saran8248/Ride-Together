import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTheme } from "@/theme/ThemeContext";
import { spacing } from "@/theme/tokens";
import { formatDirectDistance, formatSpeedKmh } from "@/lib/distance";
import type { RiderViewModel } from "@/types";
import { Avatar } from "./Avatar";
import { StatusPill } from "./StatusPill";

export function RiderRow({
  rider,
  showDivider = false,
  onPress,
}: {
  rider: RiderViewModel;
  showDivider?: boolean;
  onPress?: () => void;
}) {
  const { colors } = useTheme();

  const speed = formatSpeedKmh(rider.location?.speedMps);
  const subParts: string[] = [];
  if (rider.directDistanceMeters !== null && !rider.isCurrentUser) {
    subParts.push(formatDirectDistance(rider.directDistanceMeters));
  } else if (rider.member.bikeLabel) {
    subParts.push(rider.member.bikeLabel);
  }
  if (speed && (rider.badgeStatus === "riding" || rider.badgeStatus === "stopped")) {
    subParts.push(speed);
  }
  if (rider.location && (rider.badgeStatus === "stale" || rider.badgeStatus === "offline")) {
    subParts.push("Last known pin");
  }
  const subtitle =
    subParts.length > 0
      ? subParts.join(" · ")
      : rider.member.sharingEnabled
        ? "Waiting for GPS signal"
        : "Location paused";

  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [
        styles.row,
        showDivider && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
        pressed && onPress && { backgroundColor: colors.surfaceMuted },
      ]}
    >
      <Avatar name={rider.member.displayName} color={rider.member.avatarColor} size={42} />

      <View style={styles.mid}>
        <View style={styles.nameLine}>
          <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>
            {rider.member.displayName}
            {rider.isCurrentUser ? " (You)" : ""}
          </Text>
          {rider.member.role === "organiser" ? (
            <Text style={[styles.roleTag, { color: colors.textMuted }]}>Organiser</Text>
          ) : null}
        </View>
        <Text style={[styles.sub, { color: colors.textSecondary }]} numberOfLines={1}>
          {subtitle}
        </Text>
      </View>

      <View style={styles.right}>
        <StatusPill status={rider.badgeStatus} />
        <Text style={[styles.age, { color: colors.textMuted }]}>{rider.relativeAge}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: spacing.md,
    gap: spacing.md,
  },
  mid: { flex: 1, gap: 2 },
  nameLine: { flexDirection: "row", alignItems: "center", gap: 6 },
  name: { fontSize: 15, fontWeight: "700", flexShrink: 1 },
  roleTag: { fontSize: 12, fontWeight: "500" },
  sub: { fontSize: 12.5 },
  right: { alignItems: "flex-end", gap: 3 },
  age: { fontSize: 11.5 },
});
