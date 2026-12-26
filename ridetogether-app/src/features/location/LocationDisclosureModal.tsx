import React from "react";
import { Modal, ScrollView, StyleSheet, Text, View } from "react-native";
import { ShieldCheck, MapPin, BellRing, Hand } from "lucide-react-native";
import { colors, radii, spacing, typography } from "@/theme/tokens";
import { Button } from "@/components/ui/Button";

interface LocationDisclosureModalProps {
  visible: boolean;
  tripTitle: string;
  loading?: boolean;
  onCancel: () => void;
  onAccept: () => void;
}

/**
 * Prominent disclosure shown BEFORE requesting Android foreground/background location permissions.
 * Satisfies Blueprint Section 5.1 & 8.4 (Google Play background location disclosure rules).
 */
export function LocationDisclosureModal({
  visible,
  tripTitle,
  loading = false,
  onCancel,
  onAccept,
}: LocationDisclosureModalProps) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <ScrollView contentContainerStyle={styles.content}>
            <View style={styles.iconCircle}>
              <ShieldCheck size={28} color={colors.accent} />
            </View>
            <Text style={styles.title}>Share location for this trip?</Text>
            <Text style={styles.subtitle}>
              You are opting in to share your live GPS coordinates with joined members of{" "}
              <Text style={styles.bold}>{tripTitle}</Text>.
            </Text>

            <View style={styles.bullet}>
              <MapPin size={18} color={colors.live} />
              <Text style={styles.bulletText}>
                <Text style={styles.bold}>Background access: </Text>
                RideTogether collects location data even when the screen is locked or the app is in
                the background so your teammates can see you during this active ride.
              </Text>
            </View>

            <View style={styles.bullet}>
              <BellRing size={18} color={colors.accent} />
              <Text style={styles.bulletText}>
                <Text style={styles.bold}>Visible notification: </Text>
                Android displays a persistent notification whenever tracking is active. We never
                track automatically on login or outside an active trip.
              </Text>
            </View>

            <View style={styles.bullet}>
              <Hand size={18} color={colors.info} />
              <Text style={styles.bulletText}>
                <Text style={styles.bold}>You stay in control: </Text>
                Stop sharing anytime in one tap, or leave the trip to revoke access and delete your
                active coordinate immediately.
              </Text>
            </View>

            <Text style={styles.disclaimer}>
              Platform note: Android battery optimization, poor signal, or force-stopping the app
              may interrupt updates. Tracking is not guaranteed after force-stop or device shutdown.
              Do not operate this app while riding.
            </Text>
          </ScrollView>

          <View style={styles.actions}>
            <Button
              title="Allow & start sharing"
              variant="success"
              loading={loading}
              onPress={onAccept}
            />
            <Button
              title="Not now (view only)"
              variant="secondary"
              disabled={loading}
              onPress={onCancel}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: "center",
    padding: spacing.lg,
  },
  sheet: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    maxHeight: "88%",
    overflow: "hidden",
  },
  content: {
    padding: spacing.xl,
    gap: spacing.md,
  },
  iconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.accentSoft,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
  },
  title: {
    ...typography.title,
    textAlign: "center",
  },
  subtitle: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: "center",
  },
  bold: {
    color: colors.text,
    fontWeight: "700",
  },
  bullet: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.md,
    backgroundColor: colors.bgElevated,
    padding: spacing.md,
    borderRadius: radii.md,
  },
  bulletText: {
    flex: 1,
    fontSize: 13.5,
    lineHeight: 19,
    color: colors.textSecondary,
  },
  disclaimer: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.textMuted,
    textAlign: "center",
  },
  actions: {
    padding: spacing.lg,
    paddingTop: spacing.sm,
    gap: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
});
