import React, { useEffect, useState } from "react";
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { ChevronRight, List, LogOut, Moon, Sun, Trash2 } from "lucide-react-native";
import { useAuth } from "@/features/auth/AuthContext";
import { useTheme } from "@/theme/ThemeContext";
import { useUserTrips } from "@/features/trips/useUserTrips";
import { pauseSharingAcrossAllTrips } from "@/lib/trips";
import {
  DEFAULT_PREFS,
  loadSafetyPreferences,
  saveSafetyPreferences,
  type SafetyPreferences,
} from "@/lib/preferences";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { radii, spacing } from "@/theme/tokens";

export default function YouAndSafetyScreen() {
  const router = useRouter();
  const { user, profile, signOut, updateUserProfile, deleteAccount } = useAuth();
  const { colors, mode, toggleTheme } = useTheme();
  const { trips } = useUserTrips();

  const [editing, setEditing] = useState(false);
  const [nameDraft, setNameDraft] = useState(profile?.displayName || "");
  const [bikeDraft, setBikeDraft] = useState(profile?.bikeLabel || "");
  const [savingProfile, setSavingProfile] = useState(false);

  const [allPaused, setAllPaused] = useState(false);
  const [prefs, setPrefs] = useState<SafetyPreferences>(DEFAULT_PREFS);

  useEffect(() => {
    setNameDraft(profile?.displayName || "");
    setBikeDraft(profile?.bikeLabel || "");
  }, [profile?.displayName, profile?.bikeLabel]);

  useEffect(() => {
    void loadSafetyPreferences().then(setPrefs);
  }, []);

  const updatePref = (key: keyof SafetyPreferences, value: boolean) => {
    const next = { ...prefs, [key]: value };
    setPrefs(next);
    void saveSafetyPreferences(next);
  };

  const handlePauseAllSharing = async (value: boolean) => {
    setAllPaused(value);
    if (value && user) {
      const activeIds = trips.filter((t) => t.status === "active").map((t) => t.tripId);
      await pauseSharingAcrossAllTrips(user.uid, activeIds);
      Alert.alert("Location sharing paused", "Your live pin has been hidden from all active trips.");
    }
  };

  const handleSaveProfile = async () => {
    if (nameDraft.trim().length < 2) {
      Alert.alert("Invalid name", "Display name must be at least 2 characters.");
      return;
    }
    setSavingProfile(true);
    try {
      await updateUserProfile({ displayName: nameDraft, bikeLabel: bikeDraft });
      setEditing(false);
    } catch (err) {
      Alert.alert("Could not save profile", err instanceof Error ? err.message : "Error");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleDeleteAccount = () => {
    Alert.alert(
      "Delete account?",
      "This permanently clears your profile, memberships, and active coordinates.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              await deleteAccount();
              router.replace("/(auth)/login");
            } catch (err) {
              Alert.alert("Deletion failed", err instanceof Error ? err.message : "Sign in again and retry.");
            }
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]} edges={["top"]}>
      <ScrollView contentContainerStyle={styles.container}>
        {/* Header with Light / Dark toggle (matches mockup!) */}
        <View style={styles.headerRow}>
          <Text style={[styles.pageTitle, { color: colors.text }]}>You & Safety</Text>
          <Pressable
            onPress={toggleTheme}
            style={[styles.themeBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
            accessibilityLabel="Toggle light or dark mode"
          >
            {mode === "dark" ? (
              <Sun size={20} color={colors.text} />
            ) : (
              <Moon size={20} color={colors.text} />
            )}
          </Pressable>
        </View>

        {/* Profile row card (exact mockup match!) */}
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.profileRow}>
            <Avatar
              name={profile?.displayName || user?.email || "Rider"}
              color={profile?.avatarColor || colors.primary}
              size={52}
            />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[styles.name, { color: colors.text }]}>
                {profile?.displayName || "Rider"}
              </Text>
              <Text style={[styles.sub, { color: colors.textSecondary }]} numberOfLines={1}>
                {profile?.bikeLabel ? `${profile.bikeLabel} · ` : ""}
                {trips.length} ride{trips.length === 1 ? "" : "s"}
              </Text>
            </View>
            <Button
              title={editing ? "Close" : "Edit"}
              variant="outline"
              compact
              onPress={() => setEditing((v) => !v)}
            />
          </View>

          {editing ? (
            <View style={styles.editForm}>
              <TextInput
                value={nameDraft}
                onChangeText={setNameDraft}
                placeholder="Display name"
                placeholderTextColor={colors.textMuted}
                style={[styles.input, { color: colors.text, backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}
              />
              <TextInput
                value={bikeDraft}
                onChangeText={setBikeDraft}
                placeholder="Bike label (optional)"
                placeholderTextColor={colors.textMuted}
                style={[styles.input, { color: colors.text, backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}
              />
              <Button title="Save Profile" loading={savingProfile} onPress={() => void handleSaveProfile()} />
            </View>
          ) : null}
        </View>

        {/* Privacy & Location Sharing section */}
        <Text style={[styles.sectionTitle, { color: colors.text }]}>Privacy & Location Sharing</Text>
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, paddingVertical: 4 }]}>
          <View style={[styles.toggleRow, { borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.rowTitle, { color: colors.text }]}>Pause Location Sharing</Text>
              <Text style={[styles.rowSub, { color: colors.textSecondary }]}>
                Hide your live pin from all active trips
              </Text>
            </View>
            <Switch
              value={allPaused}
              onValueChange={(v) => void handlePauseAllSharing(v)}
              trackColor={{ false: colors.borderStrong, true: colors.primary }}
              thumbColor="#FFFFFF"
            />
          </View>

          <View style={styles.toggleRow}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.rowTitle, { color: colors.text }]}>Auto-expire after trip ends</Text>
              <Text style={[styles.rowSub, { color: colors.textSecondary }]}>
                Stop sharing automatically when a ride finishes
              </Text>
            </View>
            <Switch
              value={prefs.autoExpireAfterTrip}
              onValueChange={(v) => updatePref("autoExpireAfterTrip", v)}
              trackColor={{ false: colors.borderStrong, true: colors.primary }}
              thumbColor="#FFFFFF"
            />
          </View>
        </View>

        {/* Riding Safety section */}
        <Text style={[styles.sectionTitle, { color: colors.text }]}>Riding Safety</Text>
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, paddingVertical: 4 }]}>
          <View style={[styles.toggleRow, { borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.rowTitle, { color: colors.text }]}>Eyes-free audio alerts</Text>
              <Text style={[styles.rowSub, { color: colors.textSecondary }]}>
                Saved preference for rider stop/stale alerts (coming soon)
              </Text>
            </View>
            <Switch
              value={prefs.audioAlerts}
              onValueChange={(v) => updatePref("audioAlerts", v)}
              trackColor={{ false: colors.borderStrong, true: colors.primary }}
              thumbColor="#FFFFFF"
            />
          </View>

          <View style={styles.toggleRow}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.rowTitle, { color: colors.text }]}>Emergency contact reminder</Text>
              <Text style={[styles.rowSub, { color: colors.textSecondary }]}>
                Remind to check in if stopped for 15+ min (coming soon)
              </Text>
            </View>
            <Switch
              value={prefs.emergencyReminder}
              onValueChange={(v) => updatePref("emergencyReminder", v)}
              trackColor={{ false: colors.borderStrong, true: colors.primary }}
              thumbColor="#FFFFFF"
            />
          </View>
        </View>

        {/* My Trips link card */}
        <Pressable
          onPress={() => router.push("/(tabs)/trips")}
          style={[styles.navCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
        >
          <View style={[styles.navIcon, { backgroundColor: colors.surfaceMuted }]}>
            <List size={18} color={colors.text} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.rowTitle, { color: colors.text }]}>My Trips</Text>
            <Text style={[styles.rowSub, { color: colors.textSecondary }]}>
              View active and past group rides
            </Text>
          </View>
          <ChevronRight size={18} color={colors.textMuted} />
        </Pressable>

        <Text style={[styles.footerNote, { color: colors.textMuted }]}>
          Your location is only visible to members of trips you join. RideTogether is a coordination
          aid, not a substitute for safe riding or emergency services.
        </Text>

        <View style={styles.accountBtns}>
          <Button
            title="Sign Out"
            variant="outline"
            icon={<LogOut size={16} color={colors.text} />}
            onPress={async () => {
              await signOut();
              router.replace("/(auth)/login");
            }}
          />
          <Button
            title="Delete Account"
            variant="danger"
            icon={<Trash2 size={16} color="#FFFFFF" />}
            onPress={handleDeleteAccount}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxxl },
  headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  pageTitle: { fontSize: 30, fontWeight: "800", letterSpacing: -0.6 },
  themeBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  card: {
    borderRadius: radii.xl,
    borderWidth: 1,
    padding: spacing.lg,
    gap: spacing.md,
  },
  profileRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  name: { fontSize: 18, fontWeight: "800" },
  sub: { fontSize: 13 },
  editForm: { gap: spacing.sm, paddingTop: spacing.xs },
  input: {
    minHeight: 46,
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    fontSize: 15,
  },
  sectionTitle: { fontSize: 15.5, fontWeight: "800", marginTop: 4, marginLeft: 2 },
  toggleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingVertical: spacing.md,
  },
  rowTitle: { fontSize: 14.5, fontWeight: "700" },
  rowSub: { fontSize: 12.5, marginTop: 1 },
  navCard: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: radii.xl,
    borderWidth: 1,
    padding: spacing.lg,
    gap: spacing.md,
  },
  navIcon: {
    width: 38,
    height: 38,
    borderRadius: radii.md,
    alignItems: "center",
    justifyContent: "center",
  },
  footerNote: { fontSize: 12, lineHeight: 17, textAlign: "center", marginTop: spacing.xs },
  accountBtns: { gap: spacing.sm, marginTop: spacing.xs },
});
