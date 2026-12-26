import { describe, expect, it } from "vitest";
import { parseOpenRouteServiceResponse, parseOsrmResponse } from "@/utils/routingParsers";

describe("routing response parsers", () => {
  it("parses valid OSRM response", () => {
    const result = parseOsrmResponse(
      {
        code: "Ok",
        routes: [
          {
            distance: 52340,
            duration: 4120,
            geometry: {
              type: "LineString",
              coordinates: [
                [77.59, 12.97],
                [77.68, 13.37],
              ],
            },
          },
        ],
      },
      "OSRM test"
    );
    expect(result.provider).toBe("osrm");
    expect(result.distanceMeters).toBe(52340);
    expect(result.durationSeconds).toBe(4120);
    expect(result.geometry.coordinates).toHaveLength(2);
  });

  it("throws when OSRM returns no route (never invents ETA)", () => {
    expect(() => parseOsrmResponse({ code: "NoRoute", routes: [] }, "OSRM")).toThrow();
  });

  it("parses valid OpenRouteService response", () => {
    const result = parseOpenRouteServiceResponse(
      {
        features: [
          {
            geometry: {
              type: "LineString",
              coordinates: [
                [77.59, 12.97],
                [77.65, 13.15],
              ],
            },
            properties: {
              summary: { distance: 25000, duration: 1800 },
            },
          },
        ],
      },
      "ORS"
    );
    expect(result.provider).toBe("openrouteservice");
    expect(result.distanceMeters).toBe(25000);
    expect(result.durationSeconds).toBe(1800);
  });
});
