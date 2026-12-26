import React, { useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ShieldCheck, Users } from "lucide-react-native";
import { previewInviteCode, redeemInviteCode } from "@/services/tripService";
import { extractInviteCodeFromInput } from "@/utils/invite";
import { joinCodeSchema, toReadableError } from "@/utils/validation";
import { useAuth } from "@/features/auth/AuthContext";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { TripStatusBadge } from "@/components/ui/Badge";
import { ConfigWarningBanner } from "@/components/ui/Feedback";
import { Input } from "@/components/ui/Input";
import { colors, radii, spacing, typography } from "@/theme/tokens";
import type { InvitePreviewResult } from "@/types/database";

export default function JoinTripScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ code?: string }>();
  const { configured, configError } = useAuth();

  const [codeInput, setCodeInput] = useState(
    params.code ? extractInviteCodeFromInput(params.code) : ""
  );
  const [preview, setPreview] = useState<InvitePreviewResult | null>(null);
  const [checking, setChecking] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (params.code) {
      setCodeInput(extractInviteCodeFromInput(params.code));
    }
  }, [params.code]);

  const handlePreview = async () => {
    setError(null);
    setPreview(null);
    const cleaned = extractInviteCodeFromInput(codeInput);
    const parsed = joinCodeSchema.safeParse(cleaned);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Invalid invite code.");
      return;
    }

    setChecking(true);
    try {
      const result = await previewInviteCode(cleaned);
      setPreview(result);
    } catch (err) {
      setError(toReadableError(err, "Invite code could not be verified."));
    } finally {
      setChecking(false);
    }
  };

  const handleConfirmJoin = async () => {
    setError(null);
    const cleaned = extractInviteCodeFromInput(codeInput);
    setJoining(true);
    try {
      const res = await redeemInviteCode(cleaned);
      router.replace(`/trip/${res.trip_id}`);
    } catch (err) {
      setError(toReadableError(err, "Could not join this trip room."));
    } finally {
      setJoining(false);
    }
  };

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
    >
      {!configured && configError ? <ConfigWarningBanner message={configError} /> : null}

      <Card>
        <Text style={styles.title}>Join a private trip room</Text>
        <Text style={styles.subtitle}>
          Enter the invite code or paste the invite link shared by your trip host. You can preview
          the room before joining.
        </Text>

        <Input
          label="Invite code or link"
          value={codeInput}
          onChangeText={(text) => {
            setCodeInput(text);
            if (preview) setPreview(null);
          }}
          placeholder="e.g. AB34K-9MQTZ"
          autoCapitalize="characters"
          autoCorrect={false}
        />

        {error ? <Text style={styles.errorText}>{error}</Text> : null}

        <Button
          title="Check invite code"
          variant="secondary"
          onPress={handlePreview}
          loading={checking}
          disabled={!configured}
        />
      </Card>

      {preview ? (
        <Card>
          <View style={styles.rowBetween}>
            <TripStatusBadge status={preview.status} />
            <View style={styles.countPill}>
              <Users size={14} color={colors.textSecondary} />
              <Text style={styles.countText}>
                {preview.member_count} / {preview.max_members}
              </Text>
            </View>
          </View>

          <Text style={styles.title}>{preview.title}</Text>
          <Text style={styles.meta}>Hosted by {preview.host_name}</Text>
          {preview.start_label || preview.destination_label ? (
            <Text style={styles.meta}>
              Route: {preview.start_label || "TBD"} → {preview.destination_label || "TBD"}
            </Text>
          ) : null}

          <View style={styles.consentBox}>
            <ShieldCheck size={18} color={colors.live} />
            <Text style={styles.consentText}>
              Joining does <Text style={styles.bold}>NOT</Text> turn on GPS sharing. Your location
              stays private until you explicitly opt in inside the trip room.
            </Text>
          </View>

          {preview.already_member ? (
            <Button
              title="Open trip room"
              variant="primary"
              onPress={() => router.replace(`/trip/${preview.trip_id}`)}
            />
          ) : preview.is_full ? (
            <Text style={styles.errorText}>This trip room is full and cannot accept more riders.</Text>
          ) : (
            <Button
              title="Join trip room"
              variant="success"
              onPress={handleConfirmJoin}
              loading={joining}
            />
          )}
        </Card>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  container: { padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xxxl },
  title: { ...typography.title },
  subtitle: { ...typography.body, color: colors.textSecondary },
  meta: { ...typography.caption },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  countPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.bgElevated,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.pill,
  },
  countText: { fontSize: 12, fontWeight: "700", color: colors.textSecondary },
  consentBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
    backgroundColor: colors.liveSoft,
    borderWidth: 1,
    borderColor: colors.live,
    borderRadius: radii.md,
    padding: spacing.md,
  },
  consentText: { flex: 1, fontSize: 13, lineHeight: 19, color: colors.text },
  bold: { fontWeight: "700" },
  errorText: { color: colors.danger, fontSize: 13, fontWeight: "600" },
});
