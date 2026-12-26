import { describe, expect, it } from "vitest";
import {
  computeBounds,
  formatDirectDistance,
  formatDuration,
  formatRoadDistance,
  haversineMeters,
} from "./distance";

describe("distance utilities", () => {
  it("computes ~0m for identical points", () => {
    const pt = { latitude: 12.9716, longitude: 77.5946 };
    expect(haversineMeters(pt, pt)).toBeCloseTo(0, 3);
  });

  it("computes realistic straight-line distance between Bengaluru and Nandi Hills (~45.4 km)", () => {
    const blr = { latitude: 12.9716, longitude: 77.5946 };
    const nandi = { latitude: 13.3702, longitude: 77.6835 };
    const dist = haversineMeters(blr, nandi);
    expect(dist).toBeGreaterThan(44_000);
    expect(dist).toBeLessThan(47_000);
  });

  it("labels direct distances explicitly as direct", () => {
    expect(formatDirectDistance(420)).toBe("420 m direct");
    expect(formatDirectDistance(2450)).toBe("2.45 km direct");
    expect(formatDirectDistance(15430)).toBe("15.4 km direct");
    expect(formatDirectDistance(null)).toBe("Distance unavailable");
  });

  it("formats road distance and duration cleanly", () => {
    expect(formatRoadDistance(750)).toBe("750 m");
    expect(formatRoadDistance(12400)).toBe("12.4 km");
    expect(formatDuration(45)).toBe("1 min");
    expect(formatDuration(5400)).toBe("1 hr 30 min");
    expect(formatDuration(3600)).toBe("1 hr");
  });

  it("computes valid MapLibre bounds", () => {
    expect(computeBounds([])).toBeNull();
    const bounds = computeBounds([
      { latitude: 12.9, longitude: 77.5 },
      { latitude: 13.3, longitude: 77.8 },
    ]);
    expect(bounds).toEqual({
      sw: [77.5, 12.9],
      ne: [77.8, 13.3],
    });
  });
});
