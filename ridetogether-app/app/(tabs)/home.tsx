import React, { useCallback, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { ChevronRight, PlusCircle, ShieldAlert, UserPlus } from "lucide-react-native";
import { useAuth } from "@/features/auth/AuthContext";
import { fetchMyTrips } from "@/services/tripService";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfigWarningBanner, EmptyState } from "@/components/ui/Feedback";
import { TripStatusBadge } from "@/components/ui/Badge";
import { colors, radii, spacing, typography } from "@/theme/tokens";
import type { TripSummary } from "@/types/database";

export default function HomeScreen() {
  const router = useRouter();
  const { profile, user, configured, configError } = useAuth();
  const [trips, setTrips] = useState<TripSummary[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const loadTrips = useCallback(async () => {
    if (!configured || !user) return;
    try {
      const data = await fetchMyTrips();
      setTrips(data);
    } catch {
      // Handled gracefully by empty/trips tab error state
    }
  }, [configured, user]);

  useFocusEffect(
    useCallback(() => {
      void loadTrips();
    }, [loadTrips])
  );

  const handleRefresh = async () => {
    setRefreshing(true);
    await loadTrips();
    setRefreshing(false);
  };

  const activeTrips = trips.filter((t) => t.status === "active" || t.status === "waiting");
  const riderName = profile?.display_name ?? user?.email?.split("@")[0] ?? "Rider";

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.container}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={colors.accent} />
      }
    >
      <View style={styles.greeting}>
        <Text style={styles.kicker}>READY TO RIDE</Text>
        <Text style={styles.title}>Hey, {riderName}</Text>
        <Text style={styles.subtitle}>
          Create a private trip room or join friends with an invite code. Location sharing stays OFF
          until you opt in inside an active trip.
        </Text>
      </View>

      {!configured && configError ? <ConfigWarningBanner message={configError} /> : null}

      <View style={styles.quickActions}>
        <Button
          title="Create trip"
          icon={<PlusCircle size={18} color={colors.accentText} />}
          onPress={() => router.push("/trip/create")}
          style={{ flex: 1 }}
        />
        <Button
          title="Join by code"
          variant="secondary"
          icon={<UserPlus size={18} color={colors.text} />}
          onPress={() => router.push("/trip/join")}
          style={{ flex: 1 }}
        />
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Active & upcoming trips</Text>
        {activeTrips.length === 0 ? (
          <EmptyState
            title="No active trips yet"
            message="Start a new group ride room or enter a friend's invite code to coordinate together."
            actionTitle="Create your first trip"
            onAction={() => router.push("/trip/create")}
          />
        ) : (
          activeTrips.slice(0, 5).map((trip) => (
            <Pressable
              key={trip.id}
              onPress={() => router.push(`/trip/${trip.id}`)}
              style={({ pressed }) => [styles.tripCard, pressed && styles.tripCardPressed]}
            >
              <View style={{ flex: 1, gap: 6 }}>
                <TripStatusBadge status={trip.status} />
                <Text style={styles.tripTitle}>{trip.title}</Text>
                <Text style={styles.tripMeta} numberOfLines={1}>
                  {trip.start_label && trip.destination_label
                    ? `${trip.start_label} → ${trip.destination_label}`
                    : trip.destination_label || "Destination not set"}
                </Text>
              </View>
              <ChevronRight size={20} color={colors.textMuted} />
            </Pressable>
          ))
        )}
      </View>

      <Card style={styles.safetyCard}>
        <View style={styles.safetyHeader}>
          <ShieldAlert size={18} color={colors.accent} />
          <Text style={styles.safetyTitle}>Rider safety reminder</Text>
        </View>
        <Text style={styles.safetyText}>
          RideTogether is a coordination aid, not a substitute for safe riding, road signs, or
          emergency services. Stop safely or ask a passenger before operating the screen.
        </Text>
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  container: { padding: spacing.lg, gap: spacing.xl, paddingBottom: spacing.xxxl },
  greeting: { gap: 4 },
  kicker: { ...typography.micro, color: colors.accent },
  title: { ...typography.display },
  subtitle: { ...typography.body, color: colors.textSecondary },
  quickActions: { flexDirection: "row", gap: spacing.md },
  section: { gap: spacing.md },
  sectionTitle: { ...typography.heading },
  tripCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    padding: spacing.lg,
    gap: spacing.md,
  },
  tripCardPressed: { backgroundColor: colors.surfacePressed },
  tripTitle: { ...typography.heading },
  tripMeta: { ...typography.caption },
  safetyCard: { backgroundColor: colors.bgElevated },
  safetyHeader: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  safetyTitle: { ...typography.bodyBold, color: colors.accent },
  safetyText: { ...typography.caption },
});
