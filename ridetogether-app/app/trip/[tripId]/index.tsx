import React, { useCallback, useEffect, useState } from "react";
import { Alert, RefreshControl, ScrollView, Share, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as Clipboard from "expo-clipboard";
import {
  Ban,
  CheckCircle2,
  Copy,
  KeyRound,
  LogOut,
  Map as MapIcon,
  Navigation,
  Play,
  Radio,
  Route,
  Users,
} from "lucide-react-native";
import { useTripRoom } from "@/features/trips/useTripRoom";
import { LocationDisclosureModal } from "@/features/location/LocationDisclosureModal";
import {
  getTrackingStatus,
  startTripLocationSharing,
  stopTripLocationSharing,
} from "@/services/locationService";
import {
  leaveTrip,
  regenerateInviteCode,
  revokeInviteCode,
  saveTripRoute,
  setTripStatus,
} from "@/services/tripService";
import { calculateRoadRoute, openExternalNavigation } from "@/services/routingService";
import { buildInviteDeepLink } from "@/utils/invite";
import { formatDuration, formatRoadDistance } from "@/utils/distance";
import { formatRelativeAge } from "@/utils/locationValidation";
import { toReadableError } from "@/utils/validation";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Badge, TripStatusBadge } from "@/components/ui/Badge";
import { ErrorState, LoadingScreen } from "@/components/ui/Feedback";
import { colors, radii, spacing, typography } from "@/theme/tokens";
import type { ActiveTrackingState } from "@/types";

export default function TripRoomScreen() {
  const router = useRouter();
  const { tripId } = useLocalSearchParams<{ tripId: string }>();
  const { trip, route, riders, myMember, isHost, loading, error, realtimeState, refresh } =
    useTripRoom(tripId);

  const [disclosureOpen, setDisclosureOpen] = useState(false);
  const [togglingShare, setTogglingShare] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [latestCode, setLatestCode] = useState<string | null>(null);
  const [trackingState, setTrackingState] = useState<ActiveTrackingState | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const loadTracking = useCallback(async () => {
    const state = await getTrackingStatus();
    setTrackingState(state && state.tripId === tripId ? state : null);
  }, [tripId]);

  useEffect(() => {
    void loadTracking();
    const timer = setInterval(() => void loadTracking(), 5_000);
    return () => clearInterval(timer);
  }, [loadTracking]);

  if (loading) {
    return <LoadingScreen message="Opening trip room..." />;
  }

  if (error || !trip) {
    return (
      <View style={styles.centerWrap}>
        <ErrorState
          title="Trip room unavailable"
          message={error ?? "This trip room could not be loaded."}
          onRetry={refresh}
        />
        <Button title="Back to trips" variant="secondary" onPress={() => router.replace("/(tabs)/trips")} />
      </View>
    );
  }

  const isSharing = Boolean(myMember?.sharing_enabled);
  const liveCount = riders.filter((r) => r.freshness === "live").length;
  const staleCount = riders.filter((r) => r.freshness === "stale" || r.freshness === "offline").length;
  const hasStartAndDest =
    trip.start_lat !== null &&
    trip.start_lng !== null &&
    trip.destination_lat !== null &&
    trip.destination_lng !== null;

  const handleStartSharingConfirmed = async () => {
    setTogglingShare(true);
    setActionError(null);
    try {
      const result = await startTripLocationSharing(trip.id);
      setDisclosureOpen(false);
      await Promise.all([refresh(), loadTracking()]);
      if (result.warning) {
        Alert.alert("Location sharing active with notice", result.warning);
      }
    } catch (err) {
      setDisclosureOpen(false);
      setActionError(toReadableError(err, "Could not start location sharing."));
    } finally {
      setTogglingShare(false);
    }
  };

  const handleStopSharing = async () => {
    setTogglingShare(true);
    setActionError(null);
    try {
      await stopTripLocationSharing(trip.id);
      await Promise.all([refresh(), loadTracking()]);
    } catch (err) {
      setActionError(toReadableError(err, "Could not stop location sharing."));
    } finally {
      setTogglingShare(false);
    }
  };

  const handleTripStatus = (nextStatus: "active" | "completed" | "cancelled") => {
    const label =
      nextStatus === "active"
        ? "Start this trip? Riders will then be able to opt in to live location sharing."
        : nextStatus === "completed"
          ? "Complete this trip? All active sharing stops and live coordinates are cleared immediately."
          : "Cancel this trip? All active sharing stops and the invite code is revoked.";

    Alert.alert("Update trip status", label, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Confirm",
        style: nextStatus === "cancelled" ? "destructive" : "default",
        onPress: async () => {
          setBusyAction(nextStatus);
          setActionError(null);
          try {
            if (nextStatus !== "active") {
              await stopTripLocationSharing(trip.id);
            }
            await setTripStatus(trip.id, nextStatus);
            await refresh();
          } catch (err) {
            setActionError(toReadableError(err));
          } finally {
            setBusyAction(null);
          }
        },
      },
    ]);
  };

  const handleCalculateRoute = async () => {
    if (!hasStartAndDest) return;
    setBusyAction("route");
    setActionError(null);
    try {
      const calc = await calculateRoadRoute(
        { latitude: trip.start_lat!, longitude: trip.start_lng! },
        { latitude: trip.destination_lat!, longitude: trip.destination_lng! }
      );
      await saveTripRoute(trip.id, calc);
      await refresh();
    } catch (err) {
      setActionError(toReadableError(err, "Could not calculate road route."));
    } finally {
      setBusyAction(null);
    }
  };

  const handleRegenerateCode = async () => {
    setBusyAction("regen");
    setActionError(null);
    try {
      const res = await regenerateInviteCode(trip.id);
      setLatestCode(res.invite_code);
      await refresh();
    } catch (err) {
      setActionError(toReadableError(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleRevokeCode = () => {
    Alert.alert(
      "Revoke invite code?",
      "No one else will be able to join using the current invite code until you generate a new one.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Revoke",
          style: "destructive",
          onPress: async () => {
            setBusyAction("revoke");
            try {
              await revokeInviteCode(trip.id);
              setLatestCode(null);
              await refresh();
            } catch (err) {
              setActionError(toReadableError(err));
            } finally {
              setBusyAction(null);
            }
          },
        },
      ]
    );
  };

  const handleLeaveTrip = () => {
    Alert.alert(
      "Leave this trip?",
      "Your live location sharing will stop immediately and you will lose access to this private trip room.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Leave trip",
          style: "destructive",
          onPress: async () => {
            setBusyAction("leave");
            try {
              await stopTripLocationSharing(trip.id);
              await leaveTrip(trip.id);
              router.replace("/(tabs)/trips");
            } catch (err) {
              setActionError(toReadableError(err));
            } finally {
              setBusyAction(null);
            }
          },
        },
      ]
    );
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    await Promise.all([refresh(), loadTracking()]);
    setRefreshing(false);
  };

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.container}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={colors.accent} />
      }
    >
      {/* Header & lifecycle status */}
      <Card>
        <View style={styles.rowBetween}>
          <TripStatusBadge status={trip.status} />
          <Badge
            label={
              realtimeState === "connected"
                ? "Realtime OK"
                : realtimeState === "error"
                  ? "Offline"
                  : "Connecting..."
            }
            tone={
              realtimeState === "connected"
                ? "live"
                : realtimeState === "error"
                  ? "danger"
                  : "neutral"
            }
          />
        </View>
        <Text style={styles.title}>{trip.title}</Text>
        {trip.note ? <Text style={styles.note}>{trip.note}</Text> : null}

        <View style={styles.statsRow}>
          <View style={styles.statBox}>
            <Text style={styles.statVal}>{riders.length}</Text>
            <Text style={styles.statLbl}>Riders</Text>
          </View>
          <View style={styles.statBox}>
            <Text style={[styles.statVal, { color: colors.live }]}>{liveCount}</Text>
            <Text style={styles.statLbl}>Live</Text>
          </View>
          <View style={styles.statBox}>
            <Text style={[styles.statVal, { color: staleCount > 0 ? colors.stale : colors.text }]}>
              {staleCount}
            </Text>
            <Text style={styles.statLbl}>Stale / Offline</Text>
          </View>
        </View>

        <View style={styles.row}>
          <Button
            title="Live map"
            icon={<MapIcon size={18} color={colors.accentText} />}
            onPress={() => router.push(`/trip/${trip.id}/map`)}
            style={{ flex: 1 }}
          />
          <Button
            title={`Riders (${riders.length})`}
            variant="secondary"
            icon={<Users size={18} color={colors.text} />}
            onPress={() => router.push(`/trip/${trip.id}/members`)}
            style={{ flex: 1 }}
          />
        </View>
      </Card>

      {actionError ? (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{actionError}</Text>
        </View>
      ) : null}

      {/* Consent-based GPS sharing panel */}
      <Card>
        <View style={styles.rowBetween}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Radio size={18} color={isSharing ? colors.live : colors.textMuted} />
            <Text style={styles.sectionTitle}>Your live location</Text>
          </View>
          <Badge label={isSharing ? "Sharing ON" : "Sharing OFF"} tone={isSharing ? "live" : "neutral"} />
        </View>

        {trip.status === "waiting" ? (
          <Text style={styles.caption}>
            Location sharing unlocks once the host starts the trip. You never share automatically.
          </Text>
        ) : trip.status === "active" ? (
          <>
            <Text style={styles.caption}>
              {isSharing
                ? "Android foreground service shows a persistent notification while sharing. Tap Stop anytime."
                : "You are viewing this trip only. Tap below to explicitly share your GPS with joined riders."}
            </Text>
            {isSharing && trackingState ? (
              <View style={styles.diagBox}>
                <Text style={styles.diagLine}>
                  Last upload: {trackingState.lastUploadedAt ? formatRelativeAge(trackingState.lastUploadedAt) : "Waiting for first GPS fix"}
                </Text>
                {trackingState.pendingRetryCount > 0 ? (
                  <Text style={styles.diagWarn}>
                    Queued offline retries: {trackingState.pendingRetryCount}
                  </Text>
                ) : null}
                {trackingState.lastError ? (
                  <Text style={styles.diagWarn}>{trackingState.lastError}</Text>
                ) : null}
              </View>
            ) : null}
            <Button
              title={isSharing ? "Stop sharing location" : "Start sharing location"}
              variant={isSharing ? "danger" : "success"}
              loading={togglingShare}
              onPress={isSharing ? handleStopSharing : () => setDisclosureOpen(true)}
            />
          </>
        ) : (
          <Text style={styles.caption}>
            This trip is {trip.status}. Location sharing is stopped and active coordinates are
            cleared.
          </Text>
        )}
      </Card>

      {/* Route & external navigation handoff */}
      <Card>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Route size={18} color={colors.info} />
          <Text style={styles.sectionTitle}>Route & navigation</Text>
        </View>
        <Text style={styles.routeLine}>Start: {trip.start_label || "Not set"}</Text>
        <Text style={styles.routeLine}>Destination: {trip.destination_label || "Not set"}</Text>

        {route ? (
          <View style={styles.routeStats}>
            <Text style={styles.routeMetric}>
              Road distance: {formatRoadDistance(route.distance_m)}
            </Text>
            <Text style={styles.routeMetric}>
              Est. drive time: {formatDuration(route.duration_s)}
            </Text>
            <Text style={styles.microNote}>
              Provider: {route.provider} (verify terms & conditions for production use)
            </Text>
          </View>
        ) : (
          <Text style={styles.caption}>No calculated road route saved yet.</Text>
        )}

        <View style={styles.row}>
          {isHost && hasStartAndDest && (trip.status === "waiting" || trip.status === "active") ? (
            <Button
              title={route ? "Refresh route" : "Calculate route"}
              variant="secondary"
              loading={busyAction === "route"}
              onPress={handleCalculateRoute}
              style={{ flex: 1 }}
            />
          ) : null}
          {trip.destination_lat !== null && trip.destination_lng !== null ? (
            <Button
              title="Open navigation"
              variant="primary"
              icon={<Navigation size={16} color={colors.accentText} />}
              onPress={() =>
                void openExternalNavigation(
                  { latitude: trip.destination_lat!, longitude: trip.destination_lng! },
                  trip.destination_label
                )
              }
              style={{ flex: 1 }}
            />
          ) : null}
        </View>
      </Card>

      {/* Host controls */}
      {isHost && (trip.status === "waiting" || trip.status === "active") ? (
        <Card>
          <Text style={styles.sectionTitle}>Host controls</Text>

          {trip.status === "waiting" ? (
            <Button
              title="Start trip"
              variant="success"
              icon={<Play size={16} color={colors.bg} />}
              loading={busyAction === "active"}
              onPress={() => handleTripStatus("active")}
            />
          ) : (
            <Button
              title="Complete trip"
              variant="primary"
              icon={<CheckCircle2 size={16} color={colors.accentText} />}
              loading={busyAction === "completed"}
              onPress={() => handleTripStatus("completed")}
            />
          )}

          <Button
            title="Cancel trip"
            variant="danger"
            icon={<Ban size={16} color={colors.white} />}
            loading={busyAction === "cancelled"}
            onPress={() => handleTripStatus("cancelled")}
          />

          <View style={styles.divider} />

          <Text style={styles.caption}>
            Invite code status:{" "}
            {trip.invite_revoked_at
              ? "Revoked"
              : `Expires ${formatRelativeAge(trip.invite_expires_at)}`}
          </Text>
          {latestCode ? (
            <View style={styles.codeBox}>
              <Text style={styles.codeText}>{latestCode}</Text>
              <View style={styles.row}>
                <Button
                  title="Copy"
                  variant="secondary"
                  icon={<Copy size={15} color={colors.text} />}
                  onPress={() => void Clipboard.setStringAsync(latestCode)}
                  style={{ flex: 1 }}
                />
                <Button
                  title="Share"
                  variant="secondary"
                  onPress={() =>
                    void Share.share({
                      message: `Join "${trip.title}" on RideTogether: ${latestCode}\n${buildInviteDeepLink(latestCode)}`,
                    })
                  }
                  style={{ flex: 1 }}
                />
              </View>
            </View>
          ) : null}

          <View style={styles.row}>
            <Button
              title="New invite code"
              variant="secondary"
              icon={<KeyRound size={15} color={colors.text} />}
              loading={busyAction === "regen"}
              onPress={handleRegenerateCode}
              style={{ flex: 1 }}
            />
            {!trip.invite_revoked_at ? (
              <Button
                title="Revoke code"
                variant="secondary"
                loading={busyAction === "revoke"}
                onPress={handleRevokeCode}
                style={{ flex: 1 }}
              />
            ) : null}
          </View>
        </Card>
      ) : null}

      {/* Leave room */}
      {!isHost || trip.status === "completed" || trip.status === "cancelled" ? (
        <Button
          title="Leave trip room"
          variant="secondary"
          icon={<LogOut size={16} color={colors.text} />}
          loading={busyAction === "leave"}
          onPress={handleLeaveTrip}
        />
      ) : (
        <Text style={styles.microNote}>
          As host, complete or cancel the trip before leaving so the room is properly closed.
        </Text>
      )}

      <LocationDisclosureModal
        visible={disclosureOpen}
        tripTitle={trip.title}
        loading={togglingShare}
        onCancel={() => setDisclosureOpen(false)}
        onAccept={() => void handleStartSharingConfirmed()}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  container: { padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xxxl },
  centerWrap: { flex: 1, backgroundColor: colors.bg, justifyContent: "center", padding: spacing.xl, gap: spacing.lg },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: spacing.sm },
  row: { flexDirection: "row", gap: spacing.sm },
  title: { ...typography.title },
  note: { ...typography.body, color: colors.textSecondary },
  sectionTitle: { ...typography.heading },
  caption: { ...typography.caption },
  microNote: { fontSize: 11.5, color: colors.textMuted, lineHeight: 16 },
  statsRow: { flexDirection: "row", gap: spacing.sm },
  statBox: {
    flex: 1,
    backgroundColor: colors.bgElevated,
    borderRadius: radii.md,
    padding: spacing.md,
    alignItems: "center",
  },
  statVal: { fontSize: 22, fontWeight: "800", color: colors.text },
  statLbl: { fontSize: 12, color: colors.textMuted, fontWeight: "600" },
  diagBox: {
    backgroundColor: colors.bgElevated,
    borderRadius: radii.md,
    padding: spacing.md,
    gap: 4,
  },
  diagLine: { fontSize: 12.5, color: colors.textSecondary },
  diagWarn: { fontSize: 12.5, color: colors.stale },
  routeLine: { ...typography.bodyBold, fontSize: 14 },
  routeStats: {
    backgroundColor: colors.bgElevated,
    borderRadius: radii.md,
    padding: spacing.md,
    gap: 4,
  },
  routeMetric: { fontSize: 14, color: colors.text, fontWeight: "600" },
  divider: { height: 1, backgroundColor: colors.border },
  codeBox: {
    backgroundColor: colors.bgElevated,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.accent,
    padding: spacing.md,
    gap: spacing.sm,
    alignItems: "center",
  },
  codeText: { fontSize: 22, fontWeight: "800", letterSpacing: 2.5, color: colors.accent },
  errorBanner: {
    backgroundColor: colors.dangerSoft,
    borderWidth: 1,
    borderColor: colors.danger,
    borderRadius: radii.md,
    padding: spacing.md,
  },
  errorText: { color: colors.text, fontSize: 13 },
});
