import { describe, expect, it } from "vitest";
import {
  OFFLINE_AFTER_MS,
  STALE_AFTER_MS,
  classifyFreshness,
  formatAccuracy,
  formatRelativeAge,
  validateLocationSample,
} from "./locationValidation";

const NOW = Date.UTC(2026, 11, 26, 12, 0, 0);

describe("location validation", () => {
  it("accepts a normal GPS sample", () => {
    const res = validateLocationSample(
      {
        latitude: 12.9716,
        longitude: 77.5946,
        accuracyM: 8,
        speedMps: 15,
        headingDeg: 90,
        recordedAtMs: NOW - 2000,
      },
      null,
      NOW
    );
    expect(res.valid).toBe(true);
    expect(res.isSuspect).toBe(false);
    expect(res.poorAccuracy).toBe(false);
  });

  it("rejects out-of-range coordinates", () => {
    const res = validateLocationSample(
      {
        latitude: 95,
        longitude: 200,
        accuracyM: 10,
        speedMps: null,
        headingDeg: null,
        recordedAtMs: NOW,
      },
      null,
      NOW
    );
    expect(res.valid).toBe(false);
    expect(res.reasons.length).toBeGreaterThanOrEqual(2);
  });

  it("rejects timestamps too old or too far in the future", () => {
    const oldRes = validateLocationSample(
      { latitude: 12.9, longitude: 77.5, accuracyM: 10, speedMps: null, headingDeg: null, recordedAtMs: NOW - 10 * 60_000 },
      null,
      NOW
    );
    expect(oldRes.valid).toBe(false);

    const futureRes = validateLocationSample(
      { latitude: 12.9, longitude: 77.5, accuracyM: 10, speedMps: null, headingDeg: null, recordedAtMs: NOW + 5 * 60_000 },
      null,
      NOW
    );
    expect(futureRes.valid).toBe(false);
  });

  it("flags poor accuracy and implausible jumps", () => {
    const poor = validateLocationSample(
      { latitude: 12.9, longitude: 77.5, accuracyM: 80, speedMps: null, headingDeg: null, recordedAtMs: NOW },
      null,
      NOW
    );
    expect(poor.valid).toBe(true);
    expect(poor.poorAccuracy).toBe(true);

    const jump = validateLocationSample(
      { latitude: 13.5, longitude: 77.5, accuracyM: 10, speedMps: null, headingDeg: null, recordedAtMs: NOW },
      { latitude: 12.9, longitude: 77.5, recordedAtMs: NOW - 5000 },
      NOW
    );
    expect(jump.isSuspect).toBe(true);
  });
});

describe("freshness classification", () => {
  it("never labels stopped or old data as live", () => {
    expect(classifyFreshness(false, null, NOW)).toBe("stopped");
    expect(classifyFreshness(true, null, NOW)).toBe("unavailable");

    const liveIso = new Date(NOW - 5_000).toISOString();
    expect(classifyFreshness(true, { recorded_at: liveIso, received_at: liveIso, sharing_state: "sharing" }, NOW)).toBe("live");

    const staleIso = new Date(NOW - STALE_AFTER_MS - 1000).toISOString();
    expect(classifyFreshness(true, { recorded_at: staleIso, received_at: staleIso, sharing_state: "sharing" }, NOW)).toBe("stale");

    const offlineIso = new Date(NOW - OFFLINE_AFTER_MS - 1000).toISOString();
    expect(classifyFreshness(true, { recorded_at: offlineIso, received_at: offlineIso, sharing_state: "sharing" }, NOW)).toBe("offline");
  });

  it("formats age and accuracy honestly", () => {
    expect(formatRelativeAge(new Date(NOW - 2000).toISOString(), NOW)).toBe("Just now");
    expect(formatRelativeAge(new Date(NOW - 45_000).toISOString(), NOW)).toBe("45s ago");
    expect(formatRelativeAge(new Date(NOW - 3 * 60_000).toISOString(), NOW)).toBe("3m ago");
    expect(formatAccuracy(12)).toBe("±12m approx.");
    expect(formatAccuracy(95)).toBe("±95m (poor GPS)");
  });
});
