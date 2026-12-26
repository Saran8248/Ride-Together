import React, { useState } from "react";
import {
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
import { Check, Copy, MapPin, Route as RouteIcon, Share2, ShieldCheck } from "lucide-react-native";
import { useAuth } from "@/features/auth/AuthContext";
import { useTheme } from "@/theme/ThemeContext";
import { callCreateTrip } from "@/lib/trips";
import { buildRoadRoute, searchPlaces } from "@/lib/routing";
import { formatJoinCode } from "@/lib/distance";
import { rememberSelectedTrip } from "@/features/trips/useUserTrips";
import { startTripSharing } from "@/features/location/locationService";
import { Button } from "@/components/ui/Button";
import { radii, spacing } from "@/theme/tokens";
import type { CreateTripResult, RoutePoint } from "@/types";

export default function CreateTripScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { colors } = useTheme();

  const [tripName, setTripName] = useState("");
  const [startQuery, setStartQuery] = useState("");
  const [startPoint, setStartPoint] = useState<RoutePoint | null>(null);
  const [startResults, setStartResults] = useState<RoutePoint[]>([]);

  const [destQuery, setDestQuery] = useState("");
  const [destPoint, setDestPoint] = useState<RoutePoint | null>(null);
  const [destResults, setDestResults] = useState<RoutePoint[]>([]);

  // Consent-first: OFF by default!
  const [shareOnOpen, setShareOnOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<CreateTripResult | null>(null);
  const [copied, setCopied] = useState(false);

  const handlePlaceSearch = async (which: "start" | "dest") => {
    const q = which === "start" ? startQuery : destQuery;
    if (q.trim().length < 3) return;
    try {
      const results = await searchPlaces(q);
      if (which === "start") setStartResults(results);
      else setDestResults(results);
    } catch {
      // Ignore transient search error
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
      let route = null;
      if (startPoint && destPoint) {
        route = await buildRoadRoute(startPoint, destPoint);
      } else if (startPoint || destPoint) {
        route = {
          start: startPoint,
          end: destPoint,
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

        {/* Grouped inline-labeled form card (exact mockup match!) */}
        <View style={[styles.formCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={[styles.formRow, { borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth }]}>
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

          <View style={[styles.formRow, { borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth }]}>
            <Text style={[styles.rowLabel, { color: colors.text }]}>Start</Text>
            <TextInput
              value={startQuery}
              onChangeText={(t) => {
                setStartQuery(t);
                setStartPoint(null);
              }}
              onSubmitEditing={() => void handlePlaceSearch("start")}
              returnKeyType="search"
              placeholder="Search start city"
              placeholderTextColor={colors.textMuted}
              style={[styles.rowInput, { color: colors.text }]}
              editable={!created}
            />
            <Pressable onPress={() => void handlePlaceSearch("start")} hitSlop={8}>
              <MapPin size={18} color={startPoint ? colors.primary : colors.textMuted} />
            </Pressable>
          </View>

          {startResults.map((p, idx) => (
            <Pressable
              key={`s-${idx}`}
              style={[styles.resultItem, { backgroundColor: colors.surfaceMuted }]}
              onPress={() => {
                setStartPoint(p);
                setStartQuery(p.name);
                setStartResults([]);
              }}
            >
              <MapPin size={14} color={colors.primary} />
              <Text style={{ color: colors.text, fontSize: 13.5, flex: 1 }}>{p.name}</Text>
            </Pressable>
          ))}

          <View style={styles.formRow}>
            <Text style={[styles.rowLabel, { color: colors.text }]}>Destination</Text>
            <TextInput
              value={destQuery}
              onChangeText={(t) => {
                setDestQuery(t);
                setDestPoint(null);
              }}
              onSubmitEditing={() => void handlePlaceSearch("dest")}
              returnKeyType="search"
              placeholder="Search destination"
              placeholderTextColor={colors.textMuted}
              style={[styles.rowInput, { color: colors.text }]}
              editable={!created}
            />
            <Pressable onPress={() => void handlePlaceSearch("dest")} hitSlop={8}>
              <RouteIcon size={18} color={destPoint ? colors.primary : colors.textMuted} />
            </Pressable>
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

        {/* Share my live location toggle card (exact mockup match!) */}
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

        {/* Joining code ready card (real code generated by Cloud Function!) */}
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
  resultItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: 10,
  },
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
