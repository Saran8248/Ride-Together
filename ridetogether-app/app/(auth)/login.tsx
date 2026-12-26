import React, { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useAuth } from "@/features/auth/AuthContext";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfigWarningBanner } from "@/components/ui/Feedback";
import { Input } from "@/components/ui/Input";
import { signInSchema, toReadableError } from "@/utils/validation";
import { colors, spacing, typography } from "@/theme/tokens";

export default function LoginScreen() {
  const router = useRouter();
  const { signIn, configured, configError } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleLogin = async () => {
    setError(null);
    const parsed = signInSchema.safeParse({ email, password });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check your sign-in details.");
      return;
    }

    setSubmitting(true);
    try {
      await signIn(parsed.data.email, parsed.data.password);
      router.replace("/(tabs)/home");
    } catch (err) {
      setError(toReadableError(err, "Sign in failed."));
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
          <Text style={styles.title}>Welcome back</Text>
          <Text style={styles.subtitle}>
            Sign in with your RideTogether account to join or manage private trip rooms.
          </Text>
        </View>

        {!configured && configError ? <ConfigWarningBanner message={configError} /> : null}

        <Card>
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
            placeholder="Enter password"
            secureTextEntry
            autoComplete="password"
          />

          {error ? <Text style={styles.errorText}>{error}</Text> : null}

          <Button
            title="Sign in"
            onPress={handleLogin}
            loading={submitting}
            disabled={!configured}
          />
          <Button
            title="Need an account? Register"
            variant="ghost"
            onPress={() => router.push("/(auth)/register")}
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
});
