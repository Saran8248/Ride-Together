import React, { useCallback, useMemo, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { ChevronRight } from "lucide-react-native";
import { useAuth } from "@/features/auth/AuthContext";
import { fetchMyTrips } from "@/services/tripService";
import { TripStatusBadge } from "@/components/ui/Badge";
import { ConfigWarningBanner, EmptyState, ErrorState, LoadingScreen } from "@/components/ui/Feedback";
import { formatRelativeAge } from "@/utils/locationValidation";
import { toReadableError } from "@/utils/validation";
import { colors, radii, spacing, typography } from "@/theme/tokens";
import type { TripSummary } from "@/types/database";

type FilterTab = "all" | "active" | "waiting" | "ended";

export default function TripsScreen() {
  const router = useRouter();
  const { configured, configError, user } = useAuth();
  const [trips, setTrips] = useState<TripSummary[]>([]);
  const [filter, setFilter] = useState<FilterTab>("all");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadTrips = useCallback(async () => {
    if (!configured || !user) {
      setLoading(false);
      return;
    }
    try {
      setError(null);
      const data = await fetchMyTrips();
      setTrips(data);
    } catch (err) {
      setError(toReadableError(err, "Failed to load your trips."));
    } finally {
      setLoading(false);
    }
  }, [configured, user]);

  useFocusEffect(
    useCallback(() => {
      void loadTrips();
    }, [loadTrips])
  );

  const filteredTrips = useMemo(() => {
    if (filter === "all") return trips;
    if (filter === "ended") return trips.filter((t) => t.status === "completed" || t.status === "cancelled");
    return trips.filter((t) => t.status === filter);
  }, [trips, filter]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await loadTrips();
    setRefreshing(false);
  };

  if (loading) {
    return <LoadingScreen message="Loading trip rooms..." />;
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.container}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={colors.accent} />
      }
    >
      {!configured && configError ? <ConfigWarningBanner message={configError} /> : null}

      <View style={styles.filters}>
        {(["all", "active", "waiting", "ended"] as const).map((tab) => (
          <Pressable
            key={tab}
            onPress={() => setFilter(tab)}
            style={[styles.chip, filter === tab && styles.chipActive]}
          >
            <Text style={[styles.chipText, filter === tab && styles.chipTextActive]}>
              {tab.charAt(0).toUpperCase() + tab.slice(1)}
            </Text>
          </Pressable>
        ))}
      </View>

      {error ? (
        <ErrorState message={error} onRetry={loadTrips} />
      ) : filteredTrips.length === 0 ? (
        <EmptyState
          title="No trips found"
          message={
            filter === "all"
              ? "You haven't created or joined any private trip rooms yet."
              : `No ${filter} trips right now.`
          }
          actionTitle="Create trip"
          onAction={() => router.push("/trip/create")}
        />
      ) : (
        filteredTrips.map((trip) => (
          <Pressable
            key={trip.id}
            onPress={() => router.push(`/trip/${trip.id}`)}
            style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
          >
            <View style={{ flex: 1, gap: 6 }}>
              <View style={styles.rowBetween}>
                <TripStatusBadge status={trip.status} />
                <Text style={styles.time}>Created {formatRelativeAge(trip.created_at)}</Text>
              </View>
              <Text style={styles.title}>{trip.title}</Text>
              <Text style={styles.meta} numberOfLines={1}>
                {trip.start_label || "Start unset"} → {trip.destination_label || "Destination unset"}
              </Text>
            </View>
            <ChevronRight size={20} color={colors.textMuted} />
          </Pressable>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  container: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxxl },
  filters: { flexDirection: "row", gap: spacing.sm, flexWrap: "wrap", marginBottom: spacing.xs },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.accent,
  },
  chipText: { fontSize: 13, fontWeight: "600", color: colors.textSecondary },
  chipTextActive: { color: colors.accent },
  card: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.md,
  },
  cardPressed: { backgroundColor: colors.surfacePressed },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  time: { fontSize: 12, color: colors.textMuted },
  title: { ...typography.heading },
  meta: { ...typography.caption },
});
