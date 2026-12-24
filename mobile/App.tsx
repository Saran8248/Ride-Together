import React, { useEffect, useRef, useState } from "react";
import {
  Alert,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import type * as Location from "expo-location";
import {
  User,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
} from "firebase/auth";
import { httpsCallable } from "firebase/functions";
import { onValue, ref, off } from "firebase/database";
import { getFirebaseMobile } from "./src/firebase";
import {
  requestForegroundLocationConsent,
  startForegroundTripTracking,
  stopForegroundTripTracking,
} from "./src/location";

type Screen = "auth" | "home" | "trip";

interface MemberRow {
  uid: string;
  displayName: string;
  bikeLabel?: string | null;
  sharingEnabled: boolean;
  membershipStatus: "active" | "left";
}

export default function App() {
  const { auth, db, functions } = getFirebaseMobile();
  const [user, setUser] = useState<User | null>(null);
  const [screen, setScreen] = useState<Screen>("auth");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [tripName, setTripName] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [activeTripId, setActiveTripId] = useState<string | null>(null);
  const [activeTripName, setActiveTripName] = useState("");
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [sharing, setSharing] = useState(false);
  const subRef = useRef<Location.LocationSubscription | null>(null);

  useEffect(() => {
    return onAuthStateChanged(auth, (fbUser) => {
      setUser(fbUser);
      setScreen(fbUser ? "home" : "auth");
    });
  }, [auth]);

  useEffect(() => {
    if (!activeTripId || !user) return;
    const membersRef = ref(db, `tripMembers/${activeTripId}`);
    const cb = onValue(membersRef, (snap) => {
      const raw = (snap.val() || {}) as Record<string, Omit<MemberRow, "uid">>;
      setMembers(
        Object.entries(raw)
          .map(([uid, data]) => ({ uid, ...data }))
          .filter((m) => m.membershipStatus === "active")
      );
    });
    return () => off(membersRef, "value", cb);
  }, [activeTripId, db, user]);

  const handleSignIn = async () => {
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (e) {
      Alert.alert("Sign in failed", e instanceof Error ? e.message : "Unknown error");
    }
  };

  const handleSignUp = async () => {
    try {
      await createUserWithEmailAndPassword(auth, email.trim(), password);
    } catch (e) {
      Alert.alert("Sign up failed", e instanceof Error ? e.message : "Unknown error");
    }
  };

  const handleCreateTrip = async () => {
    try {
      const fn = httpsCallable<
        { name: string },
        { tripId: string; name: string; joinCode: string }
      >(functions, "createTrip");
      const res = await fn({ name: tripName.trim() });
      Alert.alert("Trip created", `Share join code: ${res.data.joinCode}`);
      setActiveTripId(res.data.tripId);
      setActiveTripName(res.data.name);
      setScreen("trip");
    } catch (e) {
      Alert.alert("Could not create trip", e instanceof Error ? e.message : "Unknown error");
    }
  };

  const handleJoinTrip = async () => {
    try {
      const fn = httpsCallable<{ code: string }, { tripId: string; name: string }>(
        functions,
        "joinTrip"
      );
      const res = await fn({ code: joinCode.trim().toUpperCase() });
      setActiveTripId(res.data.tripId);
      setActiveTripName(res.data.name);
      setScreen("trip");
    } catch (e) {
      Alert.alert("Could not join trip", e instanceof Error ? e.message : "Unknown error");
    }
  };

  const handleToggleSharing = async () => {
    if (!user || !activeTripId) return;
    if (sharing) {
      await stopForegroundTripTracking(activeTripId, user.uid, subRef.current);
      subRef.current = null;
      setSharing(false);
      return;
    }

    Alert.alert(
      "Share live location?",
      "Only active members of this trip will see your approximate foreground GPS position. You can stop anytime.",
      [
        { text: "Not now", style: "cancel" },
        {
          text: "Start sharing",
          onPress: async () => {
            const consent = await requestForegroundLocationConsent();
            if (!consent.granted) {
              Alert.alert("Permission required", consent.reason);
              return;
            }
            subRef.current = await startForegroundTripTracking(activeTripId, user.uid);
            setSharing(true);
          },
        },
      ]
    );
  };

  const handleLeaveTrip = async () => {
    if (!user || !activeTripId) return;
    await stopForegroundTripTracking(activeTripId, user.uid, subRef.current);
    subRef.current = null;
    setSharing(false);
    const fn = httpsCallable<{ tripId: string }, { left: boolean }>(functions, "leaveTrip");
    await fn({ tripId: activeTripId });
    setActiveTripId(null);
    setScreen("home");
  };

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={styles.brand}>RideTogether</Text>
        <Text style={styles.subtitle}>Consent-based group ride coordination (Mobile Phase 2)</Text>

        {screen === "auth" && (
          <View style={styles.card}>
            <Text style={styles.heading}>Rider Account</Text>
            <TextInput
              style={styles.input}
              placeholder="Email"
              autoCapitalize="none"
              keyboardType="email-address"
              value={email}
              onChangeText={setEmail}
            />
            <TextInput
              style={styles.input}
              placeholder="Password"
              secureTextEntry
              value={password}
              onChangeText={setPassword}
            />
            <TouchableOpacity style={styles.primaryBtn} onPress={handleSignIn}>
              <Text style={styles.primaryBtnText}>Sign in</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.secondaryBtn} onPress={handleSignUp}>
              <Text style={styles.secondaryBtnText}>Create account</Text>
            </TouchableOpacity>
          </View>
        )}

        {screen === "home" && (
          <View style={styles.card}>
            <Text style={styles.heading}>Create or Join a Ride</Text>
            <TextInput
              style={styles.input}
              placeholder="New trip name"
              value={tripName}
              onChangeText={setTripName}
            />
            <TouchableOpacity style={styles.primaryBtn} onPress={handleCreateTrip}>
              <Text style={styles.primaryBtnText}>Create trip</Text>
            </TouchableOpacity>

            <View style={styles.divider} />

            <TextInput
              style={styles.input}
              placeholder="6-character join code"
              autoCapitalize="characters"
              value={joinCode}
              onChangeText={setJoinCode}
            />
            <TouchableOpacity style={styles.secondaryBtn} onPress={handleJoinTrip}>
              <Text style={styles.secondaryBtnText}>Join trip</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.linkBtn} onPress={() => signOut(auth)}>
              <Text style={styles.linkText}>Sign out</Text>
            </TouchableOpacity>
          </View>
        )}

        {screen === "trip" && activeTripId && (
          <View style={styles.card}>
            <Text style={styles.heading}>{activeTripName}</Text>
            <View style={[styles.banner, sharing ? styles.bannerOn : styles.bannerOff]}>
              <Text style={sharing ? styles.bannerTextOn : styles.bannerTextOff}>
                {sharing
                  ? "SHARING FOREGROUND LOCATION — tap Stop anytime"
                  : "Location not shared — viewing group only"}
              </Text>
            </View>

            <TouchableOpacity
              style={[styles.primaryBtn, sharing ? styles.dangerBtn : styles.successBtn]}
              onPress={handleToggleSharing}
            >
              <Text style={styles.primaryBtnText}>
                {sharing ? "Stop sharing location" : "Share location (Foreground)"}
              </Text>
            </TouchableOpacity>

            <Text style={styles.sectionTitle}>Active riders ({members.length})</Text>
            {members.map((m) => (
              <View key={m.uid} style={styles.memberRow}>
                <Text style={styles.memberName}>{m.displayName}</Text>
                <Text style={styles.memberStatus}>
                  {m.sharingEnabled ? "Sharing" : "Not sharing"}
                </Text>
              </View>
            ))}

            <TouchableOpacity style={styles.secondaryBtn} onPress={handleLeaveTrip}>
              <Text style={styles.secondaryBtnText}>Leave trip</Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#F6F7F9" },
  container: { padding: 20, gap: 12 },
  brand: { fontSize: 28, fontWeight: "800", color: "#0F172A" },
  subtitle: { fontSize: 13, color: "#475569", marginBottom: 8 },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    gap: 12,
  },
  heading: { fontSize: 20, fontWeight: "700", color: "#0F172A" },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 12,
    paddingHorizontal: 14,
    fontSize: 15,
    color: "#0F172A",
  },
  primaryBtn: {
    minHeight: 50,
    borderRadius: 12,
    backgroundColor: "#0F172A",
    alignItems: "center",
    justifyContent: "center",
  },
  successBtn: { backgroundColor: "#059669" },
  dangerBtn: { backgroundColor: "#DC2626" },
  primaryBtnText: { color: "#FFFFFF", fontWeight: "700", fontSize: 15 },
  secondaryBtn: {
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#CBD5E1",
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryBtnText: { color: "#0F172A", fontWeight: "600", fontSize: 15 },
  linkBtn: { alignItems: "center", paddingVertical: 8 },
  linkText: { color: "#475569", fontWeight: "600" },
  divider: { height: 1, backgroundColor: "#E2E8F0", marginVertical: 4 },
  banner: { padding: 12, borderRadius: 10 },
  bannerOn: { backgroundColor: "#DCFCE7" },
  bannerOff: { backgroundColor: "#F1F5F9" },
  bannerTextOn: { color: "#166534", fontWeight: "700", fontSize: 13 },
  bannerTextOff: { color: "#334155", fontWeight: "600", fontSize: 13 },
  sectionTitle: { fontSize: 13, fontWeight: "700", color: "#475569", marginTop: 6 },
  memberRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#F1F5F9",
  },
  memberName: { fontSize: 14, fontWeight: "600", color: "#0F172A" },
  memberStatus: { fontSize: 12, color: "#64748B" },
});
