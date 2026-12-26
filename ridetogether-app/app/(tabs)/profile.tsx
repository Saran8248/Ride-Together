import React, { useEffect, useState } from "react";
import { Alert, Linking, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { LogOut, ShieldCheck, Trash2, User as UserIcon } from "lucide-react-native";
import { useAuth } from "@/features/auth/AuthContext";
import { deleteMyAccountViaEdgeFunction } from "@/services/tripService";
import { envState } from "@/lib/env";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { profileSchema, toReadableError } from "@/utils/validation";
import { colors, radii, spacing, typography } from "@/theme/tokens";

export default function ProfileScreen() {
  const router = useRouter();
  const { user, profile, configured, updateProfile, signOut } = useAuth();

  const [displayName, setDisplayName] = useState(profile?.display_name ?? "");
  const [avatarUrl, setAvatarUrl] = useState(profile?.avatar_url ?? "");
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDisplayName(profile?.display_name ?? "");
    setAvatarUrl(profile?.avatar_url ?? "");
  }, [profile?.display_name, profile?.avatar_url]);

  const handleSave = async () => {
    setMessage(null);
    setError(null);
    const parsed = profileSchema.safeParse({ displayName, avatarUrl });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check your profile details.");
      return;
    }

    setSaving(true);
    try {
      await updateProfile(parsed.data);
      setMessage("Profile saved.");
    } catch (err) {
      setError(toReadableError(err, "Could not update profile."));
    } finally {
      setSaving(false);
    }
  };

  const handleSignOut = async () => {
    await signOut();
    router.replace("/(auth)/login");
  };

  const handleDeleteAccount = () => {
    Alert.alert(
      "Delete account & location data?",
      "This stops active sharing, ends any open trips you host, removes your active coordinates, and anonymizes/deletes your profile. This cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete permanently",
          style: "destructive",
          onPress: async () => {
            setDeleting(true);
            try {
              const res = await deleteMyAccountViaEdgeFunction();
              await signOut();
              Alert.alert("Account deletion", res.message);
              router.replace("/(auth)/login");
            } catch (err) {
              Alert.alert("Deletion failed", toReadableError(err));
            } finally {
              setDeleting(false);
            }
          },
        },
      ]
    );
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.container}>
      <Card>
        <View style={styles.headerRow}>
          <View style={styles.avatar}>
            <UserIcon size={26} color={colors.accentText} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.name}>{profile?.display_name || "Rider"}</Text>
            <Text style={styles.email}>{user?.email || "Not signed in"}</Text>
          </View>
        </View>

        <Input
          label="Display name"
          value={displayName}
          onChangeText={setDisplayName}
          placeholder="Your rider name"
          maxLength={60}
        />
        <Input
          label="Avatar URL (optional)"
          value={avatarUrl}
          onChangeText={setAvatarUrl}
          placeholder="https://..."
          autoCapitalize="none"
          keyboardType="url"
        />

        {error ? <Text style={styles.errorText}>{error}</Text> : null}
        {message ? <Text style={styles.successText}>{message}</Text> : null}

        <Button title="Save profile" onPress={handleSave} loading={saving} disabled={!configured || !user} />
      </Card>

      <Card>
        <View style={styles.sectionHeader}>
          <ShieldCheck size={20} color={colors.live} />
          <Text style={styles.sectionTitle}>Privacy, retention & safety</Text>
        </View>
        <Text style={styles.bodyText}>
          • Location is sensitive personal data. Only joined members of an active trip room can see
          coordinates you explicitly choose to share.
        </Text>
        <Text style={styles.bodyText}>
          • RideTogether stores only your latest coordinate row per trip — no permanent 1-second GPS
          trail is kept by default. Coordinates are cleared when you stop sharing, leave, or when a
          trip completes or cancels.
        </Text>
        <Text style={styles.bodyText}>
          • Background tracking depends on Android battery settings, permissions, and signal. It is
          not guaranteed after force-stop or device shutdown.
        </Text>
        <Text style={styles.bodyText}>
          • Do not operate this app while riding. Pull over safely or ask a passenger.
        </Text>

        {envState.config.privacyPolicyUrl ? (
          <Button
            title="Open full privacy policy"
            variant="secondary"
            onPress={() => void Linking.openURL(envState.config.privacyPolicyUrl)}
          />
        ) : null}
        {envState.config.supportEmail ? (
          <Text style={styles.supportText}>Support: {envState.config.supportEmail}</Text>
        ) : null}
      </Card>

      <Card>
        <Button
          title="Sign out"
          variant="secondary"
          icon={<LogOut size={18} color={colors.text} />}
          onPress={handleSignOut}
          disabled={!user}
        />
        <Button
          title="Delete account & purge data"
          variant="danger"
          loading={deleting}
          icon={<Trash2 size={18} color={colors.white} />}
          onPress={handleDeleteAccount}
          disabled={!configured || !user}
        />
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  container: { padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xxxl },
  headerRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  avatar: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  name: { ...typography.title },
  email: { ...typography.caption },
  sectionHeader: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  sectionTitle: { ...typography.heading },
  bodyText: { fontSize: 13.5, lineHeight: 20, color: colors.textSecondary },
  supportText: {
    fontSize: 12,
    color: colors.textMuted,
    paddingTop: spacing.xs,
  },
  errorText: { color: colors.danger, fontSize: 13, fontWeight: "600" },
  successText: { color: colors.live, fontSize: 13, fontWeight: "600" },
});
