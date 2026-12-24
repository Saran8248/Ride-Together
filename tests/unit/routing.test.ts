import { describe, expect, it } from "vitest";
import {
  classifyAccuracy,
  computeGroupSpreadMeters,
  downsamplePolyline,
  formatDuration,
  formatElapsedTimer,
  formatRouteDistance,
} from "@/lib/routing";

describe("Routing & navigation HUD helpers", () => {
  it("classifies GPS accuracy cleanly for honest UI feedback", () => {
    expect(classifyAccuracy(12)).toBe("high");
    expect(classifyAccuracy(35)).toBe("high");
    expect(classifyAccuracy(75)).toBe("medium");
    expect(classifyAccuracy(221)).toBe("approximate");
  });
  it("downsamples long polylines while preserving exact start and end", () => {
    const pts: Array<[number, number]> = Array.from({ length: 250 }, (_, i) => [
      13 + i * 0.001,
      77 + i * 0.001,
    ]);
    const sampled = downsamplePolyline(pts, 50);
    expect(sampled).toHaveLength(50);
    expect(sampled[0]).toEqual(pts[0]);
    expect(sampled[sampled.length - 1]).toEqual(pts[pts.length - 1]);
  });

  it("formats elapsed timer accurately across hours", () => {
    expect(formatElapsedTimer(0)).toBe("00:00:00");
    expect(formatElapsedTimer(65_000)).toBe("00:01:05");
    expect(formatElapsedTimer(3_723_000)).toBe("01:02:03");
  });

  it("formats route distance and duration nicely", () => {
    expect(formatRouteDistance(null)).toBe("—");
    expect(formatRouteDistance(842)).toBe("842 m");
    expect(formatRouteDistance(1960)).toBe("1.96 km");
    expect(formatRouteDistance(501_220)).toBe("501.2 km");
    expect(formatDuration(1800)).toBe("30m");
    expect(formatDuration(5040)).toBe("1h 24m");
    expect(formatDuration(7200)).toBe("2h");
  });

  it("computes live max group spread distance", () => {
    expect(computeGroupSpreadMeters([])).toBeNull();
    expect(computeGroupSpreadMeters([{ latitude: 13.08, longitude: 77.59 }])).toBeNull();
    const spread = computeGroupSpreadMeters([
      { latitude: 13.08, longitude: 77.59 },
      { latitude: 13.09, longitude: 77.59 },
      { latitude: 13.085, longitude: 77.59 },
    ]);
    expect(spread).not.toBeNull();
    expect(spread!).toBeGreaterThan(1050);
    expect(spread!).toBeLessThan(1170);
  });
});
