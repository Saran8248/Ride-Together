import AsyncStorage from "@react-native-async-storage/async-storage";
import * as TaskManager from "expo-task-manager";
import type * as Location from "expo-location";
import { validateGpsSample } from "@/lib/distance";

export const BACKGROUND_LOCATION_TASK = "ridetogether-firebase-bg-location";
const ACTIVE_TASK_KEY = "ridetogether:active_bg_trip";

export interface ActiveBgState {
  tripId: string;
  uid: string;
  lastSample: { latitude: number; longitude: number; recordedAt: number } | null;
  lastUploadedAt: number | null;
  lastError: string | null;
}

export async function getActiveBgState(): Promise<ActiveBgState | null> {
  try {
    const raw = await AsyncStorage.getItem(ACTIVE_TASK_KEY);
    return raw ? (JSON.parse(raw) as ActiveBgState) : null;
  } catch {
    return null;
  }
}

export async function setActiveBgState(state: ActiveBgState | null): Promise<void> {
  if (!state) {
    await AsyncStorage.removeItem(ACTIVE_TASK_KEY);
    return;
  }
  await AsyncStorage.setItem(ACTIVE_TASK_KEY, JSON.stringify(state));
}

export async function processLocationBatch(locations: Location.LocationObject[]): Promise<void> {
  const state = await getActiveBgState();
  if (!state) return;

  // Lazy imports keep cold APK startup free of Firebase initialization side-effects
  const { getFirebaseMobile } = await import("@/lib/firebase");
  const { publishMyLocation } = await import("@/lib/trips");

  const { auth } = getFirebaseMobile();
  const uid = auth.currentUser?.uid || state.uid;
  if (!uid) return;

  const latest = [...locations].sort((a, b) => (b.timestamp ?? 0) - (a.timestamp ?? 0))[0];
  if (!latest) return;

  const recordedAt = latest.timestamp || Date.now();
  const accuracyMeters =
    typeof latest.coords.accuracy === "number" && Number.isFinite(latest.coords.accuracy)
      ? Math.max(0, latest.coords.accuracy)
      : 25;

  const check = validateGpsSample(
    {
      latitude: latest.coords.latitude,
      longitude: latest.coords.longitude,
      accuracyMeters,
      recordedAt,
    },
    state.lastSample
  );

  if (!check.valid) {
    await setActiveBgState({ ...state, lastError: check.reason || "Invalid GPS sample ignored" });
    return;
  }

  const speedMps =
    typeof latest.coords.speed === "number" &&
    Number.isFinite(latest.coords.speed) &&
    latest.coords.speed >= 0
      ? Math.min(latest.coords.speed, 120)
      : null;

  const headingDegrees =
    typeof latest.coords.heading === "number" &&
    Number.isFinite(latest.coords.heading) &&
    latest.coords.heading >= 0 &&
    latest.coords.heading <= 360
      ? latest.coords.heading
      : null;

  try {
    await publishMyLocation(state.tripId, uid, {
      latitude: latest.coords.latitude,
      longitude: latest.coords.longitude,
      accuracyMeters,
      speedMps,
      headingDegrees,
      recordedAt,
    });
    await setActiveBgState({
      ...state,
      lastSample: {
        latitude: latest.coords.latitude,
        longitude: latest.coords.longitude,
        recordedAt,
      },
      lastUploadedAt: Date.now(),
      lastError: null,
    });
  } catch (err) {
    await setActiveBgState({
      ...state,
      lastError: err instanceof Error ? err.message : "Network error sending GPS",
    });
  }
}

/**
 * Module-scope registration required by expo-task-manager.
 * Wrapped in try/catch so a platform mismatch never crashes app startup on launch.
 */
try {
  if (!TaskManager.isTaskDefined(BACKGROUND_LOCATION_TASK)) {
    TaskManager.defineTask(BACKGROUND_LOCATION_TASK, async ({ data, error }) => {
      if (error) {
        const current = await getActiveBgState();
        if (current) {
          await setActiveBgState({ ...current, lastError: error.message });
        }
        return;
      }
      const payload = data as { locations?: Location.LocationObject[] } | undefined;
      if (payload?.locations?.length) {
        await processLocationBatch(payload.locations);
      }
    });
  }
} catch {
  // TaskManager unavailable on this runtime; foreground tracking still works.
}
