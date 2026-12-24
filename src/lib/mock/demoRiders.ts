import { RiderLocation, TripMember } from "@/lib/types";

/**
 * Clearly-labelled mock coordinates for testing the Trip Room map UI
 * (NH44 corridor north of Bengaluru towards Nandi Hills).
 * Matches Blueprint Page 7: "Use mock rider coordinates while designing the map."
 */
export const DEMO_ROUTE_POINTS: Array<{ lat: number; lng: number }> = [
  { lat: 13.0827, lng: 77.5902 }, // Hebbal / Airport road start
  { lat: 13.1125, lng: 77.5964 },
  { lat: 13.1492, lng: 77.6061 },
  { lat: 13.1986, lng: 77.6202 },
  { lat: 13.2454, lng: 77.6419 },
  { lat: 13.2845, lng: 77.6612 },
  { lat: 13.3188, lng: 77.6749 },
  { lat: 13.3471, lng: 77.6805 },
  { lat: 13.3702, lng: 77.6835 }, // Nandi Hills base
];

export interface MockRiderSnapshot {
  member: TripMember;
  location: RiderLocation | null;
}

export function buildMockRiders(tick: number, nowMs = Date.now()): MockRiderSnapshot[] {
  const idx = (offset: number) => (tick + offset) % DEMO_ROUTE_POINTS.length;
  const lead = DEMO_ROUTE_POINTS[idx(4)];
  const mid = DEMO_ROUTE_POINTS[idx(2)];
  const delayed = DEMO_ROUTE_POINTS[idx(1)];

  return [
    {
      member: {
        uid: "mock-rider-1",
        role: "organiser",
        displayName: "Arjun Rao",
        bikeLabel: "RE Himalayan 450",
        avatarColor: "#2563EB",
        joinedAt: nowMs - 3_600_000,
        updatedAt: nowMs - 3_000,
        sharingEnabled: true,
        membershipStatus: "active",
        leftAt: null,
      },
      location: {
        uid: "mock-rider-1",
        latitude: lead.lat,
        longitude: lead.lng,
        accuracyMeters: 9,
        speedMps: 18.5, // ~67 km/h
        headingDegrees: 18,
        recordedAt: nowMs - 4_000,
        serverReceivedAt: nowMs - 3_000,
        status: "current",
        isSimulated: true,
      },
    },
    {
      member: {
        uid: "mock-rider-2",
        role: "rider",
        displayName: "Meera Nair",
        bikeLabel: "KTM 390 Adv",
        avatarColor: "#059669",
        joinedAt: nowMs - 3_400_000,
        updatedAt: nowMs - 6_000,
        sharingEnabled: true,
        membershipStatus: "active",
        leftAt: null,
      },
      location: {
        uid: "mock-rider-2",
        latitude: mid.lat + 0.002,
        longitude: mid.lng - 0.001,
        accuracyMeters: 14,
        speedMps: 0.4, // stopped at tea stall
        headingDegrees: 5,
        recordedAt: nowMs - 7_000,
        serverReceivedAt: nowMs - 6_000,
        status: "stopped",
        isSimulated: true,
      },
    },
    {
      member: {
        uid: "mock-rider-3",
        role: "rider",
        displayName: "Arjun S.",
        bikeLabel: "Triumph Scrambler 400X",
        avatarColor: "#D97706",
        joinedAt: nowMs - 3_100_000,
        updatedAt: nowMs - 75_000,
        sharingEnabled: true,
        membershipStatus: "active",
        leftAt: null,
      },
      location: {
        uid: "mock-rider-3",
        latitude: delayed.lat - 0.0015,
        longitude: delayed.lng + 0.002,
        accuracyMeters: 42,
        speedMps: 11.2,
        headingDegrees: 22,
        recordedAt: nowMs - 78_000,
        serverReceivedAt: nowMs - 75_000, // stale (>30s)
        status: "stale",
        isSimulated: true,
      },
    },
    {
      member: {
        uid: "mock-rider-4",
        role: "rider",
        displayName: "Kabir Verma",
        bikeLabel: "BMW G310 GS",
        avatarColor: "#7C3AED",
        joinedAt: nowMs - 2_800_000,
        updatedAt: nowMs - 240_000,
        sharingEnabled: false,
        membershipStatus: "active",
        leftAt: null,
      },
      location: null, // explicitly not sharing
    },
  ];
}
