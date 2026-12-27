import React, { useEffect, useRef, useState } from "react";
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import {
  ArrowRight,
  Crosshair,
  Layers,
  Maximize2,
  Navigation,
  Pause,
  Radio,
} from "lucide-react-native";
import { useAuth } from "@/features/auth/AuthContext";
import { useTheme } from "@/theme/ThemeContext";
import { useUserTrips, getRememberedTripId, rememberSelectedTrip } from "@/features/trips/useUserTrips";
import { useTripRoom } from "@/features/trips/useTripRoom";
import {
  getCurrentCoordsOnce,
  startTripSharing,
  stopTripSharing,
} from "@/features/location/locationService";
import { LocationDisclosureModal } from "@/features/location/LocationDisclosureModal";
import {
  TripNativeMap,
  type MapLayerMode,
  type TripNativeMapHandle,
} from "@/components/map/TripNativeMap";
import { RiderRow } from "@/components/ui/RiderRow";
import { Button } from "@/components/ui/Button";
import { formatRoadDistance } from "@/lib/distance";
import { openExternalNavigation } from "@/lib/routing";
import { radii, spacing } from "@/theme/tokens";

export default function LiveMapScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { tripId: paramTripId } = useLocalSearchParams<{ tripId?: string }>();
  const { user } = useAuth();
  const { colors } = useTheme();
  const { trips } = useUserTrips();
  const mapRef = useRef<TripNativeMapHandle | null>(null);

  const [selectedTripId, setSelectedTripId] = useState<string | null>(paramTripId ?? null);
  const [disclosureOpen, setDisclosureOpen] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [layerMode, setLayerMode] = useState<MapLayerMode>("street");

  useEffect(() => {
    if (paramTripId) {
      setSelectedTripId(paramTripId);
      void rememberSelectedTrip(paramTripId);
      return;
    }
    void getRememberedTripId().then((remembered) => {
      if (remembered) setSelectedTripId(remembered);
    });
  }, [paramTripId]);

  const activeTripSummary =
    trips.find((t) => t.tripId === selectedTripId && t.status === "active") ??
    trips.find((t) => t.status === "active") ??
    null;

  const { trip, riders, myMember } = useTripRoom(activeTripSummary?.tripId ?? null);
  const isSharing = Boolean(myMember?.sharingEnabled);

  const handleToggleSharing = async () => {
    if (!trip || !user) return;
    if (isSharing) {
      setToggling(true);
      try {
        await stopTripSharing(trip.tripId, user.uid);
      } finally {
        setToggling(false);
      }
      return;
    }
    setDisclosureOpen(true);
  };

  const handleConfirmStartSharing = async () => {
    if (!trip || !user) return;
    setToggling(true);
    try {
      const res = await startTripSharing(trip.tripId, user.uid);
      setDisclosureOpen(false);
      if (res.warning) Alert.alert("Location sharing active", res.warning);
    } catch (err) {
      setDisclosureOpen(false);
      Alert.alert("Could not share location", err instanceof Error ? err.message : "Permission error");
    } finally {
      setToggling(false);
    }
  };

  const handleCenterOnMe = async () => {
    const me = riders.find((r) => r.isCurrentUser && r.location);
    if (me?.location) {
      mapRef.current?.centerOn({ latitude: me.location.latitude, longitude: me.location.longitude });
      return;
    }
    try {
      const coords = await getCurrentCoordsOnce();
      mapRef.current?.centerOn(coords);
    } catch (err) {
      Alert.alert("Location unavailable", err instanceof Error ? err.message : "Enable GPS.");
    }
  };

  if (!activeTripSummary) {
    return (
      <View style={[styles.empty, { backgroundColor: colors.bg }]}>
        <Text style={[styles.emptyTitle, { color: colors.text }]}>No active ride on map</Text>
        <Text style={[styles.emptySub, { color: colors.textSecondary }]}>
          Create a new trip or join a friend&apos;s ride with their 6-character code to see everyone on the live map.
        </Text>
        <View style={styles.emptyActions}>
          <Button title="+ Create Trip" onPress={() => router.push("/trip/create")} />
          <Button title="Join with Code" variant="outline" onPress={() => router.push("/trip/join")} />
        </View>
      </View>
    );
  }

  const routeSubtitle = [
    trip?.route?.start?.name && trip?.route?.end?.name
      ? `${trip.route.start.name} → ${trip.route.end.name}`
      : trip?.route?.end?.name || trip?.route?.start?.name || "Route not set yet",
    trip?.route?.distanceMeters ? formatRoadDistance(trip.route.distanceMeters) : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <TripNativeMap
        mapRef={mapRef}
        route={trip?.route ?? null}
        riders={riders}
        bottomInset={240}
        layerMode={layerMode}
        onSelectRider={(uid) => {
          const found = riders.find((r) => r.member.uid === uid && r.location);
          if (found?.location) {
            mapRef.current?.centerOn({
              latitude: found.location.latitude,
              longitude: found.location.longitude,
            });
          }
        }}
      />

      {/* Top floating trip pill + Pause/Share pill (matches mockup!) */}
      <View style={[styles.topBar, { top: insets.top + 10 }]}>
        <Pressable
          onPress={() => router.push(`/trip/${activeTripSummary.tripId}`)}
          style={[
            styles.tripPill,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={[styles.tripDot, { backgroundColor: colors.primary }]} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.tripPillTitle, { color: colors.text }]} numberOfLines={1}>
              {trip?.name || activeTripSummary.name}
            </Text>
            <Text style={[styles.tripPillMeta, { color: colors.textSecondary }]} numberOfLines={1}>
              {[
                trip?.joinCode || activeTripSummary.joinCode || null,
                `${riders.length} rider${riders.length === 1 ? "" : "s"}`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </Text>
          </View>
        </Pressable>

        <Pressable
          onPress={() => void handleToggleSharing()}
          disabled={toggling}
          style={[
            styles.sharePill,
            { backgroundColor: isSharing ? colors.primary : colors.surface, borderColor: colors.primary },
          ]}
        >
          {isSharing ? (
            <Pause size={13} color="#FFFFFF" fill="#FFFFFF" />
          ) : (
            <Radio size={13} color={colors.primary} />
          )}
          <Text style={[styles.sharePillText, { color: isSharing ? "#FFFFFF" : colors.primary }]}>
            {isSharing ? "Pause" : "Share"}
          </Text>
        </Pressable>
      </View>

      {/* Right floating map controls */}
      <View style={[styles.mapControls, { top: insets.top + 78 }]}>
        <Pressable
          onPress={() => void handleCenterOnMe()}
          style={[styles.ctrlBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
          accessibilityLabel="Centre on me"
        >
          <Crosshair size={19} color={colors.text} />
        </Pressable>
        <Pressable
          onPress={() => mapRef.current?.fitAll()}
          style={[styles.ctrlBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
          accessibilityLabel="Fit all riders"
        >
          <Maximize2 size={19} color={colors.text} />
        </Pressable>
        <Pressable
          onPress={() => setLayerMode((m) => (m === "street" ? "satellite" : "street"))}
          style={[
            styles.ctrlBtn,
            {
              backgroundColor: layerMode === "satellite" ? colors.primarySoft : colors.surface,
              borderColor: layerMode === "satellite" ? colors.primary : colors.border,
            },
          ]}
          accessibilityLabel="Toggle street or satellite map"
        >
          <Layers size={19} color={layerMode === "satellite" ? colors.primary : colors.text} />
        </Pressable>
        {trip?.route?.end ? (
          <Pressable
            onPress={() =>
              void openExternalNavigation(
                { latitude: trip.route!.end!.latitude, longitude: trip.route!.end!.longitude },
                trip.route!.end!.name
              )
            }
            style={[styles.ctrlBtn, { backgroundColor: colors.primary, borderColor: colors.primary }]}
            accessibilityLabel="Open navigation"
          >
            <Navigation size={18} color="#FFFFFF" />
          </Pressable>
        ) : null}
      </View>

      {/* Bottom rounded sheet: Riders on route (matches mockup!) */}
      <View
        style={[
          styles.sheet,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <View style={[styles.handle, { backgroundColor: colors.borderStrong }]} />

        <View style={styles.sheetHeader}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.sheetTitle, { color: colors.text }]}>Riders on route</Text>
            <Text style={[styles.sheetSub, { color: colors.textSecondary }]} numberOfLines={1}>
              {routeSubtitle}
            </Text>
          </View>
          <Pressable
            onPress={() => router.push(`/trip/${activeTripSummary.tripId}`)}
            style={styles.detailsLink}
          >
            <Text style={[styles.detailsText, { color: colors.primary }]}>Details</Text>
            <ArrowRight size={14} color={colors.primary} />
          </Pressable>
        </View>

        <ScrollView style={styles.riderScroll} showsVerticalScrollIndicator={false}>
          {riders.length === 0 ? (
            <Text style={[styles.noRiders, { color: colors.textMuted }]}>
              Waiting for riders to join this trip...
            </Text>
          ) : (
            riders.map((rider, idx) => (
              <RiderRow
                key={rider.member.uid}
                rider={rider}
                showDivider={idx < riders.length - 1}
                onPress={() => {
                  if (rider.location) {
                    mapRef.current?.centerOn({
                      latitude: rider.location.latitude,
                      longitude: rider.location.longitude,
                    });
                  }
                }}
              />
            ))
          )}
        </ScrollView>
      </View>

      <LocationDisclosureModal
        visible={disclosureOpen}
        tripName={trip?.name || activeTripSummary.name}
        loading={toggling}
        onAccept={() => void handleConfirmStartSharing()}
        onCancel={() => setDisclosureOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  empty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.xxl,
    gap: spacing.md,
  },
  emptyTitle: { fontSize: 22, fontWeight: "800", textAlign: "center" },
  emptySub: { fontSize: 14.5, lineHeight: 21, textAlign: "center" },
  emptyActions: { width: "100%", gap: spacing.sm, marginTop: spacing.md },
  topBar: {
    position: "absolute",
    left: spacing.md,
    right: spacing.md,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  tripPill: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderRadius: radii.pill,
    borderWidth: 1,
    shadowColor: "#000",
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  tripDot: { width: 8, height: 8, borderRadius: 4 },
  tripPillTitle: { fontSize: 13.5, fontWeight: "700" },
  tripPillMeta: { fontSize: 11.5 },
  sharePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: radii.pill,
    borderWidth: 1.5,
    shadowColor: "#000",
    shadowOpacity: 0.1,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  sharePillText: { fontSize: 13.5, fontWeight: "700" },
  mapControls: {
    position: "absolute",
    right: spacing.md,
    gap: spacing.sm,
  },
  ctrlBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOpacity: 0.08,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  sheet: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: "48%",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.lg,
    shadowColor: "#000",
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: -2 },
    elevation: 8,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    alignSelf: "center",
    marginBottom: spacing.md,
  },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.sm,
    marginBottom: spacing.xs,
  },
  sheetTitle: { fontSize: 18, fontWeight: "800" },
  sheetSub: { fontSize: 12.5, marginTop: 1 },
  detailsLink: { flexDirection: "row", alignItems: "center", gap: 3, paddingTop: 2 },
  detailsText: { fontSize: 13, fontWeight: "700" },
  riderScroll: { maxHeight: 220 },
  noRiders: { fontSize: 13.5, paddingVertical: spacing.lg, textAlign: "center" },
});
