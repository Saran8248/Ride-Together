import React, { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useAuth } from "@/features/auth/AuthContext";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfigWarningBanner } from "@/components/ui/Feedback";
import { Input } from "@/components/ui/Input";
import { registerSchema, toReadableError } from "@/utils/validation";
import { colors, radii, spacing, typography } from "@/theme/tokens";

export default function RegisterScreen() {
  const router = useRouter();
  const { signUp, configured, configError } = useAuth();

  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleRegister = async () => {
    setError(null);
    setInfo(null);
    const parsed = registerSchema.safeParse({ displayName, email, password });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check your registration details.");
      return;
    }

    setSubmitting(true);
    try {
      const result = await signUp(
        parsed.data.email,
        parsed.data.password,
        parsed.data.displayName
      );
      if (result.needsEmailConfirmation) {
        setInfo(
          "Account created! Check your email inbox to confirm your address, then return to sign in."
        );
        return;
      }
      router.replace("/(tabs)/home");
    } catch (err) {
      setError(toReadableError(err, "Could not create account."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <Text style={styles.title}>Create rider account</Text>
          <Text style={styles.subtitle}>
            Your name is visible only inside private trip rooms you choose to join.
          </Text>
        </View>

        {!configured && configError ? <ConfigWarningBanner message={configError} /> : null}

        <Card>
          <Input
            label="Rider display name"
            value={displayName}
            onChangeText={setDisplayName}
            placeholder="e.g. Karthik"
            maxLength={60}
          />
          <Input
            label="Email"
            value={email}
            onChangeText={setEmail}
            placeholder="rider@example.com"
            autoCapitalize="none"
            keyboardType="email-address"
            autoComplete="email"
          />
          <Input
            label="Password"
            value={password}
            onChangeText={setPassword}
            placeholder="Minimum 8 characters"
            secureTextEntry
            hint="Use a strong password you don't reuse elsewhere."
          />

          {error ? <Text style={styles.errorText}>{error}</Text> : null}
          {info ? (
            <View style={styles.infoBox}>
              <Text style={styles.infoText}>{info}</Text>
            </View>
          ) : null}

          <Button
            title="Create account"
            onPress={handleRegister}
            loading={submitting}
            disabled={!configured}
          />
          <Button
            title="Already have an account? Sign in"
            variant="ghost"
            onPress={() => router.back()}
          />
        </Card>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.bg },
  container: {
    flexGrow: 1,
    padding: spacing.xl,
    justifyContent: "center",
    gap: spacing.lg,
  },
  header: { gap: spacing.xs },
  title: { ...typography.display },
  subtitle: { ...typography.body, color: colors.textSecondary },
  errorText: {
    color: colors.danger,
    fontSize: 13,
    fontWeight: "600",
  },
  infoBox: {
    backgroundColor: colors.liveSoft,
    borderWidth: 1,
    borderColor: colors.live,
    borderRadius: radii.md,
    padding: spacing.md,
  },
  infoText: {
    color: colors.text,
    fontSize: 13,
    lineHeight: 19,
  },
});
