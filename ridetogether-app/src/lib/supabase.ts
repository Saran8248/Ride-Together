import "react-native-url-polyfill/auto";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { envState } from "./env";

let clientInstance: SupabaseClient | null = null;

export function isSupabaseConfigured(): boolean {
  return envState.supabaseConfigured;
}

export function getSupabaseConfigError(): string {
  const supabaseIssue = envState.issues.find(
    (msg) => msg.includes("SUPABASE") || msg.includes("Supabase") || msg.includes("SECURITY ERROR")
  );
  return (
    supabaseIssue ??
    "Supabase credentials are missing. Copy .env.example to .env and configure EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY."
  );
}

/**
 * Returns the configured Supabase client, or throws a clear configuration error
 * if .env has not been set up (never fakes backend success).
 */
export function getSupabaseClient(): SupabaseClient {
  if (!envState.supabaseConfigured) {
    throw new Error(getSupabaseConfigError());
  }
  if (!clientInstance) {
    clientInstance = createClient(envState.config.supabaseUrl, envState.config.supabaseAnonKey, {
      auth: {
        storage: AsyncStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
      realtime: {
        params: {
          eventsPerSecond: 4,
        },
      },
    });
  }
  return clientInstance;
}

export function tryGetSupabaseClient(): SupabaseClient | null {
  if (!envState.supabaseConfigured) return null;
  return getSupabaseClient();
}
