import * as Location from "expo-location";
import { Platform } from "react-native";
import { envState } from "@/lib/env";
import {
  BACKGROUND_LOCATION_TASK,
  flushPendingLocationUploads,
  getActiveTrackingState,
  processLocationBatch,
  setActiveTrackingState,
} from "@/tasks/backgroundLocationTask";
import { setLocationSharing } from "./tripService";
import type { ActiveTrackingState, Coordinates, PermissionDiagnostics } from "@/types";

export async function inspectLocationPermissions(): Promise<PermissionDiagnostics> {
  const servicesEnabled = await Location.hasServicesEnabledAsync();
  const fg = await Location.getForegroundPermissionsAsync();
  const bg = await Location.getBackgroundPermissionsAsync();

  const androidScope =
    Platform.OS === "android" && fg.android?.accuracy
      ? fg.android.accuracy === "fine"
        ? "fine"
        : "coarse"
      : "unknown";

  return {
    servicesEnabled,
    foregroundStatus: fg.status,
    backgroundStatus: bg.status,
    accuracyScope: androidScope,
    canAskForegroundAgain: fg.canAskAgain,
    canAskBackgroundAgain: bg.canAskAgain,
  };
}

/**
 * Explicit opt-in permission flow:
 * 1. Checks GPS / Location Services enabled
 * 2. Requests foreground precise location
 * 3. Attempts background location (only after prominent disclosure modal is accepted)
 * Never called automatically on app launch or login.
 */
export async function requestTripLocationPermissions(): Promise<{
  foregroundGranted: boolean;
  backgroundGranted: boolean;
  approximateOnly: boolean;
  message?: string;
}> {
  const servicesEnabled = await Location.hasServicesEnabledAsync();
  if (!servicesEnabled) {
    return {
      foregroundGranted: false,
      backgroundGranted: false,
      approximateOnly: false,
      message: "Device GPS / Location Services are turned off. Enable Location in system settings and retry.",
    };
  }

  const fg = await Location.requestForegroundPermissionsAsync();
  if (fg.status !== Location.PermissionStatus.GRANTED) {
    return {
      foregroundGranted: false,
      backgroundGranted: false,
      approximateOnly: false,
      message: fg.canAskAgain
        ? "Location permission is required to share your position. You can still view the room without sharing."
        : "Location permission is permanently denied. Enable it in Android App Settings to share your location.",
    };
  }

  const approximateOnly =
    Platform.OS === "android" && fg.android?.accuracy === "coarse";

  // Request background permission for locked-screen tracking (may be denied while foreground stays allowed)
  let backgroundGranted = false;
  try {
    const bg = await Location.requestBackgroundPermissionsAsync();
    backgroundGranted = bg.status === Location.PermissionStatus.GRANTED;
  } catch {
    backgroundGranted = false;
  }

  return {
    foregroundGranted: true,
    backgroundGranted,
    approximateOnly,
    message: !backgroundGranted
      ? "Background location permission was not granted. Tracking will work only while the app stays open on screen."
      : approximateOnly
        ? "Approximate location is enabled. Switch to Precise location in App Settings for accurate rider pins."
        : undefined,
  };
}

/**
 * Starts trip-scoped foreground service + background location updates.
 * Shows a persistent Android notification while sharing.
 */
export async function startTripLocationSharing(tripId: string): Promise<{
  backgroundActive: boolean;
  warning?: string;
}> {
  const permissionResult = await requestTripLocationPermissions();
  if (!permissionResult.foregroundGranted) {
    throw new Error(permissionResult.message ?? "Location permission denied.");
  }

  // Enable sharing flag in Supabase FIRST so RLS allows live_locations upsert
  await setLocationSharing(tripId, true);

  const initialState: ActiveTrackingState = {
    tripId,
    startedAt: new Date().toISOString(),
    lastUploadedAt: null,
    lastRecordedAt: null,
    lastError: permissionResult.message ?? null,
    lastSample: null,
    pendingRetryCount: 0,
  };
  await setActiveTrackingState(initialState);

  try {
    // Capture an initial fix immediately so teammates don't wait for the first interval
    try {
      const current = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      await processLocationBatch([current]);
    } catch {
      // Background task will pick up the next fix once GPS locks
    }

    const alreadyStarted = await Location.hasStartedLocationUpdatesAsync(BACKGROUND_LOCATION_TASK);
    if (alreadyStarted) {
      await Location.stopLocationUpdatesAsync(BACKGROUND_LOCATION_TASK);
    }

    await Location.startLocationUpdatesAsync(BACKGROUND_LOCATION_TASK, {
      accuracy: Location.Accuracy.Balanced,
      timeInterval: envState.config.gpsIntervalMs,
      distanceInterval: envState.config.gpsDistanceMeters,
      deferredUpdatesInterval: envState.config.gpsIntervalMs,
      showsBackgroundLocationIndicator: true,
      pausesUpdatesAutomatically: false,
      activityType: Location.ActivityType.AutomotiveNavigation,
      foregroundService: {
        notificationTitle: "RideTogether is sharing your location",
        notificationBody: "Active trip tracking is ON. Tap to return to the trip and stop sharing anytime.",
        notificationColor: "#F59E0B",
      },
    });

    return {
      backgroundActive: permissionResult.backgroundGranted,
      warning: permissionResult.message,
    };
  } catch (err) {
    // Roll back server sharing flag & local state if starting the OS service fails
    await setActiveTrackingState(null);
    await setLocationSharing(tripId, false).catch(() => undefined);
    throw err;
  }
}

/**
 * Stops location updates immediately, clears local tracking state, and deletes own live_locations row.
 */
export async function stopTripLocationSharing(tripId: string): Promise<void> {
  try {
    const started = await Location.hasStartedLocationUpdatesAsync(BACKGROUND_LOCATION_TASK);
    if (started) {
      await Location.stopLocationUpdatesAsync(BACKGROUND_LOCATION_TASK);
    }
  } catch {
    // Task may already be stopped or unregistered after OS kill
  }

  await setActiveTrackingState(null);

  // Server RPC turns sharing_enabled=false and deletes live_locations row
  await setLocationSharing(tripId, false).catch(() => undefined);
}

export async function isLocationTaskRunning(): Promise<boolean> {
  try {
    return await Location.hasStartedLocationUpdatesAsync(BACKGROUND_LOCATION_TASK);
  } catch {
    return false;
  }
}

export async function getTrackingStatus(): Promise<ActiveTrackingState | null> {
  return getActiveTrackingState();
}

export async function retryQueuedUploads(): Promise<number> {
  return flushPendingLocationUploads();
}

/**
 * One-shot foreground position lookup for "Centre on me" or trip origin selection.
 */
export async function getCurrentCoordsOnce(): Promise<Coordinates> {
  const servicesEnabled = await Location.hasServicesEnabledAsync();
  if (!servicesEnabled) {
    throw new Error("Location services are turned off.");
  }
  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== Location.PermissionStatus.GRANTED) {
    throw new Error("Location permission is required to centre on your position.");
  }
  const pos = await Location.getCurrentPositionAsync({
    accuracy: Location.Accuracy.Balanced,
  });
  return {
    latitude: pos.coords.latitude,
    longitude: pos.coords.longitude,
  };
}
