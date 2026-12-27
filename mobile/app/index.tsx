import React from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { Redirect } from "expo-router";
import { useAuth } from "@/features/auth/AuthContext";
import { useTheme } from "@/theme/ThemeContext";

export default function IndexScreen() {
  const { user, loading, initError } = useAuth();
  const { colors } = useTheme();

  if (loading) {
    return (
      <View style={[styles.center, { backgroundColor: colors.bg }]}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (initError) {
    return (
      <View style={[styles.center, { backgroundColor: colors.bg, padding: 24, gap: 10 }]}>
        <Text style={{ fontSize: 19, fontWeight: "800", color: colors.text, textAlign: "center" }}>
          Startup error
        </Text>
        <Text style={{ fontSize: 13.5, color: colors.danger, textAlign: "center", lineHeight: 20 }}>
          {initError}
        </Text>
      </View>
    );
  }

  return <Redirect href={user ? "/(tabs)/trips" : "/(auth)/login"} />;
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
});
