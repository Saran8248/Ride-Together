// CRITICAL: Register background GPS TaskManager task at module scope BEFORE UI mounts.
import "@/tasks/backgroundLocationTask";

import React from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AuthProvider } from "@/features/auth/AuthContext";
import { ThemeProvider, useTheme } from "@/theme/ThemeContext";
import { Button } from "@/components/ui/Button";

/**
 * Expo Router root ErrorBoundary — prevents silent instant-exit crashes on Android release APKs.
 */
export function ErrorBoundary({ error, retry }: { error: Error; retry: () => void }) {
  return (
    <View style={errStyles.wrap}>
      <ScrollView contentContainerStyle={errStyles.card}>
        <Text style={errStyles.title}>RideTogether hit a startup error</Text>
        <Text style={errStyles.msg}>{error.message || "Unknown runtime error"}</Text>
        <Button title="Try Again" onPress={retry} />
      </ScrollView>
    </View>
  );
}

const errStyles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: "#F4F5F3", justifyContent: "center", padding: 24 },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 20,
    gap: 14,
    borderWidth: 1,
    borderColor: "#E5E7E4",
  },
  title: { fontSize: 20, fontWeight: "800", color: "#111816" },
  msg: { fontSize: 13.5, lineHeight: 20, color: "#DC2626" },
});

function RootNavigator() {
  const { colors, mode } = useTheme();

  return (
    <>
      <StatusBar style={mode === "dark" ? "light" : "dark"} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.bg },
          headerTintColor: colors.text,
          headerTitleStyle: { fontWeight: "700" },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.bg },
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="(auth)/login" options={{ headerShown: false }} />
        <Stack.Screen name="(auth)/register" options={{ title: "Create Account" }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="trip/create" options={{ title: "Create Trip" }} />
        <Stack.Screen name="trip/join" options={{ title: "Join Trip" }} />
        <Stack.Screen name="trip/[tripId]" options={{ title: "Trip Detail" }} />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AuthProvider>
          <RootNavigator />
        </AuthProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
