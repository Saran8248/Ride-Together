import React from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Compass, Lock, MapPin, ShieldAlert } from "lucide-react-native";
import { useAuth } from "@/features/auth/AuthContext";
import { Button } from "@/components/ui/Button";
import { colors, radii, spacing, typography } from "@/theme/tokens";

export default function OnboardingScreen() {
  const router = useRouter();
  const { completeOnboarding, user } = useAuth();

  const handleContinue = async () => {
    await completeOnboarding();
    router.replace(user ? "/(tabs)/home" : "/(auth)/login");
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.hero}>
          <View style={styles.brandIcon}>
            <Compass size={38} color={colors.accentText} />
          </View>
          <Text style={styles.brand}>RideTogether</Text>
          <Text style={styles.tagline}>
            Private group motorcycle trip coordination with consent-first live location sharing.
          </Text>
        </View>

        <View style={styles.features}>
          <View style={styles.featureRow}>
            <View style={styles.featureIcon}>
              <Lock size={22} color={colors.accent} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.featureTitle}>Private invite-only rooms</Text>
              <Text style={styles.featureText}>
                Create a room and share a high-entropy invite code. Outsiders cannot see your group
                or coordinates.
              </Text>
            </View>
          </View>

          <View style={styles.featureRow}>
            <View style={styles.featureIcon}>
              <MapPin size={22} color={colors.live} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.featureTitle}>Explicit, stoppable live GPS</Text>
              <Text style={styles.featureText}>
                Location sharing is always OFF until you start it inside an active trip. Stop
                sharing or leave in one tap.
              </Text>
            </View>
          </View>

          <View style={styles.featureRow}>
            <View style={styles.featureIcon}>
              <ShieldAlert size={22} color={colors.info} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.featureTitle}>Safety & honest freshness</Text>
              <Text style={styles.featureText}>
                Stale or offline markers are clearly labelled as last known location. Do not operate
                this app while riding.
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.footer}>
          <Button title="Get started" onPress={handleContinue} />
          <Text style={styles.safety}>
            Coordination aid only — never a substitute for safe riding, road signs, or emergency
            services.
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  container: {
    flexGrow: 1,
    padding: spacing.xxl,
    justifyContent: "space-between",
    gap: spacing.xxl,
  },
  hero: {
    alignItems: "center",
    gap: spacing.md,
    marginTop: spacing.xxl,
  },
  brandIcon: {
    width: 76,
    height: 76,
    borderRadius: 24,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  brand: { ...typography.display, fontSize: 34 },
  tagline: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: "center",
  },
  features: { gap: spacing.md },
  featureRow: {
    flexDirection: "row",
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    alignItems: "flex-start",
  },
  featureIcon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: colors.bgElevated,
    alignItems: "center",
    justifyContent: "center",
  },
  featureTitle: { ...typography.bodyBold },
  featureText: { ...typography.caption },
  footer: { gap: spacing.md },
  safety: {
    fontSize: 12,
    color: colors.textMuted,
    textAlign: "center",
    lineHeight: 17,
  },
});
