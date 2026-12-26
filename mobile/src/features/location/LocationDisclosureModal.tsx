import React from "react";
import { Modal, StyleSheet, Text, View } from "react-native";
import { Clock, PauseCircle, ShieldCheck } from "lucide-react-native";
import { useTheme } from "@/theme/ThemeContext";
import { radii, spacing } from "@/theme/tokens";
import { Button } from "@/components/ui/Button";

interface Props {
  visible: boolean;
  tripName: string;
  loading?: boolean;
  onAccept: () => void;
  onCancel: () => void;
}

export function LocationDisclosureModal({
  visible,
  tripName,
  loading = false,
  onAccept,
  onCancel,
}: Props) {
  const { colors } = useTheme();

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={[styles.backdrop, { backgroundColor: colors.overlay }]}>
        <View style={[styles.sheet, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.title, { color: colors.text }]}>Share your location with the group</Text>
          <Text style={[styles.sub, { color: colors.textSecondary }]}>
            Your live GPS position is shared only with joined members of{" "}
            <Text style={{ fontWeight: "700", color: colors.text }}>{tripName}</Text> while you ride
            — including when the screen is locked if you allow background access.
          </Text>

          <View style={[styles.ruleBox, { backgroundColor: colors.surfaceMuted }]}>
            <View style={styles.ruleRow}>
              <ShieldCheck size={18} color={colors.primary} />
              <Text style={[styles.ruleText, { color: colors.text }]}>Visible only to trip members</Text>
            </View>
            <View style={styles.ruleRow}>
              <PauseCircle size={18} color={colors.primary} />
              <Text style={[styles.ruleText, { color: colors.text }]}>Pause sharing anytime from the map</Text>
            </View>
            <View style={styles.ruleRow}>
              <Clock size={18} color={colors.primary} />
              <Text style={[styles.ruleText, { color: colors.text }]}>Stops automatically when the trip ends</Text>
            </View>
          </View>

          <Text style={[styles.note, { color: colors.textMuted }]}>
            Android shows a persistent notification while sharing is active. Tracking is not
            guaranteed after force-stop or device shutdown.
          </Text>

          <View style={styles.actions}>
            <Button title="Share Location" loading={loading} onPress={onAccept} />
            <Button title="Not Now" variant="outline" disabled={loading} onPress={onCancel} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: "center", padding: spacing.lg },
  sheet: {
    borderRadius: radii.xl,
    borderWidth: 1,
    padding: spacing.xl,
    gap: spacing.md,
  },
  title: { fontSize: 20, fontWeight: "800" },
  sub: { fontSize: 14, lineHeight: 20 },
  ruleBox: { borderRadius: radii.lg, padding: spacing.md, gap: spacing.md },
  ruleRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  ruleText: { fontSize: 14, fontWeight: "600", flex: 1 },
  note: { fontSize: 12, lineHeight: 17 },
  actions: { gap: spacing.sm, marginTop: spacing.xs },
});
