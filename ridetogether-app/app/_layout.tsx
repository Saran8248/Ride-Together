// CRITICAL: Register background location TaskManager task at module scope BEFORE UI mounts.
import "@/tasks/backgroundLocationTask";

import React from "react";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AuthProvider } from "@/features/auth/AuthContext";
import { colors } from "@/theme/tokens";

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <StatusBar style="light" />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: colors.bgElevated },
            headerTintColor: colors.text,
            headerTitleStyle: { fontWeight: "700" },
            contentStyle: { backgroundColor: colors.bg },
            headerShadowVisible: false,
          }}
        >
          <Stack.Screen name="index" options={{ headerShown: false }} />
          <Stack.Screen name="onboarding" options={{ headerShown: false }} />
          <Stack.Screen name="(auth)/login" options={{ title: "Sign in", headerBackVisible: false }} />
          <Stack.Screen name="(auth)/register" options={{ title: "Create account" }} />
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="trip/create" options={{ title: "Create trip room" }} />
          <Stack.Screen name="trip/join" options={{ title: "Join trip room" }} />
          <Stack.Screen name="trip/[tripId]/index" options={{ title: "Trip room" }} />
          <Stack.Screen name="trip/[tripId]/members" options={{ title: "Riders" }} />
          <Stack.Screen name="trip/[tripId]/map" options={{ title: "Live map" }} />
        </Stack>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
