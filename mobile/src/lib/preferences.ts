import AsyncStorage from "@react-native-async-storage/async-storage";

export interface SafetyPreferences {
  autoExpireAfterTrip: boolean;
  audioAlerts: boolean;
  emergencyReminder: boolean;
}

const PREFS_KEY = "ridetogether:safety_prefs";

export const DEFAULT_PREFS: SafetyPreferences = {
  autoExpireAfterTrip: true,
  audioAlerts: false,
  emergencyReminder: false,
};

export async function loadSafetyPreferences(): Promise<SafetyPreferences> {
  try {
    const raw = await AsyncStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    return { ...DEFAULT_PREFS, ...(JSON.parse(raw) as Partial<SafetyPreferences>) };
  } catch {
    return DEFAULT_PREFS;
  }
}

export async function saveSafetyPreferences(prefs: SafetyPreferences): Promise<void> {
  await AsyncStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
}
