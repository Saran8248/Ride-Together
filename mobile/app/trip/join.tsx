import React, { useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Clock, PauseCircle, ShieldCheck } from "lucide-react-native";
import { useAuth } from "@/features/auth/AuthContext";
import { useTheme } from "@/theme/ThemeContext";
import { callJoinTrip, callPreviewTripByCode } from "@/lib/trips";
import { formatJoinCode, formatRoadDistance, normalizeJoinCode } from "@/lib/distance";
import { rememberSelectedTrip } from "@/features/trips/useUserTrips";
import { startTripSharing } from "@/features/location/locationService";
import { Button } from "@/components/ui/Button";
import { radii, spacing } from "@/theme/tokens";
import type { TripPreview } from "@/types";

export default function JoinTripScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ code?: string }>();
  const { user } = useAuth();
  const { colors } = useTheme();

  const [codeInput, setCodeInput] = useState(params.code ? formatJoinCode(params.code) : "");
  const [preview, setPreview] = useState<TripPreview | null>(null);
  const [checking, setChecking] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handlePreview = async () => {
    setError(null);
    setPreview(null);
    const normalized = normalizeJoinCode(codeInput);
    if (normalized.length !== 6) {
      setError("Enter the 6-character trip code from your organiser.");
      return;
    }

    setChecking(true);
    try {
      const res = await callPreviewTripByCode(normalized);
      setPreview(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not verify join code.");
    } finally {
      setChecking(false);
    }
  };

  const handleJoin = async (shareImmediately: boolean) => {
    if (!preview || !user) return;
    setError(null);
    setJoining(true);
    try {
      const normalized = normalizeJoinCode(codeInput);
      const res = await callJoinTrip(normalized);
      await rememberSelectedTrip(res.tripId);

      if (shareImmediately) {
        try {
          await startTripSharing(res.tripId, user.uid);
        } catch {
          // User can still view map if permission declined
        }
      }

      router.replace({ pathname: "/(tabs)/map", params: { tripId: res.tripId } });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not join trip.");
    } finally {
      setJoining(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.bg }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>Enter Trip Code</Text>

        {/* Code input card (matches mockup!) */}
        <View style={[styles.codeCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.codeCardLabel, { color: colors.textSecondary }]}>Code</Text>
          <TextInput
            value={codeInput}
            onChangeText={(t) => {
              setCodeInput(formatJoinCode(t));
              if (preview) setPreview(null);
            }}
            placeholder="ABC-123"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={7}
            style={[styles.codeInput, { color: colors.text }]}
          />
        </View>
        <Text style={[styles.helper, { color: colors.textSecondary }]}>
          Ask the ride organiser for the 6-character code.
        </Text>

        {!preview ? (
          <Button
            title="Check Code"
            variant="outline"
            loading={checking}
            onPress={() => void handlePreview()}
          />
        ) : null}

        {error ? <Text style={[styles.error, { color: colors.danger }]}>{error}</Text> : null}

        {/* Validated trip preview card */}
        {preview ? (
          <View style={[styles.previewCard, { backgroundColor: colors.surface, borderColor: colors.primary }]}>
            <Text style={[styles.previewTitle, { color: colors.text }]}>{preview.name}</Text>
            <Text style={[styles.previewMeta, { color: colors.textSecondary }]}>
              Organiser: {preview.organiserName} · {preview.memberCount}/{preview.maxMembers} riders
            </Text>
            {preview.startName || preview.endName ? (
              <Text style={[styles.previewMeta, { color: colors.textSecondary }]}>
                {preview.startName || "Start TBD"} → {preview.endName || "Destination TBD"}
                {preview.routeDistanceMeters
                  ? ` · ${formatRoadDistance(preview.routeDistanceMeters)}`
                  : ""}
              </Text>
            ) : null}
          </View>
        ) : null}

        {/* Exact 3-point consent card from mockup! */}
        <View style={[styles.consentCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.consentTitle, { color: colors.text }]}>
            Share your location with the group
          </Text>
          <Text style={[styles.consentSub, { color: colors.textSecondary }]}>
            Your live position is shared only with members of{" "}
            {preview ? preview.name : "this trip"} while you ride.
          </Text>

          <View style={[styles.ruleRow, { backgroundColor: colors.surfaceMuted }]}>
            <ShieldCheck size={18} color={colors.primary} />
            <Text style={[styles.ruleText, { color: colors.text }]}>Visible only to trip members</Text>
          </View>
          <View style={[styles.ruleRow, { backgroundColor: colors.surfaceMuted }]}>
            <PauseCircle size={18} color={colors.primary} />
            <Text style={[styles.ruleText, { color: colors.text }]}>
              Pause sharing anytime from the map
            </Text>
          </View>
          <View style={[styles.ruleRow, { backgroundColor: colors.surfaceMuted }]}>
            <Clock size={18} color={colors.primary} />
            <Text style={[styles.ruleText, { color: colors.text }]}>
              Stops automatically when the trip ends
            </Text>
          </View>
        </View>
      </ScrollView>

      {/* Bottom sticky CTAs */}
      {preview ? (
        <View
          style={[
            styles.stickyFooter,
            { backgroundColor: colors.surface, borderTopColor: colors.border },
          ]}
        >
          {preview.isFull && !preview.alreadyMember ? (
            <Text style={[styles.error, { color: colors.danger, textAlign: "center" }]}>
              This trip is full.
            </Text>
          ) : (
            <>
              <Button
                title={preview.alreadyMember ? "Open Trip Map" : "Join & Share Location"}
                loading={joining}
                onPress={() => void handleJoin(!preview.alreadyMember)}
              />
              {!preview.alreadyMember ? (
                <Button
                  title="Join Without Sharing (View Only)"
                  variant="ghost"
                  compact
                  disabled={joining}
                  onPress={() => void handleJoin(false)}
                />
              ) : null}
            </>
          )}
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { padding: spacing.lg, gap: spacing.md, paddingBottom: 140 },
  sectionLabel: { fontSize: 13, fontWeight: "600", marginLeft: 4 },
  codeCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: radii.xl,
    borderWidth: 1,
    paddingHorizontal: spacing.lg,
    minHeight: 58,
  },
  codeCardLabel: { fontSize: 15, fontWeight: "600" },
  codeInput: {
    fontSize: 21,
    fontWeight: "800",
    letterSpacing: 2,
    textAlign: "right",
    minWidth: 140,
  },
  helper: { fontSize: 12.5, paddingHorizontal: 4 },
  error: { fontSize: 13.5, fontWeight: "600" },
  previewCard: {
    borderRadius: radii.xl,
    borderWidth: 1.5,
    padding: spacing.lg,
    gap: 4,
  },
  previewTitle: { fontSize: 19, fontWeight: "800" },
  previewMeta: { fontSize: 13.5 },
  consentCard: {
    borderRadius: radii.xl,
    borderWidth: 1,
    padding: spacing.lg,
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  consentTitle: { fontSize: 18, fontWeight: "800" },
  consentSub: { fontSize: 13.5, lineHeight: 20, marginBottom: 4 },
  ruleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    borderRadius: radii.md,
    padding: spacing.md,
  },
  ruleText: { fontSize: 14, fontWeight: "600", flex: 1 },
  stickyFooter: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    padding: spacing.lg,
    paddingBottom: spacing.xl,
    borderTopWidth: 1,
    gap: spacing.xs,
  },
});
