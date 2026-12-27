import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import * as Clipboard from "expo-clipboard";
import * as Location from "expo-location";
import {
  Check,
  Copy,
  LocateFixed,
  MapPin,
  Route as RouteIcon,
  Share2,
  ShieldCheck,
} from "lucide-react-native";
import { useAuth } from "@/features/auth/AuthContext";
import { useTheme } from "@/theme/ThemeContext";
import { callCreateTrip } from "@/lib/trips";
import { buildRoadRoute, searchPlaces } from "@/lib/routing";
import { formatJoinCode, formatRoadDistance } from "@/lib/distance";
import { rememberSelectedTrip } from "@/features/trips/useUserTrips";
import { getCurrentCoordsOnce, startTripSharing } from "@/features/location/locationService";
import { Button } from "@/components/ui/Button";
import { radii, spacing } from "@/theme/tokens";
import type { CreateTripResult, RoutePoint, TripRoute } from "@/types";

export default function CreateTripScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { colors } = useTheme();
  const destInputRef = useRef<React.ComponentRef<typeof TextInput> | null>(null);

  const [tripName, setTripName] = useState("");
  const [startQuery, setStartQuery] = useState("");
  const [startPoint, setStartPoint] = useState<RoutePoint | null>(null);
  const [startResults, setStartResults] = useState<RoutePoint[]>([]);
  const [locatingStart, setLocatingStart] = useState(false);

  const [destQuery, setDestQuery] = useState("");
  const [destPoint, setDestPoint] = useState<RoutePoint | null>(null);
  const [destResults, setDestResults] = useState<RoutePoint[]>([]);
  const [searchingDest, setSearchingDest] = useState(false);

  const [routePreview, setRoutePreview] = useState<TripRoute | null>(null);

  // Consent-first: OFF by default!
  const [shareOnOpen, setShareOnOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<CreateTripResult | null>(null);
  const [copied, setCopied] = useState(false);

  // Debounced live autocomplete for Start (only when not already selected)
  useEffect(() => {
    if (created || startPoint || startQuery.trim().length < 3) {
      setStartResults([]);
      return;
    }
    const timer = setTimeout(() => {
      void searchPlaces(startQuery)
        .then(setStartResults)
        .catch(() => setStartResults([]));
    }, 400);
    return () => clearTimeout(timer);
  }, [startQuery, startPoint, created]);

  // Debounced live autocomplete for Destination (biased near Start if picked!)
  useEffect(() => {
    if (created || destPoint || destQuery.trim().length < 3) {
      setDestResults([]);
      return;
    }
    const timer = setTimeout(() => {
      setSearchingDest(true);
      void searchPlaces(destQuery, startPoint)
        .then(setDestResults)
        .catch(() => setDestResults([]))
        .finally(() => setSearchingDest(false));
    }, 400);
    return () => clearTimeout(timer);
  }, [destQuery, destPoint, startPoint, created]);

  // Calculate accurate road-following preview as soon as both points are pinned
  useEffect(() => {
    if (!startPoint || !destPoint) {
      setRoutePreview(null);
      return;
    }
    let cancelled = false;
    void buildRoadRoute(startPoint, destPoint)
      .then((route) => {
        if (!cancelled) setRoutePreview(route);
      })
      .catch(() => {
        if (!cancelled) setRoutePreview(null);
      });
    return () => {
      cancelled = true;
    };
  }, [startPoint, destPoint]);

  const handleUseMyCurrentLocation = async () => {
    if (created) return;
    setError(null);
    setLocatingStart(true);
    try {
      const coords = await getCurrentCoordsOnce();
      let label = "Current Location";
      try {
        const rev = await Location.reverseGeocodeAsync({
          latitude: coords.latitude,
          longitude: coords.longitude,
        });
        const first = rev[0];
        if (first) {
          const parts = [first.name, first.district || first.city, first.region].filter(
            (v): v is string => Boolean(v?.trim())
          );
          const unique = Array.from(new Set(parts));
          if (unique.length > 0) {
            label = unique.slice(0, 2).join(", ").slice(0, 80);
          }
        }
      } catch {
        // Keep clean "Current Location" label if reverse geocode fails
      }

      const pt: RoutePoint = {
        name: label,
        latitude: coords.latitude,
        longitude: coords.longitude,
      };
      setStartPoint(pt);
      setStartQuery(label);
      setStartResults([]);

      // Move focus straight to Destination so rider immediately enters where they're going!
      setTimeout(() => destInputRef.current?.focus(), 120);
    } catch (err) {
      Alert.alert(
        "Location unavailable",
        err instanceof Error ? err.message : "Enable GPS permission and try again."
      );
    } finally {
      setLocatingStart(false);
    }
  };

  const handleCreate = async () => {
    setError(null);
    if (tripName.trim().length < 3) {
      setError("Enter a trip name of at least 3 characters.");
      return;
    }

    setSubmitting(true);
    try {
      // Auto-resolve typed Start/Destination if rider didn't tap a dropdown suggestion
      let finalStart = startPoint;
      let finalDest = destPoint;

      if (!finalStart && startQuery.trim().length >= 3) {
        const found = await searchPlaces(startQuery).catch(() => []);
        finalStart = found[0] ?? null;
      }
      if (!finalDest && destQuery.trim().length >= 3) {
        const found = await searchPlaces(destQuery, finalStart).catch(() => []);
        finalDest = found[0] ?? null;
      }

      if (startQuery.trim().length > 0 && !finalStart) {
        setError("Could not find the start location. Tap 'Use my current location' or pick a suggestion.");
        setSubmitting(false);
        return;
      }
      if (destQuery.trim().length > 0 && !finalDest) {
        setError("Could not find that destination. Pick a place from the suggestion list.");
        setSubmitting(false);
        return;
      }

      let route: TripRoute | null = null;
      if (finalStart && finalDest) {
        if (
          routePreview &&
          routePreview.start?.latitude === finalStart.latitude &&
          routePreview.end?.latitude === finalDest.latitude &&
          routePreview.polyline.length > 2
        ) {
          route = routePreview;
        } else {
          route = await buildRoadRoute(finalStart, finalDest);
        }
      } else if (finalStart || finalDest) {
        route = {
          start: finalStart,
          end: finalDest,
          distanceMeters: null,
          durationSeconds: null,
          polyline: [],
        };
      }

      const result = await callCreateTrip({
        name: tripName.trim(),
        route,
      });

      await rememberSelectedTrip(result.tripId);
      setCreated(result);

      if (shareOnOpen && user) {
        try {
          await startTripSharing(result.tripId, user.uid);
        } catch (locErr) {
          Alert.alert(
            "Trip created (sharing paused)",
            locErr instanceof Error ? locErr.message : "Enable GPS permission later on the map."
          );
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create trip.");
    } finally {
      setSubmitting(false);
    }
  };

  const formattedCode = created ? formatJoinCode(created.joinCode) : "";

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.bg }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <Text style={[styles.groupLabel, { color: colors.textSecondary }]}>Trip details</Text>

        {/* Grouped inline-labeled form card */}
        <View style={[styles.formCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View
            style={[
              styles.formRow,
              { borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth },
            ]}
          >
            <Text style={[styles.rowLabel, { color: colors.text }]}>Trip name</Text>
            <TextInput
              value={tripName}
              onChangeText={setTripName}
              placeholder="e.g. Coastal Ridge Loop"
              placeholderTextColor={colors.textMuted}
              style={[styles.rowInput, { color: colors.text }]}
              editable={!created}
            />
          </View>

          <View style={styles.formRow}>
            <Text style={[styles.rowLabel, { color: colors.text }]}>Start</Text>
            <TextInput
              value={startQuery}
              onChangeText={(t) => {
                setStartQuery(t);
                setStartPoint(null);
              }}
              placeholder="Search start or tap GPS"
              placeholderTextColor={colors.textMuted}
              style={[styles.rowInput, { color: colors.text }]}
              editable={!created}
            />
            <MapPin size={18} color={startPoint ? colors.primary : colors.textMuted} />
          </View>

          {/* Direct one-tap "Use my current location" button right under Start */}
          {!created ? (
            <View
              style={[
                styles.gpsRow,
                { borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth },
              ]}
            >
              <Pressable
                onPress={() => void handleUseMyCurrentLocation()}
                disabled={locatingStart}
                style={({ pressed }) => [
                  styles.gpsChip,
                  {
                    backgroundColor: colors.primarySoft,
                    opacity: pressed || locatingStart ? 0.75 : 1,
                  },
                ]}
              >
                {locatingStart ? (
                  <ActivityIndicator size="small" color={colors.primary} />
                ) : (
                  <LocateFixed size={15} color={colors.primary} />
                )}
                <Text style={[styles.gpsChipText, { color: colors.primary }]}>
                  {locatingStart ? "Finding GPS..." : "Use my current location"}
                </Text>
              </Pressable>
            </View>
          ) : null}

          {startResults.map((p, idx) => (
            <Pressable
              key={`s-${idx}`}
              style={[styles.resultItem, { backgroundColor: colors.surfaceMuted }]}
              onPress={() => {
                setStartPoint(p);
                setStartQuery(p.name);
                setStartResults([]);
                setTimeout(() => destInputRef.current?.focus(), 100);
              }}
            >
              <MapPin size={14} color={colors.primary} />
              <Text style={{ color: colors.text, fontSize: 13.5, flex: 1 }}>{p.name}</Text>
            </Pressable>
          ))}

          <View style={styles.formRow}>
            <Text style={[styles.rowLabel, { color: colors.text }]}>Destination</Text>
            <TextInput
              ref={destInputRef}
              value={destQuery}
              onChangeText={(t) => {
                setDestQuery(t);
                setDestPoint(null);
              }}
              placeholder="Enter destination"
              placeholderTextColor={colors.textMuted}
              style={[styles.rowInput, { color: colors.text }]}
              editable={!created}
            />
            {searchingDest ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <RouteIcon size={18} color={destPoint ? colors.primary : colors.textMuted} />
            )}
          </View>

          {destResults.map((p, idx) => (
            <Pressable
              key={`d-${idx}`}
              style={[styles.resultItem, { backgroundColor: colors.surfaceMuted }]}
              onPress={() => {
                setDestPoint(p);
                setDestQuery(p.name);
                setDestResults([]);
              }}
            >
              <MapPin size={14} color={colors.danger} />
              <Text style={{ color: colors.text, fontSize: 13.5, flex: 1 }}>{p.name}</Text>
            </Pressable>
          ))}
        </View>

        {routePreview?.distanceMeters ? (
          <View
            style={[
              styles.routeBadge,
              { backgroundColor: colors.primarySoft, borderColor: colors.primary },
            ]}
          >
            <RouteIcon size={16} color={colors.primary} />
            <Text style={[styles.routeBadgeText, { color: colors.primary }]}>
              Road route locked · {formatRoadDistance(routePreview.distanceMeters)} (
              {routePreview.polyline.length} road turn points)
            </Text>
          </View>
        ) : null}

        {/* Share my live location toggle card */}
        <View style={[styles.toggleCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <ShieldCheck size={20} color={colors.primary} />
          <Text style={[styles.toggleLabel, { color: colors.text }]}>Share my live location</Text>
          <Switch
            value={shareOnOpen}
            onValueChange={setShareOnOpen}
            disabled={Boolean(created)}
            trackColor={{ false: colors.borderStrong, true: colors.primary }}
            thumbColor="#FFFFFF"
          />
        </View>
        <Text style={[styles.helperText, { color: colors.textSecondary }]}>
          Only riders who join with your code can see your position. Sharing stays OFF unless you
          turn it on, and you can pause anytime.
        </Text>

        {error ? <Text style={[styles.error, { color: colors.danger }]}>{error}</Text> : null}

        {/* Joining code ready card */}
        {created ? (
          <View style={[styles.readyCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={[styles.checkCircle, { backgroundColor: colors.primarySoft }]}>
              <Check size={22} color={colors.primary} strokeWidth={3} />
            </View>
            <Text style={[styles.readyLabel, { color: colors.textSecondary }]}>Joining code ready</Text>
            <Text style={[styles.readyCode, { color: colors.text }]}>{formattedCode}</Text>
            <Text style={[styles.readyHint, { color: colors.textMuted }]}>
              Share this code with riders so they can join the group map.
            </Text>
            <View style={styles.readyActions}>
              <Button
                title={copied ? "Copied" : "Copy"}
                variant="outline"
                compact
                icon={<Copy size={15} color={colors.text} />}
                onPress={async () => {
                  await Clipboard.setStringAsync(formattedCode);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1800);
                }}
                style={{ flex: 1 }}
              />
              <Button
                title="Share"
                variant="outline"
                compact
                icon={<Share2 size={15} color={colors.text} />}
                onPress={() =>
                  void Share.share({
                    message: `Join my RideTogether trip "${created.name}" with code: ${formattedCode}`,
                  })
                }
                style={{ flex: 1 }}
              />
            </View>
          </View>
        ) : null}
      </ScrollView>

      {/* Bottom sticky CTA */}
      <View
        style={[
          styles.stickyFooter,
          { backgroundColor: colors.surface, borderTopColor: colors.border },
        ]}
      >
        {created ? (
          <Button
            title="Open Map"
            onPress={() =>
              router.replace({ pathname: "/(tabs)/map", params: { tripId: created.tripId } })
            }
          />
        ) : (
          <Button
            title={shareOnOpen ? "Create & Share Location" : "Create Trip"}
            loading={submitting}
            onPress={() => void handleCreate()}
          />
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { padding: spacing.lg, gap: spacing.md, paddingBottom: 110 },
  groupLabel: { fontSize: 13, fontWeight: "600", marginLeft: 4 },
  formCard: {
    borderRadius: radii.xl,
    borderWidth: 1,
    overflow: "hidden",
  },
  formRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.lg,
    minHeight: 54,
    gap: spacing.sm,
  },
  rowLabel: { fontSize: 15, fontWeight: "600", width: 92 },
  rowInput: { flex: 1, fontSize: 15, textAlign: "right" },
  gpsRow: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
    alignItems: "flex-end",
  },
  gpsChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radii.pill,
  },
  gpsChipText: {
    fontSize: 13,
    fontWeight: "700",
  },
  resultItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: 11,
  },
  routeBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  routeBadgeText: { fontSize: 12.5, fontWeight: "700", flex: 1 },
  toggleCard: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: radii.xl,
    borderWidth: 1,
    paddingHorizontal: spacing.lg,
    minHeight: 58,
    gap: spacing.sm,
  },
  toggleLabel: { flex: 1, fontSize: 15, fontWeight: "600" },
  helperText: { fontSize: 12.5, lineHeight: 18, paddingHorizontal: 4 },
  error: { fontSize: 13.5, fontWeight: "600" },
  readyCard: {
    borderRadius: radii.xl,
    borderWidth: 1,
    padding: spacing.xl,
    alignItems: "center",
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  checkCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  readyLabel: { fontSize: 13.5, fontWeight: "600" },
  readyCode: { fontSize: 30, fontWeight: "800", letterSpacing: 2.5 },
  readyHint: { fontSize: 12.5, textAlign: "center" },
  readyActions: { flexDirection: "row", gap: spacing.sm, width: "100%", marginTop: 4 },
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
