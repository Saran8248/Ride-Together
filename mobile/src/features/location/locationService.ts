import * as Location from "expo-location";
import { setMySharingEnabled } from "@/lib/trips";
import type { LatLng } from "@/lib/distance";
import {
  BACKGROUND_LOCATION_TASK,
  getActiveBgState,
  processLocationBatch,
  setActiveBgState,
} from "@/tasks/backgroundLocationTask";

const GPS_INTERVAL_MS = Math.min(
  Math.max(Number(process.env.EXPO_PUBLIC_GPS_INTERVAL_MS || 8000), 3000),
  60000
);
const GPS_DISTANCE_M = Math.min(
  Math.max(Number(process.env.EXPO_PUBLIC_GPS_DISTANCE_M || 15), 5),
  200
);

export async function startTripSharing(
  tripId: string,
  uid: string
): Promise<{ backgroundGranted: boolean; warning?: string }> {
  const servicesEnabled = await Location.hasServicesEnabledAsync();
  if (!servicesEnabled) {
    throw new Error("Location services (GPS) are turned off. Enable GPS in Settings and retry.");
  }

  const fg = await Location.requestForegroundPermissionsAsync();
  if (fg.status !== Location.PermissionStatus.GRANTED) {
    throw new Error(
      fg.canAskAgain
        ? "Location permission denied. You stay in the trip as paused."
        : "Location permission permanently denied. Enable it in App Settings."
    );
  }

  let backgroundGranted = false;
  try {
    const bg = await Location.requestBackgroundPermissionsAsync();
    backgroundGranted = bg.status === Location.PermissionStatus.GRANTED;
  } catch {
    backgroundGranted = false;
  }

  // Flip sharingEnabled=true in Firebase FIRST so security rules allow location writes
  await setMySharingEnabled(tripId, uid, true);
  await setActiveBgState({
    tripId,
    uid,
    lastSample: null,
    lastUploadedAt: null,
    lastError: null,
  });

  try {
    // Immediate first fix so teammates see your pin right away
    try {
      const initial = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      await processLocationBatch([initial]);
    } catch {
      // Background task will supply first fix once GPS locks
    }

    const already = await Location.hasStartedLocationUpdatesAsync(BACKGROUND_LOCATION_TASK);
    if (already) {
      await Location.stopLocationUpdatesAsync(BACKGROUND_LOCATION_TASK);
    }

    await Location.startLocationUpdatesAsync(BACKGROUND_LOCATION_TASK, {
      accuracy: Location.Accuracy.Balanced,
      timeInterval: GPS_INTERVAL_MS,
      distanceInterval: GPS_DISTANCE_M,
      deferredUpdatesInterval: GPS_INTERVAL_MS,
      showsBackgroundLocationIndicator: true,
      pausesUpdatesAutomatically: false,
      foregroundService: {
        notificationTitle: "RideTogether is sharing your location",
        notificationBody: "Tap to return to the live map and pause sharing anytime.",
        notificationColor: "#1F6344",
      },
    });

    return {
      backgroundGranted,
      warning: backgroundGranted
        ? undefined
        : "Background permission wasn't granted. Sharing continues while the app stays open.",
    };
  } catch (err) {
    await setActiveBgState(null);
    await setMySharingEnabled(tripId, uid, false).catch(() => undefined);
    throw err;
  }
}

export async function stopTripSharing(tripId: string, uid: string): Promise<void> {
  try {
    const started = await Location.hasStartedLocationUpdatesAsync(BACKGROUND_LOCATION_TASK);
    if (started) {
      await Location.stopLocationUpdatesAsync(BACKGROUND_LOCATION_TASK);
    }
  } catch {
    // OS may have stopped task already
  }
  await setActiveBgState(null);
  await setMySharingEnabled(tripId, uid, false).catch(() => undefined);
}

export async function getCurrentCoordsOnce(): Promise<LatLng> {
  const enabled = await Location.hasServicesEnabledAsync();
  if (!enabled) throw new Error("Location services are turned off.");
  const fg = await Location.requestForegroundPermissionsAsync();
  if (fg.status !== Location.PermissionStatus.GRANTED) {
    throw new Error("Location permission is needed to find your position.");
  }
  const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
  return { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
}

export { getActiveBgState };
