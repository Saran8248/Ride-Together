import { describe, expect, it } from "vitest";
import {
  computeEffectiveStatus,
  createTripSchema,
  distanceMeters,
  formatApproxDistance,
  formatJoinCode,
  formatRelativeTime,
  formatSpeedKmh,
  getInitials,
  joinCodeSchema,
  locationPayloadSchema,
  normalizeJoinCode,
  shouldPublishLocation,
  safeInternalPath,
  signUpSchema,
} from "@/lib/validation";
import { buildMockRiders } from "@/lib/mock/demoRiders";
import { LOCATION_THRESHOLDS } from "@/lib/types";

describe("Validation & formatting helpers", () => {
  it("normalizes and formats 6-character join codes", () => {
    expect(normalizeJoinCode(" ab-9k 2x ")).toBe("AB9K2X");
    expect(formatJoinCode("AB9K2X")).toBe("AB9-K2X");
    expect(joinCodeSchema.safeParse("ab9-k2x").success).toBe(true);
    expect(joinCodeSchema.safeParse("123").success).toBe(false);
    expect(joinCodeSchema.safeParse("ABCD$%").success).toBe(false);
  });

  it("accepts safe internal return paths and rejects external redirects", () => {
    expect(safeInternalPath("/trips/abc?tab=map#riders")).toBe("/trips/abc?tab=map#riders");
    expect(safeInternalPath("//attacker.example/path")).toBe("/dashboard");
    expect(safeInternalPath("/\\\\attacker.example/path")).toBe("/dashboard");
    expect(safeInternalPath("https://attacker.example/path")).toBe("/dashboard");
  });

  it("validates sign-up and trip creation schemas", () => {
    expect(
      signUpSchema.safeParse({
        displayName: "Arjun Rao",
        bikeLabel: "RE Himalayan 450",
        email: "arjun@example.com",
        password: "strong-password-1",
      }).success
    ).toBe(true);

    expect(
      signUpSchema.safeParse({
        displayName: "A",
        email: "bad-email",
        password: "short",
      }).success
    ).toBe(false);

    expect(
      createTripSchema.safeParse({
        name: "Nandi Hills Ride",
        durationHours: 24,
        maxMembers: 15,
      }).success
    ).toBe(true);

    expect(
      createTripSchema.safeParse({
        name: "Hi",
        durationHours: 24,
        maxMembers: 1,
      }).success
    ).toBe(false);
  });

  it("validates coordinate ranges strictly", () => {
    expect(
      locationPayloadSchema.safeParse({
        latitude: 13.0827,
        longitude: 77.5902,
        accuracyMeters: 12,
        speedMps: 15.4,
        headingDegrees: 90,
        recordedAt: Date.now(),
      }).success
    ).toBe(true);

    expect(
      locationPayloadSchema.safeParse({
        latitude: 95,
        longitude: 77.5902,
        accuracyMeters: 12,
        speedMps: null,
        headingDegrees: null,
        recordedAt: Date.now(),
      }).success
    ).toBe(false);

    expect(
      locationPayloadSchema.safeParse({
        latitude: 13.08,
        longitude: -185,
        accuracyMeters: -2,
        speedMps: 200,
        headingDegrees: 400,
        recordedAt: Date.now(),
      }).success
    ).toBe(false);
  });

  it("computes initials, speed, distance and relative timestamps", () => {
    expect(getInitials("Arjun Rao")).toBe("AR");
    expect(getInitials("Meera")).toBe("ME");
    expect(formatSpeedKmh(10)).toBe("36 km/h");
    expect(formatSpeedKmh(null)).toBe("—");

    const dist = distanceMeters(13.0827, 77.5902, 13.0927, 77.5902);
    expect(dist).toBeGreaterThan(1050);
    expect(dist).toBeLessThan(1170);
    expect(formatApproxDistance(dist)).toBe("~1.1 km");
    expect(formatApproxDistance(453)).toBe("~450 m");

    const now = 1_700_000_000_000;
    expect(formatRelativeTime(now - 2_000, now)).toBe("Just now");
    expect(formatRelativeTime(now - 18_000, now)).toBe("18s ago");
    expect(formatRelativeTime(now - 125_000, now)).toBe("2m ago");
  });
});

describe("Honest location status computation", () => {
  const now = 1_700_000_000_000;

  it("returns not_sharing when consent is false or member left", () => {
    expect(
      computeEffectiveStatus(
        { sharingEnabled: false, membershipStatus: "active" },
        { serverReceivedAt: now - 1_000, speedMps: 15, status: "current" },
        now
      )
    ).toBe("not_sharing");

    expect(
      computeEffectiveStatus(
        { sharingEnabled: true, membershipStatus: "left" },
        { serverReceivedAt: now - 1_000, speedMps: 15, status: "current" },
        now
      )
    ).toBe("not_sharing");
  });

  it("returns current, stopped, stale and unavailable honestly based on age and speed", () => {
    const active = { sharingEnabled: true, membershipStatus: "active" as const };

    expect(computeEffectiveStatus(active, null, now)).toBe("unavailable");

    expect(
      computeEffectiveStatus(
        active,
        { serverReceivedAt: now - 5_000, speedMps: 14, status: "current" },
        now
      )
    ).toBe("current");

    expect(
      computeEffectiveStatus(
        active,
        { serverReceivedAt: now - 5_000, speedMps: 0.3, status: "stopped" },
        now
      )
    ).toBe("stopped");

    expect(
      computeEffectiveStatus(
        active,
        { serverReceivedAt: now - (LOCATION_THRESHOLDS.STALE_AFTER_MS + 10_000), speedMps: 12, status: "current" },
        now
      )
    ).toBe("stale");

    expect(
      computeEffectiveStatus(
        active,
        { serverReceivedAt: now - (LOCATION_THRESHOLDS.UNAVAILABLE_AFTER_MS + 5_000), speedMps: 12, status: "current" },
        now
      )
    ).toBe("unavailable");
  });
});

describe("Location throttling & GPS drift filter", () => {
  const base = { latitude: 13.0827, longitude: 77.5902, recordedAt: 1_000_000 };

  it("always publishes the first fix", () => {
    expect(
      shouldPublishLocation(
        null,
        { latitude: 13.0827, longitude: 77.5902, accuracyMeters: 10, recordedAt: 1_000_000 },
        1_000_000
      )
    ).toEqual({ publish: true, reason: "first_fix" });
  });

  it("throttles updates arriving faster than MIN_PUBLISH_INTERVAL_MS", () => {
    const res = shouldPublishLocation(
      base,
      { latitude: 13.0835, longitude: 77.5902, accuracyMeters: 10, recordedAt: 1_002_000 },
      1_002_000
    );
    expect(res).toEqual({ publish: false, reason: "throttled" });
  });

  it("publishes meaningful movement after interval", () => {
    const res = shouldPublishLocation(
      base,
      { latitude: 13.0832, longitude: 77.5902, accuracyMeters: 10, recordedAt: 1_010_000 },
      1_010_000
    );
    expect(res).toEqual({ publish: true, reason: "moved" });
  });

  it("filters implausible GPS drift jumps", () => {
    const res = shouldPublishLocation(
      base,
      { latitude: 13.5, longitude: 77.9, accuracyMeters: 80, recordedAt: 1_010_000 },
      1_010_000
    );
    expect(res).toEqual({ publish: false, reason: "implausible_jump" });
  });

  it("sends heartbeat when stationary past STATIONARY_HEARTBEAT_MS", () => {
    const res = shouldPublishLocation(
      base,
      {
        latitude: 13.0827,
        longitude: 77.5902,
        accuracyMeters: 10,
        recordedAt: 1_000_000 + LOCATION_THRESHOLDS.STATIONARY_HEARTBEAT_MS + 1_000,
      },
      1_000_000 + LOCATION_THRESHOLDS.STATIONARY_HEARTBEAT_MS + 1_000
    );
    expect(res).toEqual({ publish: true, reason: "heartbeat" });
  });
});

describe("Mock rider fixture", () => {
  it("disambiguates similar names via bike labels & marks positions simulated", () => {
    const riders = buildMockRiders(0, 1_700_000_000_000);
    expect(riders).toHaveLength(4);
    const arjuns = riders.filter((r) => r.member.displayName.startsWith("Arjun"));
    expect(arjuns).toHaveLength(2);
    expect(arjuns[0].member.bikeLabel).not.toBe(arjuns[1].member.bikeLabel);
    expect(riders[0].location?.isSimulated).toBe(true);
    expect(riders[3].member.sharingEnabled).toBe(false);
    expect(riders[3].location).toBeNull();
  });
});
