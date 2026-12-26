import { describe, expect, it } from "vitest";
import {
  classifyRiderBadge,
  formatDirectDistance,
  formatJoinCode,
  formatRelativeAge,
  haversineMeters,
  normalizeJoinCode,
  riderBadgeLabel,
  validateGpsSample,
} from "./distance";
import { LOCATION_THRESHOLDS } from "@/types";

const NOW = Date.UTC(2026, 11, 26, 12, 0, 0);

describe("mobile distance & freshness helpers", () => {
  it("computes Haversine distance accurately", () => {
    const a = { latitude: 12.9716, longitude: 77.5946 };
    const b = { latitude: 13.3702, longitude: 77.6835 };
    const d = haversineMeters(a, b);
    expect(d).toBeGreaterThan(44_000);
    expect(d).toBeLessThan(47_000);
    expect(formatDirectDistance(450)).toBe("450 m direct");
    expect(formatDirectDistance(2400)).toBe("2.4 km direct");
  });

  it("classifies Riding / Stopped / Stale / Offline / Paused honestly", () => {
    expect(classifyRiderBadge(false, null, NOW).status).toBe("not_sharing");
    expect(classifyRiderBadge(true, null, NOW).status).toBe("offline");

    const baseLoc = {
      uid: "u1",
      latitude: 12.97,
      longitude: 77.59,
      accuracyMeters: 10,
      headingDegrees: 0,
      recordedAt: NOW - 5_000,
      serverReceivedAt: NOW - 5_000,
    };

    expect(classifyRiderBadge(true, { ...baseLoc, speedMps: 12, status: "current" }, NOW).status).toBe("riding");
    expect(classifyRiderBadge(true, { ...baseLoc, speedMps: 0.2, status: "stopped" }, NOW).status).toBe("stopped");
    expect(
      classifyRiderBadge(
        true,
        { ...baseLoc, speedMps: 10, status: "current", serverReceivedAt: NOW - LOCATION_THRESHOLDS.STALE_AFTER_MS - 1000 },
        NOW
      ).status
    ).toBe("stale");
    expect(
      classifyRiderBadge(
        true,
        { ...baseLoc, speedMps: 10, status: "current", serverReceivedAt: NOW - LOCATION_THRESHOLDS.OFFLINE_AFTER_MS - 1000 },
        NOW
      ).status
    ).toBe("offline");

    expect(riderBadgeLabel("riding")).toBe("Riding");
    expect(riderBadgeLabel("stale")).toBe("Stale");
    expect(riderBadgeLabel("offline")).toBe("Offline");
  });

  it("validates coordinates, timestamps, and implausible jumps", () => {
    expect(
      validateGpsSample({ latitude: 12.97, longitude: 77.59, accuracyMeters: 15, recordedAt: NOW - 1000 }, null, NOW).valid
    ).toBe(true);
    expect(
      validateGpsSample({ latitude: 95, longitude: 77.59, accuracyMeters: 15, recordedAt: NOW }, null, NOW).valid
    ).toBe(false);
    expect(
      validateGpsSample(
        { latitude: 13.5, longitude: 77.59, accuracyMeters: 15, recordedAt: NOW },
        { latitude: 12.97, longitude: 77.59, recordedAt: NOW - 4000 },
        NOW
      ).valid
    ).toBe(false);
  });

  it("formats join codes and relative timestamps", () => {
    expect(normalizeJoinCode("rt-4829")).toBe("RT4829");
    expect(formatJoinCode("rt4829")).toBe("RT4-829");
    expect(formatRelativeAge(NOW - 5_000, NOW)).toBe("Just now");
    expect(formatRelativeAge(NOW - 120_000, NOW)).toBe("2 min ago");
  });
});
