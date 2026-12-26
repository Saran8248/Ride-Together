import React from "react";
import { StyleSheet, Text, View } from "react-native";

export function Avatar({
  name,
  color,
  size = 40,
  borderColor,
}: {
  name: string;
  color: string;
  size?: number;
  borderColor?: string;
}) {
  const initials = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("") || "?";

  return (
    <View
      style={[
        styles.circle,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: color,
          borderWidth: borderColor ? 2.5 : 0,
          borderColor,
        },
      ]}
    >
      <Text style={[styles.text, { fontSize: Math.round(size * 0.36) }]}>{initials}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  circle: {
    alignItems: "center",
    justifyContent: "center",
  },
  text: {
    color: "#FFFFFF",
    fontWeight: "800",
  },
});
