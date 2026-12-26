import React from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { AlertTriangle, Inbox } from "lucide-react-native";
import { colors, radii, spacing, typography } from "@/theme/tokens";
import { Button } from "./Button";

export function LoadingScreen({ message = "Loading..." }: { message?: string }) {
  return (
    <View style={styles.center}>
      <ActivityIndicator size="large" color={colors.accent} />
      <Text style={styles.mutedText}>{message}</Text>
    </View>
  );
}

export function ErrorState({
  title = "Something went wrong",
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <View style={styles.box}>
      <AlertTriangle size={28} color={colors.danger} />
      <Text style={styles.boxTitle}>{title}</Text>
      <Text style={styles.boxMessage}>{message}</Text>
      {onRetry ? <Button title="Try again" variant="secondary" onPress={onRetry} /> : null}
    </View>
  );
}

export function EmptyState({
  title,
  message,
  actionTitle,
  onAction,
}: {
  title: string;
  message: string;
  actionTitle?: string;
  onAction?: () => void;
}) {
  return (
    <View style={styles.box}>
      <Inbox size={30} color={colors.textMuted} />
      <Text style={styles.boxTitle}>{title}</Text>
      <Text style={styles.boxMessage}>{message}</Text>
      {actionTitle && onAction ? (
        <Button title={actionTitle} variant="primary" onPress={onAction} />
      ) : null}
    </View>
  );
}

export function ConfigWarningBanner({ message }: { message: string }) {
  return (
    <View style={styles.banner}>
      <AlertTriangle size={18} color={colors.accent} />
      <Text style={styles.bannerText}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    backgroundColor: colors.bg,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.md,
    padding: spacing.xl,
  },
  mutedText: {
    ...typography.caption,
    textAlign: "center",
  },
  box: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.xl,
    alignItems: "center",
    gap: spacing.sm,
  },
  boxTitle: {
    ...typography.heading,
    textAlign: "center",
  },
  boxMessage: {
    ...typography.caption,
    textAlign: "center",
    marginBottom: spacing.xs,
  },
  banner: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accent,
    borderRadius: radii.md,
    padding: spacing.md,
  },
  bannerText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    color: colors.text,
  },
});
