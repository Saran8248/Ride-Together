import React from "react";
import { Redirect } from "expo-router";
import { useAuth } from "@/features/auth/AuthContext";
import { LoadingScreen } from "@/components/ui/Feedback";

export default function IndexScreen() {
  const { loading, onboardingComplete, user } = useAuth();

  if (loading) {
    return <LoadingScreen message="Starting RideTogether..." />;
  }

  if (!onboardingComplete) {
    return <Redirect href="/onboarding" />;
  }

  if (!user) {
    return <Redirect href="/(auth)/login" />;
  }

  return <Redirect href="/(tabs)/home" />;
}
