import * as Location from "expo-location";
import { ref, remove, serverTimestamp, set, update } from "firebase/database";
import { getFirebaseMobile } from "./firebase";

export const MOBILE_LOCATION_OPTIONS: Location.LocationOptions = {
  accuracy: Location.Accuracy.Balanced,
  timeInterval: 8000, // Moderate interval — do NOT poll every second by default
  distanceInterval: 15, // Meters
};

/**
 * Request foreground permission ONLY when the rider explicitly opts in for a trip.
 * Background tracking is intentionally deferred until foreground tracking is field-tested.
 */
export async function requestForegroundLocationConsent(): Promise<{
  granted: boolean;
  reason?: string;
}> {
  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== "granted") {
    return {
      granted: false,
      reason: "Location permission denied. You stay in the trip as 'not sharing'.",
    };
  }
  return { granted: true };
}

export async function startForegroundTripTracking(
  tripId: string,
  uid: string
): Promise<Location.LocationSubscription> {
  const { db } = getFirebaseMobile();
  await update(ref(db, `tripMembers/${tripId}/${uid}`), {
    sharingEnabled: true,
    updatedAt: Date.now(),
  });

  return Location.watchPositionAsync(MOBILE_LOCATION_OPTIONS, async (pos) => {
    const speedMps =
      typeof pos.coords.speed === "number" && pos.coords.speed >= 0
        ? Math.min(pos.coords.speed, 120)
        : null;
    const isStopped = speedMps !== null && speedMps <= 1.2;

    await set(ref(db, `tripLocations/${tripId}/${uid}`), {
      latitude: pos.coords.latitude,
      longitude: pos.coords.longitude,
      accuracyMeters: Math.max(0, pos.coords.accuracy ?? 25),
      speedMps,
      headingDegrees:
        typeof pos.coords.heading === "number" &&
        pos.coords.heading >= 0 &&
        pos.coords.heading <= 360
          ? pos.coords.heading
          : null,
      recordedAt: pos.timestamp || Date.now(),
      serverReceivedAt: serverTimestamp(),
      status: isStopped ? "stopped" : "current",
      isSimulated: false,
    });
  });
}

export async function stopForegroundTripTracking(
  tripId: string,
  uid: string,
  subscription: Location.LocationSubscription | null
): Promise<void> {
  subscription?.remove();
  const { db } = getFirebaseMobile();
  await update(ref(db, `tripMembers/${tripId}/${uid}`), {
    sharingEnabled: false,
    updatedAt: Date.now(),
  });
  await remove(ref(db, `tripLocations/${tripId}/${uid}`));
}
