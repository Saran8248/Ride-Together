import AsyncStorage from "@react-native-async-storage/async-storage";
import * as TaskManager from "expo-task-manager";
import type * as Location from "expo-location";
import { tryGetSupabaseClient } from "@/lib/supabase";
import { validateLocationSample } from "@/utils/locationValidation";
import type { ActiveTrackingState } from "@/types";

export const BACKGROUND_LOCATION_TASK = "ridetogether-background-location-task";
const ACTIVE_TRACKING_KEY = "ridetogether:active_tracking_state";
const RETRY_QUEUE_KEY = "ridetogether:location_retry_queue";
const MAX_RETRY_ITEMS = 10;

export interface PendingLocationPayload {
  trip_id: string;
  user_id: string;
  latitude: number;
  longitude: number;
  accuracy_m: number | null;
  speed_mps: number | null;
  heading_deg: number | null;
  sharing_state: "sharing" | "stale";
  is_suspect: boolean;
  recorded_at: string;
}

export async function getActiveTrackingState(): Promise<ActiveTrackingState | null> {
  try {
    const raw = await AsyncStorage.getItem(ACTIVE_TRACKING_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as ActiveTrackingState;
  } catch {
    return null;
  }
}

export async function setActiveTrackingState(state: ActiveTrackingState | null): Promise<void> {
  if (!state) {
    await AsyncStorage.removeItem(ACTIVE_TRACKING_KEY);
    await AsyncStorage.removeItem(RETRY_QUEUE_KEY);
    return;
  }
  await AsyncStorage.setItem(ACTIVE_TRACKING_KEY, JSON.stringify(state));
}

async function readRetryQueue(): Promise<PendingLocationPayload[]> {
  try {
    const raw = await AsyncStorage.getItem(RETRY_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as PendingLocationPayload[]) : [];
  } catch {
    return [];
  }
}

async function saveRetryItem(item: PendingLocationPayload): Promise<number> {
  const existing = await readRetryQueue();
  // Keep only the latest reading per (trip_id, user_id) to prevent unbounded growth
  const filtered = existing.filter(
    (entry) => !(entry.trip_id === item.trip_id && entry.user_id === item.user_id)
  );
  const next = [...filtered, item].slice(-MAX_RETRY_ITEMS);
  await AsyncStorage.setItem(RETRY_QUEUE_KEY, JSON.stringify(next));
  return next.length;
}

export async function flushPendingLocationUploads(): Promise<number> {
  const supabase = tryGetSupabaseClient();
  if (!supabase) return 0;

  const queue = await readRetryQueue();
  if (queue.length === 0) return 0;

  const remaining: PendingLocationPayload[] = [];
  for (const item of queue) {
    // Skip payloads that are too old to satisfy server timestamp window (5 min)
    const ageMs = Date.now() - Date.parse(item.recorded_at);
    if (!Number.isFinite(ageMs) || ageMs > 5 * 60_000) {
      continue;
    }
    const { error } = await supabase
      .from("live_locations")
      .upsert(item, { onConflict: "trip_id,user_id" });
    if (error) {
      remaining.push(item);
    }
  }

  await AsyncStorage.setItem(RETRY_QUEUE_KEY, JSON.stringify(remaining));
  return remaining.length;
}

export async function processLocationBatch(locations: Location.LocationObject[]): Promise<void> {
  const tracking = await getActiveTrackingState();
  if (!tracking) return;

  const supabase = tryGetSupabaseClient();
  if (!supabase) return;

  const {
    data: { session },
  } = await supabase.auth.getSession();
  const userId = session?.user?.id;
  if (!userId) {
    await setActiveTrackingState({
      ...tracking,
      lastError: "Session expired. Sign in again to resume location sharing.",
    });
    return;
  }

  // Pick the most recent location in this batch
  const sorted = [...locations].sort((a, b) => (b.timestamp ?? 0) - (a.timestamp ?? 0));
  const latest = sorted[0];
  if (!latest) return;

  const recordedAtMs = latest.timestamp || Date.now();
  const accuracyM =
    typeof latest.coords.accuracy === "number" && Number.isFinite(latest.coords.accuracy)
      ? Math.max(0, latest.coords.accuracy)
      : null;
  const speedMps =
    typeof latest.coords.speed === "number" && Number.isFinite(latest.coords.speed) && latest.coords.speed >= 0
      ? Math.min(latest.coords.speed, 150)
      : null;
  const headingDeg =
    typeof latest.coords.heading === "number" &&
    Number.isFinite(latest.coords.heading) &&
    latest.coords.heading >= 0 &&
    latest.coords.heading <= 360
      ? latest.coords.heading
      : null;

  const validation = validateLocationSample(
    {
      latitude: latest.coords.latitude,
      longitude: latest.coords.longitude,
      accuracyM,
      speedMps,
      headingDeg,
      recordedAtMs,
    },
    tracking.lastSample
  );

  if (!validation.valid) {
    await setActiveTrackingState({
      ...tracking,
      lastError: validation.reasons[0] ?? "Ignored invalid GPS reading.",
    });
    return;
  }

  const payload: PendingLocationPayload = {
    trip_id: tracking.tripId,
    user_id: userId,
    latitude: latest.coords.latitude,
    longitude: latest.coords.longitude,
    accuracy_m: accuracyM,
    speed_mps: speedMps,
    heading_deg: headingDeg,
    sharing_state: "sharing",
    is_suspect: validation.isSuspect,
    recorded_at: new Date(recordedAtMs).toISOString(),
  };

  // Flush any previously queued reading first, then upsert latest row (one row per trip+user)
  await flushPendingLocationUploads();

  const { error } = await supabase
    .from("live_locations")
    .upsert(payload, { onConflict: "trip_id,user_id" });

  if (error) {
    const pendingCount = await saveRetryItem(payload);
    await setActiveTrackingState({
      ...tracking,
      lastRecordedAt: payload.recorded_at,
      lastError: error.message,
      pendingRetryCount: pendingCount,
    });
    return;
  }

  const remainingAfterSuccess = (await readRetryQueue()).length;
  await setActiveTrackingState({
    ...tracking,
    lastUploadedAt: new Date().toISOString(),
    lastRecordedAt: payload.recorded_at,
    lastError: validation.poorAccuracy ? validation.reasons[0] ?? null : null,
    lastSample: {
      latitude: payload.latitude,
      longitude: payload.longitude,
      accuracyM: payload.accuracy_m,
      recordedAtMs,
    },
    pendingRetryCount: remainingAfterSuccess,
  });
}

/**
 * Module-scope registration required by expo-task-manager (Blueprint Section 5.3).
 * This file MUST be imported from app/_layout.tsx before UI execution.
 */
if (!TaskManager.isTaskDefined(BACKGROUND_LOCATION_TASK)) {
  TaskManager.defineTask(BACKGROUND_LOCATION_TASK, async ({ data, error }) => {
    if (error) {
      const current = await getActiveTrackingState();
      if (current) {
        await setActiveTrackingState({
          ...current,
          lastError: error.message || "Background location task error.",
        });
      }
      return;
    }

    const payload = data as { locations?: Location.LocationObject[] } | undefined;
    if (payload?.locations && payload.locations.length > 0) {
      await processLocationBatch(payload.locations);
    }
  });
}
