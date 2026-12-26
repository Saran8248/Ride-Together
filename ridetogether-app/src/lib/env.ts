import type { RoutingProviderType } from "@/types";

export interface AppEnvConfig {
  supabaseUrl: string;
  supabaseAnonKey: string;
  mapStyleUrl: string;
  mapAttribution: string;
  routingProvider: RoutingProviderType;
  routingBaseUrl: string;
  routingApiKey: string;
  routingAttribution: string;
  gpsIntervalMs: number;
  gpsDistanceMeters: number;
  geocodeUrl: string;
  supportEmail: string;
  privacyPolicyUrl: string;
}

export interface EnvValidationResult {
  config: AppEnvConfig;
  supabaseConfigured: boolean;
  mapConfigured: boolean;
  routingConfigured: boolean;
  issues: string[];
}

function isPlaceholder(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  return (
    trimmed.includes("YOUR_PROJECT_REF") ||
    trimmed.includes("YOUR_SUPABASE_ANON_KEY") ||
    trimmed.includes("YOUR_COMPLIANT_STYLE_PROVIDER") ||
    trimmed.includes("YOUR_KEY")
  );
}

/**
 * Basic safety check to prevent accidentally shipping a Supabase service_role JWT
 * in client-side Expo environment variables.
 */
function looksLikeServiceRoleKey(key: string): boolean {
  const trimmed = key.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("sb_secret_")) return true;
  const parts = trimmed.split(".");
  if (parts.length !== 3 || !parts[1]) return false;
  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    if (typeof atob === "function") {
      const payload = JSON.parse(atob(padded)) as { role?: string };
      return payload.role === "service_role";
    }
  } catch {
    return false;
  }
  return false;
}

function parsePositiveInt(raw: string | undefined, fallback: number, min: number, max: number): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(Math.max(Math.round(num), min), max);
}

function parseRoutingProvider(raw: string | undefined): RoutingProviderType {
  const value = (raw ?? "osrm").trim().toLowerCase();
  if (value === "openrouteservice") return "openrouteservice";
  if (value === "none") return "none";
  return "osrm";
}

export function readEnvConfig(source: Record<string, string | undefined> = process.env): EnvValidationResult {
  const supabaseUrl = (source.EXPO_PUBLIC_SUPABASE_URL ?? "").trim();
  const supabaseAnonKey = (source.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? "").trim();
  const mapStyleUrl = (source.EXPO_PUBLIC_MAP_STYLE_URL ?? "").trim();
  const mapAttribution = (source.EXPO_PUBLIC_MAP_ATTRIBUTION ?? "© OpenStreetMap contributors").trim();
  const routingProvider = parseRoutingProvider(source.EXPO_PUBLIC_ROUTING_PROVIDER);
  const routingBaseUrl = (source.EXPO_PUBLIC_ROUTING_BASE_URL ?? "").trim().replace(/\/+$/, "");
  const routingApiKey = (source.EXPO_PUBLIC_ROUTING_API_KEY ?? "").trim();
  const routingAttribution = (
    source.EXPO_PUBLIC_ROUTING_ATTRIBUTION ?? "Routing via configured provider"
  ).trim();

  const issues: string[] = [];

  if (looksLikeServiceRoleKey(supabaseAnonKey)) {
    issues.push(
      "SECURITY ERROR: EXPO_PUBLIC_SUPABASE_ANON_KEY appears to be a privileged service_role/secret key. Remove it immediately and use only the public anon/publishable key."
    );
  }

  const supabaseConfigured =
    !isPlaceholder(supabaseUrl) &&
    !isPlaceholder(supabaseAnonKey) &&
    /^https?:\/\//.test(supabaseUrl) &&
    !looksLikeServiceRoleKey(supabaseAnonKey);

  if (!supabaseConfigured) {
    issues.push(
      "Supabase is not configured. Copy .env.example to .env and set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY."
    );
  }

  const mapConfigured = !isPlaceholder(mapStyleUrl) && /^https?:\/\//.test(mapStyleUrl);
  if (!mapConfigured) {
    issues.push(
      "MapLibre style URL is not configured. Set EXPO_PUBLIC_MAP_STYLE_URL to a compliant tile/style provider."
    );
  }

  const routingConfigured =
    routingProvider !== "none" &&
    /^https?:\/\//.test(routingBaseUrl) &&
    (routingProvider === "osrm" || routingApiKey.length > 0);

  return {
    config: {
      supabaseUrl,
      supabaseAnonKey,
      mapStyleUrl,
      mapAttribution,
      routingProvider,
      routingBaseUrl,
      routingApiKey,
      routingAttribution,
      gpsIntervalMs: parsePositiveInt(source.EXPO_PUBLIC_GPS_INTERVAL_MS, 8000, 3000, 60000),
      gpsDistanceMeters: parsePositiveInt(source.EXPO_PUBLIC_GPS_DISTANCE_M, 15, 5, 200),
      geocodeUrl: (source.EXPO_PUBLIC_GEOCODE_URL ?? "https://photon.komoot.io/api").trim().replace(/\/+$/, ""),
      supportEmail: (source.EXPO_PUBLIC_SUPPORT_EMAIL ?? "").trim(),
      privacyPolicyUrl: (source.EXPO_PUBLIC_PRIVACY_POLICY_URL ?? "").trim(),
    },
    supabaseConfigured,
    mapConfigured,
    routingConfigured,
    issues,
  };
}

export const envState = readEnvConfig();
