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
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Compass } from "lucide-react-native";
import { useAuth } from "@/features/auth/AuthContext";
import { isLiveFirebaseConfigured } from "@/lib/firebase";
import { useTheme } from "@/theme/ThemeContext";
import { Button } from "@/components/ui/Button";
import { TOUCH_TARGET, radii, spacing } from "@/theme/tokens";

export default function LoginScreen() {
  const router = useRouter();
  const { signIn } = useAuth();
  const { colors } = useTheme();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSignIn = async () => {
    setError(null);
    if (!email.trim() || !password) {
      setError("Enter your email and password.");
      return;
    }
    setSubmitting(true);
    try {
      await signIn(email, password);
      router.replace("/(tabs)/trips");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          <View style={styles.hero}>
            <View style={[styles.logo, { backgroundColor: colors.primary }]}>
              <Compass size={32} color="#FFFFFF" />
            </View>
            <Text style={[styles.brand, { color: colors.text }]}>RideTogether</Text>
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
              Know where your riding group is, without repeated phone calls.
            </Text>
          </View>

          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            {!isLiveFirebaseConfigured() ? (
              <View style={{ backgroundColor: colors.staleBg, borderRadius: radii.md, padding: spacing.md }}>
                <Text style={{ color: colors.staleText, fontSize: 12.5, lineHeight: 18, fontWeight: "600" }}>
                  Firebase is not configured yet. Create mobile/.env with your Firebase Web App keys (or enable the local emulator), then restart Expo.
                </Text>
              </View>
            ) : null}
            <View style={styles.field}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>Email</Text>
              <TextInput
                value={email}
                onChangeText={setEmail}
                placeholder="you@example.com"
                placeholderTextColor={colors.textMuted}
                autoCapitalize="none"
                keyboardType="email-address"
                style={[
                  styles.input,
                  { backgroundColor: colors.surfaceMuted, color: colors.text, borderColor: colors.border },
                ]}
              />
            </View>

            <View style={styles.field}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>Password</Text>
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder="Enter password"
                placeholderTextColor={colors.textMuted}
                secureTextEntry
                style={[
                  styles.input,
                  { backgroundColor: colors.surfaceMuted, color: colors.text, borderColor: colors.border },
                ]}
              />
            </View>

            {error ? <Text style={[styles.error, { color: colors.danger }]}>{error}</Text> : null}

            <Button title="Sign In" onPress={handleSignIn} loading={submitting} />
            <Button
              title="Create Rider Account"
              variant="outline"
              onPress={() => router.push("/(auth)/register")}
            />
          </View>

          <Text style={[styles.footer, { color: colors.textMuted }]}>
            Location sharing is OFF by default and only active when you opt in inside a trip room.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: { flexGrow: 1, justifyContent: "center", padding: spacing.xl, gap: spacing.xl },
  hero: { alignItems: "center", gap: spacing.sm },
  logo: {
    width: 64,
    height: 64,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  brand: { fontSize: 30, fontWeight: "800", letterSpacing: -0.5 },
  subtitle: { fontSize: 14.5, textAlign: "center", lineHeight: 20 },
  card: {
    borderRadius: radii.xl,
    borderWidth: 1,
    padding: spacing.xl,
    gap: spacing.md,
  },
  field: { gap: 6 },
  label: { fontSize: 13, fontWeight: "600" },
  input: {
    minHeight: TOUCH_TARGET,
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    fontSize: 15,
  },
  error: { fontSize: 13, fontWeight: "600" },
  footer: { fontSize: 12, textAlign: "center", lineHeight: 17 },
});
