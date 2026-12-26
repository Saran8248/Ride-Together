import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Users } from "lucide-react-native";
import { useTripRoom } from "@/features/trips/useTripRoom";
import { TripMapView } from "@/features/map/TripMapView";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ErrorState, LoadingScreen } from "@/components/ui/Feedback";
import { colors, spacing } from "@/theme/tokens";

export default function TripMapScreen() {
  const router = useRouter();
  const { tripId } = useLocalSearchParams<{ tripId: string }>();
  const { trip, route, riders, loading, error, realtimeState, refresh } = useTripRoom(tripId);

  if (loading) {
    return <LoadingScreen message="Loading live map..." />;
  }

  if (error || !trip) {
    return (
      <View style={styles.center}>
        <ErrorState message={error ?? "Could not load trip map."} onRetry={refresh} />
        <Button title="Back to trips" variant="secondary" onPress={() => router.replace("/(tabs)/trips")} />
      </View>
    );
  }

  const sharingCount = riders.filter((r) => r.location !== null).length;

  return (
    <View style={styles.screen}>
      <View style={styles.topStrip}>
        <View style={{ flex: 1 }}>
          <Text style={styles.tripTitle} numberOfLines={1}>
            {trip.title}
          </Text>
          <Text style={styles.sub}>
            {sharingCount} pinned of {riders.length} joined
          </Text>
        </View>
        <Badge
          label={
            realtimeState === "connected"
              ? "Live feed"
              : realtimeState === "error"
                ? "Signal lost"
                : "Connecting"
          }
          tone={
            realtimeState === "connected"
              ? "live"
              : realtimeState === "error"
                ? "danger"
                : "stale"
          }
        />
        <Button
          title="List"
          variant="secondary"
          icon={<Users size={15} color={colors.text} />}
          onPress={() => router.push(`/trip/${trip.id}/members`)}
          style={styles.listBtn}
        />
      </View>

      <TripMapView trip={trip} riders={riders} route={route} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, backgroundColor: colors.bg, justifyContent: "center", padding: spacing.xl, gap: spacing.lg },
  topStrip: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: colors.bgElevated,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  tripTitle: { fontSize: 14, fontWeight: "700", color: colors.text },
  sub: { fontSize: 11.5, color: colors.textMuted },
  listBtn: { minHeight: 38, paddingHorizontal: 12, paddingVertical: 6 },
});
