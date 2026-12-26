import React, { useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  Camera,
  GeoJSONSource,
  Layer,
  Map as MapLibreMap,
  Marker,
  type CameraRef,
} from "@maplibre/maplibre-react-native";
import {
  Crosshair,
  Flag,
  Maximize2,
  Navigation,
  Play,
  X,
  AlertTriangle,
} from "lucide-react-native";
import { envState } from "@/lib/env";
import { colors, radii, spacing, typography } from "@/theme/tokens";
import { computeBounds, formatDirectDistance } from "@/utils/distance";
import {
  formatAccuracy,
  formatRelativeAge,
  formatSpeedKmh,
  freshnessLabel,
} from "@/utils/locationValidation";
import { getCurrentCoordsOnce } from "@/services/locationService";
import { openExternalNavigation } from "@/services/routingService";
import type { RiderWithLocation, Coordinates } from "@/types";
import type { TripRouteRow, TripSummary } from "@/types/database";
import { FreshnessBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";

interface TripMapViewProps {
  trip: TripSummary;
  riders: RiderWithLocation[];
  route: TripRouteRow | null;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return (parts[0] ?? "?").slice(0, 2).toUpperCase();
  return `${parts[0]?.[0] ?? ""}${parts[1]?.[0] ?? ""}`.toUpperCase();
}

export function TripMapView({ trip, riders, route }: TripMapViewProps) {
  const cameraRef = useRef<CameraRef | null>(null);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [mapFailed, setMapFailed] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const visibleRiders = useMemo(
    () => riders.filter((r) => r.location !== null),
    [riders]
  );

  const selectedRider = useMemo(
    () => visibleRiders.find((r) => r.userId === selectedUserId) ?? null,
    [visibleRiders, selectedUserId]
  );

  const initialCenter = useMemo<[number, number]>(() => {
    const firstRider = visibleRiders[0]?.location;
    if (firstRider) return [firstRider.longitude, firstRider.latitude];
    if (trip.start_lat !== null && trip.start_lng !== null) {
      return [trip.start_lng, trip.start_lat];
    }
    if (trip.destination_lat !== null && trip.destination_lng !== null) {
      return [trip.destination_lng, trip.destination_lat];
    }
    return [77.5946, 12.9716];
  }, []); // Computed ONCE on mount to avoid aggressive auto-zoom while riders move!

  const routeFeatureCollection = useMemo<GeoJSON.FeatureCollection | null>(() => {
    if (!route?.geometry?.coordinates || route.geometry.coordinates.length < 2) {
      return null;
    }
    return {
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          properties: {},
          geometry: {
            type: "LineString",
            coordinates: route.geometry.coordinates,
          },
        },
      ],
    };
  }, [route]);

  const handleCentreOnMe = async () => {
    setActionError(null);
    const selfRider = visibleRiders.find((r) => r.isSelf);
    if (selfRider?.location) {
      cameraRef.current?.easeTo({
        center: [selfRider.location.longitude, selfRider.location.latitude],
        zoom: 15,
        duration: 500,
      });
      return;
    }
    try {
      const coords = await getCurrentCoordsOnce();
      cameraRef.current?.easeTo({
        center: [coords.longitude, coords.latitude],
        zoom: 15,
        duration: 500,
      });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not read your GPS position.");
    }
  };

  const handleFitAllRiders = () => {
    setActionError(null);
    const points: Coordinates[] = [];
    for (const r of visibleRiders) {
      if (r.location) points.push({ latitude: r.location.latitude, longitude: r.location.longitude });
    }
    if (trip.start_lat !== null && trip.start_lng !== null) {
      points.push({ latitude: trip.start_lat, longitude: trip.start_lng });
    }
    if (trip.destination_lat !== null && trip.destination_lng !== null) {
      points.push({ latitude: trip.destination_lat, longitude: trip.destination_lng });
    }

    const bounds = computeBounds(points);
    if (!bounds) {
      setActionError("No active rider locations or trip coordinates to frame yet.");
      return;
    }

    cameraRef.current?.fitBounds(
      [bounds.sw[0], bounds.sw[1], bounds.ne[0], bounds.ne[1]],
      { padding: { top: 80, right: 60, bottom: 160, left: 60 }, duration: 600 }
    );
  };

  if (!envState.mapConfigured) {
    return (
      <View style={styles.fallback}>
        <AlertTriangle size={34} color={colors.accent} />
        <Text style={styles.fallbackTitle}>Map tile style not configured</Text>
        <Text style={styles.fallbackBody}>
          Set <Text style={styles.mono}>EXPO_PUBLIC_MAP_STYLE_URL</Text> in your{" "}
          <Text style={styles.mono}>.env</Text> file to a compliant MapLibre / OpenStreetMap-derived
          style provider (e.g., MapTiler, Stadia Maps, Protomaps, or self-hosted tiles).
        </Text>
        <Text style={styles.fallbackBody}>
          Live GPS updates continue safely in the Members list ({visibleRiders.length} rider
          {visibleRiders.length === 1 ? "" : "s"} with shared coordinates).
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <MapLibreMap
        style={styles.map}
        mapStyle={envState.config.mapStyleUrl}
        attribution
        attributionPosition={{ bottom: 12, left: 12 }}
        compass
        compassPosition={{ top: 12, left: 12 }}
        onPress={() => setSelectedUserId(null)}
        onDidFailLoadingMap={() => setMapFailed(true)}
        onDidFinishLoadingMap={() => setMapFailed(false)}
      >
        <Camera
          ref={cameraRef}
          initialViewState={{ center: initialCenter, zoom: visibleRiders.length > 0 ? 13 : 11 }}
        />

        {/* Shared road route polyline */}
        {routeFeatureCollection ? (
          <GeoJSONSource id="trip-route-source" data={routeFeatureCollection}>
            <Layer
              id="trip-route-casing"
              type="line"
              paint={{
                "line-color": "#0B0F14",
                "line-width": 7,
                "line-opacity": 0.65,
              }}
              layout={{ "line-cap": "round", "line-join": "round" }}
            />
            <Layer
              id="trip-route-line"
              type="line"
              paint={{
                "line-color": colors.info,
                "line-width": 4,
              }}
              layout={{ "line-cap": "round", "line-join": "round" }}
            />
          </GeoJSONSource>
        ) : null}

        {/* Start marker */}
        {trip.start_lat !== null && trip.start_lng !== null ? (
          <Marker id="trip-start" lngLat={[trip.start_lng, trip.start_lat]} anchor="bottom">
            <View style={[styles.endpointPin, { backgroundColor: colors.live }]}>
              <Play size={12} color={colors.bg} fill={colors.bg} />
            </View>
          </Marker>
        ) : null}

        {/* Destination marker */}
        {trip.destination_lat !== null && trip.destination_lng !== null ? (
          <Marker
            id="trip-destination"
            lngLat={[trip.destination_lng, trip.destination_lat]}
            anchor="bottom"
          >
            <View style={[styles.endpointPin, { backgroundColor: colors.danger }]}>
              <Flag size={13} color={colors.white} />
            </View>
          </Marker>
        ) : null}

        {/* Rider markers */}
        {visibleRiders.map((rider) => {
          const loc = rider.location!;
          const isStale = rider.freshness === "stale" || rider.freshness === "offline";
          const isSelected = rider.userId === selectedUserId;

          return (
            <Marker
              key={rider.userId}
              id={`rider-${rider.userId}`}
              lngLat={[loc.longitude, loc.latitude]}
              onPress={() => setSelectedUserId(rider.userId)}
            >
              <View style={styles.riderMarkerWrap}>
                <View
                  style={[
                    styles.riderPin,
                    {
                      backgroundColor: isStale ? colors.surface : rider.color,
                      borderColor: isSelected ? colors.white : isStale ? colors.stale : colors.bg,
                      borderStyle: isStale ? "dashed" : "solid",
                      opacity: isStale ? 0.78 : 1,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.riderPinText,
                      { color: isStale ? colors.stale : colors.bg },
                    ]}
                  >
                    {initials(rider.profile.display_name)}
                  </Text>
                </View>
                <View style={[styles.riderLabel, isStale && styles.riderLabelStale]}>
                  <Text style={styles.riderLabelText} numberOfLines={1}>
                    {rider.isSelf ? "You" : rider.profile.display_name}
                    {isStale ? " · Last known" : ""}
                  </Text>
                </View>
              </View>
            </Marker>
          );
        })}
      </MapLibreMap>

      {/* Tile failure warning */}
      {mapFailed ? (
        <View style={styles.topBanner}>
          <AlertTriangle size={16} color={colors.accent} />
          <Text style={styles.topBannerText}>
            Map tiles failed to load. Check internet connection or tile provider key.
          </Text>
        </View>
      ) : null}

      {/* Attribution notice */}
      <View style={styles.attributionPill}>
        <Text style={styles.attributionText}>{envState.config.mapAttribution}</Text>
      </View>

      {/* Controls: Centre on me & Fit all riders */}
      <View style={styles.controls}>
        <Pressable style={styles.controlBtn} onPress={handleCentreOnMe} accessibilityLabel="Centre on me">
          <Crosshair size={20} color={colors.text} />
        </Pressable>
        <Pressable style={styles.controlBtn} onPress={handleFitAllRiders} accessibilityLabel="Fit all riders">
          <Maximize2 size={20} color={colors.text} />
        </Pressable>
        {trip.destination_lat !== null && trip.destination_lng !== null ? (
          <Pressable
            style={[styles.controlBtn, { backgroundColor: colors.accent }]}
            onPress={() =>
              void openExternalNavigation(
                { latitude: trip.destination_lat!, longitude: trip.destination_lng! },
                trip.destination_label
              )
            }
            accessibilityLabel="Open navigation to destination"
          >
            <Navigation size={20} color={colors.accentText} />
          </Pressable>
        ) : null}
      </View>

      {actionError ? (
        <View style={styles.errorToast}>
          <Text style={styles.errorToastText}>{actionError}</Text>
        </View>
      ) : null}

      {/* Selected rider info sheet */}
      {selectedRider && selectedRider.location ? (
        <View style={styles.sheet}>
          <View style={styles.sheetHeader}>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={styles.sheetName}>
                {selectedRider.profile.display_name}
                {selectedRider.isSelf ? " (You)" : ""}
              </Text>
              <FreshnessBadge status={selectedRider.freshness} />
            </View>
            <Pressable
              onPress={() => setSelectedUserId(null)}
              style={styles.closeBtn}
              accessibilityLabel="Close rider details"
            >
              <X size={20} color={colors.textSecondary} />
            </Pressable>
          </View>

          <View style={styles.metricsRow}>
            <View style={styles.metricBox}>
              <Text style={styles.metricLabel}>Last update</Text>
              <Text style={styles.metricValue}>
                {formatRelativeAge(selectedRider.location.received_at)}
              </Text>
            </View>
            <View style={styles.metricBox}>
              <Text style={styles.metricLabel}>GPS accuracy</Text>
              <Text style={styles.metricValue}>
                {formatAccuracy(selectedRider.location.accuracy_m)}
              </Text>
            </View>
            <View style={styles.metricBox}>
              <Text style={styles.metricLabel}>
                {selectedRider.isSelf ? "Speed" : "Direct dist."}
              </Text>
              <Text style={styles.metricValue}>
                {selectedRider.isSelf
                  ? formatSpeedKmh(selectedRider.location.speed_mps) ?? "—"
                  : formatDirectDistance(selectedRider.directDistanceMeters)}
              </Text>
            </View>
          </View>

          {selectedRider.freshness === "stale" || selectedRider.freshness === "offline" ? (
            <Text style={styles.staleNote}>
              Showing last known location ({freshnessLabel(selectedRider.freshness)}). Signal or
              sharing updates may have paused.
            </Text>
          ) : null}
          {selectedRider.location.is_suspect ? (
            <Text style={styles.staleNote}>
              Flagged as suspect jump/accuracy reading — verify visually.
            </Text>
          ) : null}
          {!selectedRider.isSelf ? (
            <Text style={styles.directDisclaimer}>
              Direct distance is straight-line (as the crow flies), not road distance.
            </Text>
          ) : null}
          <Button
            title="Navigate to rider's last pin"
            variant="secondary"
            icon={<Navigation size={16} color={colors.text} />}
            onPress={() =>
              void openExternalNavigation(
                {
                  latitude: selectedRider.location!.latitude,
                  longitude: selectedRider.location!.longitude,
                },
                selectedRider.profile.display_name
              )
            }
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  map: { flex: 1 },
  fallback: {
    flex: 1,
    backgroundColor: colors.bg,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.xxl,
    gap: spacing.md,
  },
  fallbackTitle: { ...typography.title, textAlign: "center" },
  fallbackBody: { ...typography.body, color: colors.textSecondary, textAlign: "center" },
  mono: { fontFamily: "monospace", color: colors.accent },
  endpointPin: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
    borderColor: colors.bg,
    alignItems: "center",
    justifyContent: "center",
  },
  riderMarkerWrap: { alignItems: "center", gap: 2 },
  riderPin: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 2.5,
    alignItems: "center",
    justifyContent: "center",
  },
  riderPinText: { fontSize: 13, fontWeight: "800" },
  riderLabel: {
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.sm,
    paddingHorizontal: 6,
    paddingVertical: 2,
    maxWidth: 130,
  },
  riderLabelStale: {
    borderColor: colors.stale,
  },
  riderLabelText: {
    fontSize: 11,
    fontWeight: "700",
    color: colors.text,
  },
  controls: {
    position: "absolute",
    right: spacing.md,
    top: spacing.md,
    gap: spacing.sm,
  },
  controlBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  topBanner: {
    position: "absolute",
    top: spacing.md,
    left: spacing.md,
    right: 72,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderColor: colors.accent,
    borderWidth: 1,
    borderRadius: radii.md,
    padding: spacing.sm,
  },
  topBannerText: { flex: 1, fontSize: 12, color: colors.text },
  attributionPill: {
    position: "absolute",
    bottom: 10,
    right: spacing.md,
    backgroundColor: "rgba(11,15,20,0.8)",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.sm,
  },
  attributionText: { fontSize: 10, color: colors.textSecondary },
  errorToast: {
    position: "absolute",
    bottom: 42,
    left: spacing.md,
    right: spacing.md,
    backgroundColor: colors.dangerSoft,
    borderWidth: 1,
    borderColor: colors.danger,
    borderRadius: radii.md,
    padding: spacing.sm,
  },
  errorToastText: { color: colors.text, fontSize: 12, textAlign: "center" },
  sheet: {
    position: "absolute",
    left: spacing.md,
    right: spacing.md,
    bottom: spacing.lg,
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    padding: spacing.lg,
    gap: spacing.md,
  },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
  },
  sheetName: { ...typography.heading },
  closeBtn: { padding: 4 },
  metricsRow: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  metricBox: {
    flex: 1,
    backgroundColor: colors.bgElevated,
    borderRadius: radii.md,
    padding: spacing.sm,
    gap: 2,
  },
  metricLabel: { fontSize: 11, color: colors.textMuted, fontWeight: "600" },
  metricValue: { fontSize: 13, color: colors.text, fontWeight: "700" },
  staleNote: {
    fontSize: 12,
    color: colors.stale,
    lineHeight: 16,
  },
  directDisclaimer: {
    fontSize: 11,
    color: colors.textMuted,
  },
});
