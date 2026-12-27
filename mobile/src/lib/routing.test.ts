import { describe, expect, it } from "vitest";
import { decodeGooglePolyline, simplifyRoadPolyline } from "./polyline";

describe("road routing geometry helpers", () => {
  it("preserves sharp left/right turns while dropping redundant straight points", () => {
    // Straight east segment with intermediate collinear points, then sharp 90-degree north turn
    const pts: Array<[number, number]> = [
      [12.9700, 77.5900],
      [12.9700, 77.5910],
      [12.9700, 77.5920],
      [12.9700, 77.5930], // sharp 90° left turn north!
      [12.9710, 77.5930],
      [12.9720, 77.5930],
    ];
    const simplified = simplifyRoadPolyline(pts, 6, 1500);
    // Start, sharp corner, and end must be preserved!
    expect(simplified).toContainEqual([12.9700, 77.5900]);
    expect(simplified).toContainEqual([12.9700, 77.5930]);
    expect(simplified).toContainEqual([12.9720, 77.5930]);
    expect(simplified.length).toBeLessThanOrEqual(4);
  });

  it("decodes standard Google encoded polyline accurately", () => {
    // Standard Google Maps docs example polyline
    const decoded = decodeGooglePolyline("_p~iF~ps|U_ulLnnqC_mqNvxq`@");
    expect(decoded).toHaveLength(3);
    expect(decoded[0]![0]).toBeCloseTo(38.5, 4);
    expect(decoded[0]![1]).toBeCloseTo(-120.2, 4);
    expect(decoded[1]![0]).toBeCloseTo(40.7, 4);
    expect(decoded[1]![1]).toBeCloseTo(-120.95, 4);
    expect(decoded[2]![0]).toBeCloseTo(43.252, 3);
    expect(decoded[2]![1]).toBeCloseTo(-126.453, 3);
  });
});
