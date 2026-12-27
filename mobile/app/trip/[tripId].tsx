import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import * as Clipboard from "expo-clipboard";
import { Copy, LogOut, Map as MapIcon, MapPin, Navigation, Play, Share2, Square, Pause } from "lucide-react-native";
import { useAuth } from "@/features/auth/AuthContext";
import { useTheme } from "@/theme/ThemeContext";
import { useTripRoom } from "@/features/trips/useTripRoom";
import { rememberSelectedTrip } from "@/features/trips/useUserTrips";
import { stopTripSharing } from "@/features/location/locationService";
import {
  callEndTrip,
  callLeaveTrip,
  callUpdateRideStatus,
  getCachedTripJoinCode,
} from "@/lib/trips";
import { formatJoinCode, formatRoadDistance } from "@/lib/distance";
import { openExternalNavigation } from "@/lib/routing";
import { TripNativeMap } from "@/components/map/TripNativeMap";
import { RiderRow } from "@/components/ui/RiderRow";
import { Button } from "@/components/ui/Button";
import { radii, spacing } from "@/theme/tokens";

export default function TripDetailScreen() {
  const router = useRouter();
  const { tripId, code } = useLocalSearchParams<{ tripId: string; code?: string }>();
  const { user } = useAuth();
  const { colors } = useTheme();
  const { trip, riders, sharingLiveCount, isOrganiser, loading, error } = useTripRoom(tripId);

  const [cachedCode, setCachedCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (tripId) {
      void getCachedTripJoinCode(tripId).then(setCachedCode);
    }
  }, [tripId]);

  const activeJoinCode =
    (code ? formatJoinCode(code) : null) ||
    (trip?.joinCode ? formatJoinCode(trip.joinCode) : null) ||
    cachedCode;

  const handleCopy = async () => {
    if (!activeJoinCode) return;
    await Clipboard.setStringAsync(activeJoinCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleShare = async () => {
    if (!trip) return;
    const message = activeJoinCode
      ? `Join my RideTogether trip "${trip.name}" with code: ${activeJoinCode}`
      : `Let's ride together on RideTogether: "${trip.name}"`;
    await Share.share({ message });
  };

  const handleRideAction = async (action: "start" | "pause" | "resume") => {
    if (!trip) return;
    setBusy(true);
    try {
      await callUpdateRideStatus(trip.tripId, action);
    } catch (err) {
      Alert.alert("Action failed", err instanceof Error ? err.message : "Could not update ride");
    } finally {
      setBusy(false);
    }
  };

  const handleEndTrip = () => {
    if (!trip || !user) return;
    Alert.alert("End this trip?", "All active sharing stops and live pins are cleared immediately.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "End Trip",
        style: "destructive",
        onPress: async () => {
          setBusy(true);
          try {
            await stopTripSharing(trip.tripId, user.uid);
            await callEndTrip(trip.tripId);
          } catch (err) {
            Alert.alert("Could not end trip", err instanceof Error ? err.message : "Error");
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
  };

  const handleLeaveTrip = () => {
    if (!trip || !user) return;
    Alert.alert("Leave trip?", "Your location sharing stops immediately and you lose access to this room.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Leave",
        style: "destructive",
        onPress: async () => {
          setBusy(true);
          try {
            await stopTripSharing(trip.tripId, user.uid);
            await callLeaveTrip(trip.tripId);
            router.replace("/(tabs)/trips");
          } catch (err) {
            Alert.alert("Could not leave trip", err instanceof Error ? err.message : "Error");
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
  };

  const handleOpenMap = async () => {
    if (!trip) return;
    await rememberSelectedTrip(trip.tripId);
    router.push({ pathname: "/(tabs)/map", params: { tripId: trip.tripId } });
  };

  if (loading) {
    return (
      <View style={[styles.center, { backgroundColor: colors.bg }]}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (error || !trip) {
    return (
      <View style={[styles.center, { backgroundColor: colors.bg }]}>
        <Text style={{ color: colors.danger, fontSize: 15, fontWeight: "600", textAlign: "center" }}>
          {error || "Trip not found or you are no longer a member."}
        </Text>
        <Button title="Back to Trips" variant="outline" onPress={() => router.replace("/(tabs)/trips")} />
      </View>
    );
  }

  const organiser = riders.find((r) => r.member.role === "organiser");
  const distText = trip.route?.distanceMeters ? formatRoadDistance(trip.route.distanceMeters) : null;

  return (
    <View style={[styles.screen, { backgroundColor: colors.bg }]}>
      <Stack.Screen
        options={{
          title: "Trip Detail",
          headerRight: () => (
            <Pressable onPress={() => void handleShare()} style={{ padding: 6 }}>
              <Share2 size={20} color={colors.text} />
            </Pressable>
          ),
        }}
      />

      <ScrollView contentContainerStyle={styles.container}>
        {/* Embedded map preview banner */}
        <View style={[styles.mapBanner, { borderColor: colors.border }]}>
          <TripNativeMap route={trip.route} riders={riders} interactive={false} />
        </View>

        {/* Trip title & meta */}
        <View style={{ gap: 4 }}>
          <Text style={[styles.metaLine, { color: colors.textSecondary }]}>
            {[distText, organiser ? `Organiser: ${organiser.member.displayName}` : null]
              .filter(Boolean)
              .join(" · ") || "Private trip room"}
          </Text>
          <Text style={[styles.title, { color: colors.text }]}>{trip.name}</Text>
          <View style={styles.routePinRow}>
            <MapPin size={15} color={colors.primary} />
            <Text style={[styles.routePinText, { color: colors.textSecondary }]}>
              {trip.route?.start?.name && trip.route?.end?.name
                ? `${trip.route.start.name} → ${trip.route.end.name}`
                : trip.route?.end?.name || trip.route?.start?.name || "Route not configured yet"}
            </Text>
          </View>
        </View>

        {/* Joining Code card — ALWAYS visible for organiser & joined members (matches mockup!) */}
        {activeJoinCode ? (
          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.codeLabel, { color: colors.textSecondary }]}>Joining code</Text>
            <View style={styles.codeRow}>
              <Text style={[styles.codeValue, { color: colors.text }]}>{activeJoinCode}</Text>
              <View style={styles.codeBtns}>
                <Button
                  title={copied ? "Copied" : "Copy Code"}
                  variant="outline"
                  compact
                  icon={<Copy size={14} color={colors.text} />}
                  onPress={() => void handleCopy()}
                />
                <Button
                  title="Share"
                  compact
                  icon={<Share2 size={14} color="#FFFFFF" />}
                  onPress={() => void handleShare()}
                />
              </View>
            </View>
            <Text style={[styles.codeNote, { color: colors.textMuted }]}>
              Anyone with this code can join the ride and opt in to sharing their live location.
            </Text>
          </View>
        ) : (
          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.codeLabel, { color: colors.textSecondary }]}>Joining code</Text>
            <Text style={[styles.codeNote, { color: colors.textSecondary }]}>
              This trip was created before code saving was enabled. Create a new trip to keep its
              joining code visible here at all times.
            </Text>
          </View>
        )}

        {/* Organiser ride controls */}
        {isOrganiser && trip.status === "active" ? (
          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>Organiser controls</Text>
            <View style={styles.ctrlRow}>
              {trip.rideStatus === "started" ? (
                <Button
                  title="Pause Ride"
                  variant="outline"
                  icon={<Pause size={16} color={colors.text} />}
                  loading={busy}
                  onPress={() => void handleRideAction("pause")}
                  style={{ flex: 1 }}
                />
              ) : (
                <Button
                  title={trip.rideStatus === "paused" ? "Resume Ride" : "Start Ride"}
                  icon={<Play size={16} color="#FFFFFF" />}
                  loading={busy}
                  onPress={() => void handleRideAction(trip.rideStatus === "paused" ? "resume" : "start")}
                  style={{ flex: 1 }}
                />
              )}
              <Button
                title="End Trip"
                variant="danger"
                icon={<Square size={14} color="#FFFFFF" />}
                loading={busy}
                onPress={handleEndTrip}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        ) : null}

        {/* Riders list card (matches mockup!) */}
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.ridersHeader}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              Riders ({riders.length})
            </Text>
            <Text style={[styles.sharingCount, { color: colors.primary }]}>
              {sharingLiveCount} sharing live
            </Text>
          </View>
          {riders.map((rider, idx) => (
            <RiderRow key={rider.member.uid} rider={rider} showDivider={idx < riders.length - 1} />
          ))}
        </View>

        <Button
          title="Leave Trip"
          variant="outline"
          icon={<LogOut size={16} color={colors.text} />}
          onPress={handleLeaveTrip}
          disabled={busy}
        />
      </ScrollView>

      {/* Bottom sticky CTA (exact mockup match + Google Maps turn-by-turn!) */}
      <View
        style={[
          styles.stickyFooter,
          { backgroundColor: colors.surface, borderTopColor: colors.border, gap: spacing.xs },
        ]}
      >
        <View style={{ flexDirection: "row", gap: spacing.sm }}>
          <Button
            title="Live Map"
            icon={<MapIcon size={17} color="#FFFFFF" />}
            onPress={() => void handleOpenMap()}
            style={{ flex: 1 }}
          />
          {trip.route?.end ? (
            <Button
              title="Navigate"
              variant="outline"
              icon={<Navigation size={16} color={colors.primary} />}
              onPress={() =>
                void openExternalNavigation(
                  { latitude: trip.route!.end!.latitude, longitude: trip.route!.end!.longitude },
                  trip.route!.end!.name
                )
              }
              style={{ flex: 1 }}
            />
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: spacing.xl, gap: spacing.md },
  container: { padding: spacing.lg, gap: spacing.lg, paddingBottom: 110 },
  mapBanner: {
    height: 156,
    borderRadius: radii.xl,
    overflow: "hidden",
    borderWidth: 1,
  },
  metaLine: { fontSize: 12.5, fontWeight: "500" },
  title: { fontSize: 25, fontWeight: "800", letterSpacing: -0.4 },
  routePinRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  routePinText: { fontSize: 13.5, flex: 1 },
  card: {
    borderRadius: radii.xl,
    borderWidth: 1,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  codeLabel: { fontSize: 12.5, fontWeight: "600" },
  codeRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
    flexWrap: "wrap",
  },
  codeValue: { fontSize: 24, fontWeight: "800", letterSpacing: 2 },
  codeBtns: { flexDirection: "row", gap: spacing.xs },
  codeNote: { fontSize: 12.5, lineHeight: 18 },
  ctrlRow: { flexDirection: "row", gap: spacing.sm },
  ridersHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  sectionTitle: { fontSize: 17, fontWeight: "800" },
  sharingCount: { fontSize: 13, fontWeight: "700" },
  stickyFooter: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    padding: spacing.lg,
    paddingBottom: spacing.xl,
    borderTopWidth: 1,
  },
});
