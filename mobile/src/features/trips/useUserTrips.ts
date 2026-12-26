import { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useAuth } from "@/features/auth/AuthContext";
import { subscribeUserTrips } from "@/lib/trips";
import type { UserTripSummary } from "@/types";

const LAST_TRIP_KEY = "ridetogether:selected_trip_id";

export function useUserTrips() {
  const { user } = useAuth();
  const [trips, setTrips] = useState<UserTripSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) {
      setTrips([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const unsub = subscribeUserTrips(
      user.uid,
      (list) => {
        setTrips(list);
        setLoading(false);
      },
      (err) => {
        setError(err.message);
        setLoading(false);
      }
    );
    return unsub;
  }, [user]);

  return { trips, loading, error };
}

export async function rememberSelectedTrip(tripId: string): Promise<void> {
  await AsyncStorage.setItem(LAST_TRIP_KEY, tripId);
}

export async function getRememberedTripId(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(LAST_TRIP_KEY);
  } catch {
    return null;
  }
}
