import React, { useState } from "react";
import { Pressable, ScrollView, Share, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import * as Clipboard from "expo-clipboard";
import { Copy, MapPin, Search, Share2 } from "lucide-react-native";
import { createTrip } from "@/services/tripService";
import { getCurrentCoordsOnce } from "@/services/locationService";
import { searchPlaces } from "@/services/routingService";
import { buildInviteDeepLink } from "@/utils/invite";
import { createTripSchema, toReadableError } from "@/utils/validation";
import { useAuth } from "@/features/auth/AuthContext";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfigWarningBanner } from "@/components/ui/Feedback";
import { Input } from "@/components/ui/Input";
import { colors, radii, spacing, typography } from "@/theme/tokens";
import type { CreateTripResult } from "@/types/database";
import type { PlaceSelection } from "@/types";

export default function CreateTripScreen() {
  const router = useRouter();
  const { configured, configError } = useAuth();

  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [maxMembers, setMaxMembers] = useState("15");
  const [expiresHours, setExpiresHours] = useState("48");

  const [startQuery, setStartQuery] = useState("");
  const [startPlace, setStartPlace] = useState<PlaceSelection | null>(null);
  const [startResults, setStartResults] = useState<PlaceSelection[]>([]);

  const [destQuery, setDestQuery] = useState("");
  const [destPlace, setDestPlace] = useState<PlaceSelection | null>(null);
  const [destResults, setDestResults] = useState<PlaceSelection[]>([]);

  const [searching, setSearching] = useState<"start" | "dest" | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<CreateTripResult | null>(null);
  const [copied, setCopied] = useState(false);

  const handleSearch = async (target: "start" | "dest") => {
    const query = target === "start" ? startQuery : destQuery;
    if (query.trim().length < 3) {
      setError("Enter at least 3 characters to search for a place.");
      return;
    }
    setError(null);
    setSearching(target);
    try {
      const results = await searchPlaces(query);
      if (target === "start") setStartResults(results);
      else setDestResults(results);
      if (results.length === 0) {
        setError("No matching places found. You can still save the place name manually.");
      }
    } catch (err) {
      setError(toReadableError(err, "Place search failed."));
    } finally {
      setSearching(null);
    }
  };

  const handleUseMyLocationAsStart = async () => {
    setError(null);
    try {
      const coords = await getCurrentCoordsOnce();
      setStartPlace({
        label: "Current GPS location",
        latitude: coords.latitude,
        longitude: coords.longitude,
      });
      setStartQuery("Current GPS location");
      setStartResults([]);
    } catch (err) {
      setError(toReadableError(err, "Could not read your GPS location."));
    }
  };

  const handleCreate = async () => {
    setError(null);
    const parsedMax = Number(maxMembers);
    const parsedHours = Number(expiresHours);
    const parsed = createTripSchema.safeParse({
      title,
      note: note.trim() || undefined,
      startLabel: startPlace?.label || startQuery.trim() || undefined,
      destinationLabel: destPlace?.label || destQuery.trim() || undefined,
      maxMembers: Number.isFinite(parsedMax) ? Math.floor(parsedMax) : 15,
      expiresInHours: Number.isFinite(parsedHours) ? Math.floor(parsedHours) : 48,
    });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check trip details.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await createTrip({
        title: parsed.data.title,
        note: parsed.data.note ?? null,
        startLabel: parsed.data.startLabel ?? null,
        startLat: startPlace?.latitude ?? null,
        startLng: startPlace?.longitude ?? null,
        destinationLabel: parsed.data.destinationLabel ?? null,
        destinationLat: destPlace?.latitude ?? null,
        destinationLng: destPlace?.longitude ?? null,
        maxMembers: parsed.data.maxMembers,
        expiresInHours: parsed.data.expiresInHours,
      });
      setCreated(res);
    } catch (err) {
      setError(toReadableError(err, "Could not create trip room."));
    } finally {
      setSubmitting(false);
    }
  };

  if (created) {
    const inviteLink = buildInviteDeepLink(created.invite_code);
    return (
      <ScrollView style={styles.screen} contentContainerStyle={styles.container}>
        <Card>
          <Text style={styles.kicker}>ROOM CREATED</Text>
          <Text style={styles.title}>{created.title}</Text>
          <Text style={styles.subtitle}>
            Share this high-entropy invite code only with friends joining your ride. For security,
            the server stores only its SHA-256 hash — save or share it now.
          </Text>

          <View style={styles.codeBox}>
            <Text style={styles.codeText}>{created.invite_code}</Text>
            <Text style={styles.linkText}>{inviteLink}</Text>
          </View>

          <View style={styles.row}>
            <Button
              title={copied ? "Copied!" : "Copy code"}
              variant="secondary"
              icon={<Copy size={16} color={colors.text} />}
              onPress={async () => {
                await Clipboard.setStringAsync(created.invite_code);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              }}
              style={{ flex: 1 }}
            />
            <Button
              title="Share invite"
              variant="primary"
              icon={<Share2 size={16} color={colors.accentText} />}
              onPress={() =>
                void Share.share({
                  message: `Join my RideTogether trip "${created.title}" with code: ${created.invite_code}\n\nLink: ${inviteLink}`,
                })
              }
              style={{ flex: 1 }}
            />
          </View>

          <Button
            title="Open trip room"
            variant="success"
            onPress={() => router.replace(`/trip/${created.trip_id}`)}
          />
        </Card>
      </ScrollView>
    );
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
    >
      {!configured && configError ? <ConfigWarningBanner message={configError} /> : null}

      <Card>
        <Input
          label="Trip title *"
          value={title}
          onChangeText={setTitle}
          placeholder="e.g. Sunday Nandi Hills Ride"
          maxLength={80}
        />
        <Input
          label="Group note (optional)"
          value={note}
          onChangeText={setNote}
          placeholder="Meetup time, fuel stop, regroup note..."
          multiline
          maxLength={400}
        />
      </Card>

      <Card>
        <Text style={styles.sectionTitle}>Start location (optional)</Text>
        <Input
          label="Start point"
          value={startQuery}
          onChangeText={(text) => {
            setStartQuery(text);
            if (startPlace && text !== startPlace.label) setStartPlace(null);
          }}
          placeholder="Search city or landmark..."
        />
        <View style={styles.row}>
          <Button
            title="Search"
            variant="secondary"
            loading={searching === "start"}
            icon={<Search size={16} color={colors.text} />}
            onPress={() => void handleSearch("start")}
            style={{ flex: 1 }}
          />
          <Button
            title="Use my GPS"
            variant="secondary"
            icon={<MapPin size={16} color={colors.live} />}
            onPress={() => void handleUseMyLocationAsStart()}
            style={{ flex: 1 }}
          />
        </View>
        {startPlace ? (
          <Text style={styles.pinnedText}>
            Pinned: {startPlace.label} ({startPlace.latitude.toFixed(4)}, {startPlace.longitude.toFixed(4)})
          </Text>
        ) : null}
        {startResults.map((place, idx) => (
          <Pressable
            key={`${place.latitude}-${place.longitude}-${idx}`}
            style={styles.resultRow}
            onPress={() => {
              setStartPlace(place);
              setStartQuery(place.label);
              setStartResults([]);
            }}
          >
            <MapPin size={16} color={colors.live} />
            <Text style={styles.resultText}>{place.label}</Text>
          </Pressable>
        ))}

        <View style={styles.divider} />

        <Text style={styles.sectionTitle}>Destination (optional)</Text>
        <Input
          label="Destination"
          value={destQuery}
          onChangeText={(text) => {
            setDestQuery(text);
            if (destPlace && text !== destPlace.label) setDestPlace(null);
          }}
          placeholder="Search destination..."
        />
        <Button
          title="Search destination"
          variant="secondary"
          loading={searching === "dest"}
          icon={<Search size={16} color={colors.text} />}
          onPress={() => void handleSearch("dest")}
        />
        {destPlace ? (
          <Text style={styles.pinnedText}>
            Pinned: {destPlace.label} ({destPlace.latitude.toFixed(4)}, {destPlace.longitude.toFixed(4)})
          </Text>
        ) : null}
        {destResults.map((place, idx) => (
          <Pressable
            key={`${place.latitude}-${place.longitude}-${idx}`}
            style={styles.resultRow}
            onPress={() => {
              setDestPlace(place);
              setDestQuery(place.label);
              setDestResults([]);
            }}
          >
            <MapPin size={16} color={colors.danger} />
            <Text style={styles.resultText}>{place.label}</Text>
          </Pressable>
        ))}
      </Card>

      <Card>
        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <Input
              label="Max riders (2–50)"
              value={maxMembers}
              onChangeText={setMaxMembers}
              keyboardType="number-pad"
            />
          </View>
          <View style={{ flex: 1 }}>
            <Input
              label="Code expiry (hrs)"
              value={expiresHours}
              onChangeText={setExpiresHours}
              keyboardType="number-pad"
            />
          </View>
        </View>

        {error ? <Text style={styles.errorText}>{error}</Text> : null}

        <Button
          title="Create private room"
          onPress={handleCreate}
          loading={submitting}
          disabled={!configured}
        />
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  container: { padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xxxl },
  kicker: { ...typography.micro, color: colors.live },
  title: { ...typography.title },
  subtitle: { ...typography.body, color: colors.textSecondary },
  sectionTitle: { ...typography.heading },
  row: { flexDirection: "row", gap: spacing.sm },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: spacing.xs },
  codeBox: {
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.accent,
    borderRadius: radii.lg,
    padding: spacing.xl,
    alignItems: "center",
    gap: spacing.xs,
  },
  codeText: {
    fontSize: 28,
    fontWeight: "800",
    letterSpacing: 3,
    color: colors.accent,
  },
  linkText: { fontSize: 12, color: colors.textMuted },
  pinnedText: { fontSize: 12, color: colors.live, fontWeight: "600" },
  resultRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.bgElevated,
    padding: spacing.md,
    borderRadius: radii.md,
  },
  resultText: { flex: 1, fontSize: 13.5, color: colors.text },
  errorText: { color: colors.danger, fontSize: 13, fontWeight: "600" },
});
