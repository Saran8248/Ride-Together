import { describe, expect, it } from "vitest";
import { readEnvConfig } from "./env";

describe("env configuration validator", () => {
  it("flags placeholder or missing Supabase credentials", () => {
    const res = readEnvConfig({
      EXPO_PUBLIC_SUPABASE_URL: "https://YOUR_PROJECT_REF.supabase.co",
      EXPO_PUBLIC_SUPABASE_ANON_KEY: "YOUR_SUPABASE_ANON_KEY",
      EXPO_PUBLIC_MAP_STYLE_URL: "",
    });
    expect(res.supabaseConfigured).toBe(false);
    expect(res.mapConfigured).toBe(false);
    expect(res.issues.length).toBeGreaterThanOrEqual(2);
  });

  it("rejects Supabase secret/service_role keys in client config", () => {
    const fakeHeader = btoa(JSON.stringify({ alg: "HS256", typ: "JWT" }));
    const fakePayload = btoa(JSON.stringify({ role: "service_role" }));
    const fakeJwt = `${fakeHeader}.${fakePayload}.sig`;

    const res = readEnvConfig({
      EXPO_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
      EXPO_PUBLIC_SUPABASE_ANON_KEY: fakeJwt,
    });
    expect(res.supabaseConfigured).toBe(false);
    expect(res.issues.some((i) => i.includes("SECURITY ERROR"))).toBe(true);

    const secretKeyRes = readEnvConfig({
      EXPO_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
      EXPO_PUBLIC_SUPABASE_ANON_KEY: "sb_secret_123456",
    });
    expect(secretKeyRes.supabaseConfigured).toBe(false);
  });

  it("accepts valid public anon key and compliant style URL", () => {
    const fakeHeader = btoa(JSON.stringify({ alg: "HS256", typ: "JWT" }));
    const fakePayload = btoa(JSON.stringify({ role: "anon" }));
    const anonJwt = `${fakeHeader}.${fakePayload}.sig`;

    const res = readEnvConfig({
      EXPO_PUBLIC_SUPABASE_URL: "https://demo.supabase.co",
      EXPO_PUBLIC_SUPABASE_ANON_KEY: anonJwt,
      EXPO_PUBLIC_MAP_STYLE_URL: "https://tiles.example.com/style.json",
      EXPO_PUBLIC_ROUTING_PROVIDER: "osrm",
      EXPO_PUBLIC_ROUTING_BASE_URL: "https://router.example.com",
    });
    expect(res.supabaseConfigured).toBe(true);
    expect(res.mapConfigured).toBe(true);
    expect(res.routingConfigured).toBe(true);
    expect(res.issues).toEqual([]);
  });
});
