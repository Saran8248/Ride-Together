import React from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Compass, Map as MapIcon, Plus, Ticket } from "lucide-react-native";
import { useTheme } from "@/theme/ThemeContext";
import { useUserTrips, rememberSelectedTrip } from "@/features/trips/useUserTrips";
import { useTripRoom } from "@/features/trips/useTripRoom";
import { TripNativeMap } from "@/components/map/TripNativeMap";
import { Button } from "@/components/ui/Button";
import { formatRelativeAge } from "@/lib/distance";
import { radii, spacing } from "@/theme/tokens";

export default function MyTripsScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { trips, loading, error } = useUserTrips();

  const activeTrips = trips.filter((t) => t.status === "active");
  const featured = activeTrips[0] ?? null;
  const { trip: featuredTrip, riders: featuredRiders } = useTripRoom(featured?.tripId ?? null);
  const otherActive = activeTrips.slice(1);
  const pastTrips = trips.filter((t) => t.status === "ended");

  const openOnMap = async (tripId: string) => {
    await rememberSelectedTrip(tripId);
    router.push({ pathname: "/(tabs)/map", params: { tripId } });
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]} edges={["top"]}>
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={[styles.pageTitle, { color: colors.text }]}>My Trips</Text>

        {loading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color={colors.primary} />
          </View>
        ) : null}

        {error ? (
          <View style={[styles.card, { backgroundColor: colors.dangerSoft, borderColor: colors.danger }]}>
            <Text style={{ color: colors.danger, fontSize: 13.5, fontWeight: "600" }}>{error}</Text>
          </View>
        ) : null}

        {/* Featured Active trip card with live small map preview at top! */}
        {featured ? (
          <View style={[styles.heroCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Pressable
              onPress={() => void openOnMap(featured.tripId)}
              style={[styles.heroBanner, { backgroundColor: colors.surfaceMuted }]}
            >
              <TripNativeMap
                route={featuredTrip?.route ?? null}
                riders={featuredRiders}
                interactive={false}
              />
              <View style={[styles.activeBadge, { backgroundColor: "#14532D" }]}>
                <View style={styles.activeDot} />
                <Text style={styles.activeBadgeText}>Active</Text>
              </View>
            </Pressable>

            <View style={styles.heroBody}>
              <Text style={[styles.heroTitle, { color: colors.text }]}>{featured.name}</Text>
              <Text style={[styles.heroRoute, { color: colors.textSecondary }]} numberOfLines={1}>
                {featured.startName && featured.endName
                  ? `${featured.startName} → ${featured.endName}`
                  : featured.endName || featured.startName || "Open trip detail to set route"}
              </Text>
              <Text style={[styles.heroMeta, { color: colors.textMuted }]}>
                {[
                  featured.role === "organiser" ? "Organiser" : "Member",
                  featured.joinCode ? `Code ${featured.joinCode}` : null,
                  `Joined ${formatRelativeAge(featured.joinedAt)}`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </Text>

              <Button
                title="Open Map"
                icon={<MapIcon size={17} color="#FFFFFF" />}
                onPress={() => void openOnMap(featured.tripId)}
                style={{ marginTop: 6 }}
              />
            </View>
          </View>
        ) : !loading ? (
          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, alignItems: "center" }]}>
            <Compass size={34} color={colors.textMuted} />
            <Text style={[styles.emptyTitle, { color: colors.text }]}>No active rides yet</Text>
            <Text style={[styles.emptySub, { color: colors.textSecondary }]}>
              Create a private trip room or join friends with an invite code.
            </Text>
          </View>
        ) : null}

        {/* Side-by-side Create & Join buttons (exact mockup match!) */}
        <View style={styles.actionRow}>
          <Button
            title="Create Trip"
            icon={<Plus size={17} color="#FFFFFF" />}
            onPress={() => router.push("/trip/create")}
            style={{ flex: 1 }}
            compact={false}
          />
          <Button
            title="Join with Code"
            variant="outline"
            icon={<Ticket size={17} color={colors.text} />}
            onPress={() => router.push("/trip/join")}
            style={{ flex: 1 }}
          />
        </View>

        {/* Other Active / Upcoming rides */}
        {otherActive.length > 0 ? (
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>Upcoming</Text>
            {otherActive.map((trip) => (
              <Pressable
                key={trip.tripId}
                onPress={() => router.push(`/trip/${trip.tripId}`)}
                style={[styles.listCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
              >
                <View style={[styles.thumb, { backgroundColor: colors.primarySoft }]}>
                  <Compass size={22} color={colors.primary} />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={[styles.listTitle, { color: colors.text }]} numberOfLines={1}>
                    {trip.name}
                  </Text>
                  <Text style={[styles.listSub, { color: colors.textSecondary }]} numberOfLines={1}>
                    {trip.startName && trip.endName
                      ? `${trip.startName} → ${trip.endName}`
                      : "Private ride room"}
                  </Text>
                </View>
              </Pressable>
            ))}
          </View>
        ) : null}

        {/* Past Rides */}
        {pastTrips.length > 0 ? (
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>Past Rides</Text>
            {pastTrips.map((trip) => (
              <Pressable
                key={trip.tripId}
                onPress={() => router.push(`/trip/${trip.tripId}`)}
                style={[styles.listCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
              >
                <View style={[styles.thumb, { backgroundColor: colors.surfaceMuted }]}>
                  <MapIcon size={20} color={colors.textMuted} />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={[styles.listTitle, { color: colors.text }]} numberOfLines={1}>
                    {trip.name}
                  </Text>
                  <Text style={[styles.listSub, { color: colors.textSecondary }]} numberOfLines={1}>
                    {trip.startName && trip.endName
                      ? `${trip.startName} → ${trip.endName}`
                      : "Ended ride"}
                  </Text>
                </View>
                <Text style={[styles.endedTag, { color: colors.textMuted }]}>Ended</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: { padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xxxl },
  pageTitle: { fontSize: 30, fontWeight: "800", letterSpacing: -0.6 },
  centerBox: { paddingVertical: spacing.xxl, alignItems: "center" },
  card: {
    borderRadius: radii.xl,
    borderWidth: 1,
    padding: spacing.xl,
    gap: spacing.sm,
  },
  emptyTitle: { fontSize: 17, fontWeight: "700" },
  emptySub: { fontSize: 13.5, textAlign: "center", lineHeight: 19 },
  heroCard: {
    borderRadius: radii.xl,
    borderWidth: 1,
    overflow: "hidden",
  },
  heroBanner: {
    height: 126,
    alignItems: "center",
    justifyContent: "center",
  },
  activeBadge: {
    position: "absolute",
    top: 12,
    left: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
  },
  activeDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "#4ADE80" },
  activeBadgeText: { color: "#FFFFFF", fontSize: 12, fontWeight: "700" },
  heroBody: { padding: spacing.lg, gap: 4 },
  heroTitle: { fontSize: 21, fontWeight: "800", letterSpacing: -0.3 },
  heroRoute: { fontSize: 13.5, fontWeight: "500" },
  heroMeta: { fontSize: 12, marginBottom: 4 },
  actionRow: { flexDirection: "row", gap: spacing.sm },
  section: { gap: spacing.sm },
  sectionTitle: { fontSize: 18, fontWeight: "800" },
  listCard: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: radii.lg,
    borderWidth: 1,
    padding: spacing.md,
    gap: spacing.md,
  },
  thumb: {
    width: 48,
    height: 48,
    borderRadius: radii.md,
    alignItems: "center",
    justifyContent: "center",
  },
  listTitle: { fontSize: 15.5, fontWeight: "700" },
  listSub: { fontSize: 12.5 },
  endedTag: { fontSize: 12, fontWeight: "600" },
});
