import React, { useState } from "react";
import { Alert, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { UserMinus } from "lucide-react-native";
import { useTripRoom } from "@/features/trips/useTripRoom";
import { removeTripMember } from "@/services/tripService";
import { formatDirectDistance } from "@/utils/distance";
import { formatAccuracy, formatRelativeAge } from "@/utils/locationValidation";
import { toReadableError } from "@/utils/validation";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { FreshnessBadge, RoleBadge } from "@/components/ui/Badge";
import { EmptyState, ErrorState, LoadingScreen } from "@/components/ui/Feedback";
import { colors, radii, spacing, typography } from "@/theme/tokens";

export default function TripMembersScreen() {
  const { tripId } = useLocalSearchParams<{ tripId: string }>();
  const { trip, riders, isHost, loading, error, refresh } = useTripRoom(tripId);
  const [refreshing, setRefreshing] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);

  const handleRemove = (userId: string, name: string) => {
    if (!trip) return;
    Alert.alert(
      `Remove ${name}?`,
      "They will immediately lose access to this private trip room and their live location will be deleted.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Remove",
          style: "destructive",
          onPress: async () => {
            setRemovingId(userId);
            try {
              await removeTripMember(trip.id, userId);
              await refresh();
            } catch (err) {
              Alert.alert("Could not remove member", toReadableError(err));
            } finally {
              setRemovingId(null);
            }
          },
        },
      ]
    );
  };

  if (loading) {
    return <LoadingScreen message="Loading riders..." />;
  }

  if (error || !trip) {
    return (
      <View style={styles.center}>
        <ErrorState message={error ?? "Trip not available."} onRetry={refresh} />
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.container}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true);
            await refresh();
            setRefreshing(false);
          }}
          tintColor={colors.accent}
        />
      }
    >
      <Text style={styles.disclaimer}>
        Distances shown below are straight-line Haversine direct distances (&quot;as the crow
        flies&quot;), not road distance or travel time.
      </Text>

      {riders.length === 0 ? (
        <EmptyState title="No riders joined" message="Share the trip invite code to add riders." />
      ) : (
        riders.map((rider) => (
          <Card key={rider.userId}>
            <View style={styles.headerRow}>
              <View style={[styles.dotAvatar, { backgroundColor: rider.color }]}>
                <Text style={styles.dotInitial}>
                  {rider.profile.display_name.slice(0, 1).toUpperCase()}
                </Text>
              </View>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={styles.name}>
                  {rider.profile.display_name}
                  {rider.isSelf ? " (You)" : ""}
                </Text>
                <View style={styles.badges}>
                  <RoleBadge role={rider.role} />
                  <FreshnessBadge status={rider.freshness} />
                </View>
              </View>
            </View>

            <View style={styles.metaGrid}>
              <View style={styles.metaCell}>
                <Text style={styles.metaLabel}>Last update</Text>
                <Text style={styles.metaValue}>
                  {rider.location ? formatRelativeAge(rider.location.received_at) : "None"}
                </Text>
              </View>
              <View style={styles.metaCell}>
                <Text style={styles.metaLabel}>Accuracy</Text>
                <Text style={styles.metaValue}>
                  {rider.location ? formatAccuracy(rider.location.accuracy_m) : "—"}
                </Text>
              </View>
              <View style={styles.metaCell}>
                <Text style={styles.metaLabel}>Direct dist.</Text>
                <Text style={styles.metaValue}>
                  {rider.isSelf
                    ? "You"
                    : rider.directDistanceMeters !== null
                      ? formatDirectDistance(rider.directDistanceMeters)
                      : "—"}
                </Text>
              </View>
            </View>

            {rider.location?.is_suspect ? (
              <Text style={styles.warnText}>
                Flagged as suspect GPS jump or poor accuracy reading.
              </Text>
            ) : null}

            {isHost && !rider.isSelf ? (
              <Button
                title="Remove from room"
                variant="danger"
                loading={removingId === rider.userId}
                icon={<UserMinus size={16} color={colors.white} />}
                onPress={() => handleRemove(rider.userId, rider.profile.display_name)}
              />
            ) : null}
          </Card>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  container: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxxl },
  center: { flex: 1, backgroundColor: colors.bg, justifyContent: "center", padding: spacing.xl },
  disclaimer: {
    fontSize: 12.5,
    lineHeight: 18,
    color: colors.textMuted,
    backgroundColor: colors.bgElevated,
    borderRadius: radii.md,
    padding: spacing.md,
  },
  headerRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  dotAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  dotInitial: { fontSize: 18, fontWeight: "800", color: colors.bg },
  name: { ...typography.heading },
  badges: { flexDirection: "row", gap: spacing.sm, flexWrap: "wrap" },
  metaGrid: { flexDirection: "row", gap: spacing.sm },
  metaCell: {
    flex: 1,
    backgroundColor: colors.bgElevated,
    borderRadius: radii.md,
    padding: spacing.sm,
    gap: 2,
  },
  metaLabel: { fontSize: 11, color: colors.textMuted, fontWeight: "600" },
  metaValue: { fontSize: 13, color: colors.text, fontWeight: "700" },
  warnText: { fontSize: 12, color: colors.stale },
});
