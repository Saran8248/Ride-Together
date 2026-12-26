import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTheme } from "@/theme/ThemeContext";
import { radii } from "@/theme/tokens";
import { riderBadgeLabel } from "@/lib/distance";
import type { RiderBadgeStatus } from "@/types";

export function StatusPill({ status }: { status: RiderBadgeStatus }) {
  const { colors } = useTheme();

  const palette =
    status === "riding"
      ? { bg: colors.ridingBg, fg: colors.ridingText }
      : status === "stopped"
        ? { bg: colors.stoppedBg, fg: colors.stoppedText }
        : status === "stale"
          ? { bg: colors.staleBg, fg: colors.staleText }
          : { bg: colors.offlineBg, fg: colors.offlineText };

  return (
    <View style={[styles.pill, { backgroundColor: palette.bg }]}>
      <Text style={[styles.text, { color: palette.fg }]}>{riderBadgeLabel(status)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: radii.pill,
    alignSelf: "flex-end",
  },
  text: {
    fontSize: 11.5,
    fontWeight: "700",
  },
});
