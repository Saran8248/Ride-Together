import fs from "fs";
import path from "path";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";
import {
  RulesTestEnvironment,
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from "@firebase/rules-unit-testing";
import { get, ref, remove, serverTimestamp, set, update } from "firebase/database";

const PROJECT_ID = "ridetogether-demo";

describe("Firebase Realtime Database security rules", () => {
  let testEnv: RulesTestEnvironment;

  beforeAll(async () => {
    const rules = fs.readFileSync(
      path.resolve(process.cwd(), "database.rules.json"),
      "utf8"
    );
    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      database: {
        rules,
        host: "127.0.0.1",
        port: 9000,
      },
    });
  });

  afterAll(async () => {
    await testEnv.cleanup();
  });

  beforeEach(async () => {
    await testEnv.clearDatabase();
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.database();
      const now = Date.now();
      await set(ref(db, "/"), {
        users: {
          alice: {
            displayName: "Alice Rao",
            bikeLabel: "Himalayan 450",
            avatarColor: "#2563EB",
            createdAt: now - 10_000,
            updatedAt: now - 10_000,
          },
          bob: {
            displayName: "Bob Nair",
            bikeLabel: "KTM 390",
            avatarColor: "#059669",
            createdAt: now - 10_000,
            updatedAt: now - 10_000,
          },
        },
        trips: {
          trip1: {
            name: "Nandi Hills Ride",
            createdBy: "alice",
            joinCodeHash: "hash123",
            status: "active",
            maxMembers: 10,
            memberCount: 2,
            createdAt: now - 10_000,
            endedAt: null,
            expiresAt: now + 86_400_000,
          },
          endedTrip: {
            name: "Old Ride",
            createdBy: "alice",
            joinCodeHash: "hash999",
            status: "ended",
            maxMembers: 10,
            memberCount: 1,
            createdAt: now - 20_000,
            endedAt: now - 5_000,
            expiresAt: now + 86_400_000,
          },
        },
        tripMembers: {
          trip1: {
            alice: {
              role: "organiser",
              displayName: "Alice Rao",
              bikeLabel: "Himalayan 450",
              avatarColor: "#2563EB",
              joinedAt: now - 10_000,
              updatedAt: now - 10_000,
              sharingEnabled: true,
              membershipStatus: "active",
              leftAt: null,
            },
            bob: {
              role: "rider",
              displayName: "Bob Nair",
              bikeLabel: "KTM 390",
              avatarColor: "#059669",
              joinedAt: now - 9_000,
              updatedAt: now - 9_000,
              sharingEnabled: false,
              membershipStatus: "active",
              leftAt: null,
            },
            charlie: {
              role: "rider",
              displayName: "Charlie",
              bikeLabel: null,
              avatarColor: "#D97706",
              joinedAt: now - 9_000,
              updatedAt: now - 2_000,
              sharingEnabled: false,
              membershipStatus: "left",
              leftAt: now - 2_000,
            },
          },
          endedTrip: {
            alice: {
              role: "organiser",
              displayName: "Alice Rao",
              bikeLabel: "Himalayan 450",
              avatarColor: "#2563EB",
              joinedAt: now - 20_000,
              updatedAt: now - 5_000,
              sharingEnabled: true,
              membershipStatus: "active",
              leftAt: null,
            },
          },
        },
        joinCodes: {
          hash123: { tripId: "trip1", status: "active" },
        },
        rateLimits: {
          alice: { joinAttempts: { count: 1, windowStart: now } },
        },
        tripLocations: {
          trip1: {
            alice: {
              latitude: 13.0827,
              longitude: 77.5902,
              accuracyMeters: 12,
              speedMps: 14,
              headingDegrees: 20,
              recordedAt: now - 2_000,
              serverReceivedAt: now - 1_500,
              status: "current",
              isSimulated: false,
            },
          },
        },
      });
    });
  });

  it("blocks unauthenticated access to all protected paths", async () => {
    const anonDb = testEnv.unauthenticatedContext().database();
    await assertFails(get(ref(anonDb, "users/alice")));
    await assertFails(get(ref(anonDb, "trips/trip1")));
    await assertFails(get(ref(anonDb, "tripMembers/trip1")));
    await assertFails(get(ref(anonDb, "tripLocations/trip1")));
    await assertFails(get(ref(anonDb, "joinCodes/hash123")));
  });

  it("allows users to access only their own profile", async () => {
    const aliceDb = testEnv.authenticatedContext("alice").database();
    await assertSucceeds(get(ref(aliceDb, "users/alice")));
    await assertFails(get(ref(aliceDb, "users/bob")));
    await assertSucceeds(
      update(ref(aliceDb, "users/alice"), {
        displayName: "Alice R.",
        updatedAt: Date.now(),
      })
    );
    await assertFails(
      update(ref(aliceDb, "users/bob"), {
        displayName: "Hacked",
        updatedAt: Date.now(),
      })
    );
  });

  it("keeps joinCodes, rateLimits, trips, and tripEvents server-write-only", async () => {
    const aliceDb = testEnv.authenticatedContext("alice").database();
    await assertFails(get(ref(aliceDb, "joinCodes/hash123")));
    await assertFails(set(ref(aliceDb, "joinCodes/evil"), { tripId: "trip1" }));
    await assertFails(get(ref(aliceDb, "rateLimits/alice")));
    await assertFails(set(ref(aliceDb, "trips/trip1/status"), "ended"));
    await assertFails(set(ref(aliceDb, "tripEvents/trip1/ev1"), { type: "fake" }));
  });

  it("blocks non-members and riders who left from reading trip data", async () => {
    const outsiderDb = testEnv.authenticatedContext("mallory").database();
    const charlieDb = testEnv.authenticatedContext("charlie").database();

    await assertFails(get(ref(outsiderDb, "trips/trip1")));
    await assertFails(get(ref(outsiderDb, "tripMembers/trip1")));
    await assertFails(get(ref(outsiderDb, "tripLocations/trip1")));

    await assertFails(get(ref(charlieDb, "trips/trip1")));
    await assertFails(get(ref(charlieDb, "tripMembers/trip1")));
    await assertFails(get(ref(charlieDb, "tripLocations/trip1")));
  });

  it("allows active members to read trip members and locations", async () => {
    const bobDb = testEnv.authenticatedContext("bob").database();
    await assertSucceeds(get(ref(bobDb, "trips/trip1")));
    await assertSucceeds(get(ref(bobDb, "tripMembers/trip1")));
    await assertSucceeds(get(ref(bobDb, "tripLocations/trip1")));
  });

  it("enforces consent and ownership on location writes", async () => {
    const aliceDb = testEnv.authenticatedContext("alice").database();
    const bobDb = testEnv.authenticatedContext("bob").database();

    const validLoc = {
      latitude: 13.1234,
      longitude: 77.6123,
      accuracyMeters: 10,
      speedMps: 12.5,
      headingDegrees: 45,
      recordedAt: Date.now() - 1000,
      serverReceivedAt: serverTimestamp(),
      status: "current",
      isSimulated: false,
    };

    // Alice has sharingEnabled=true -> can update own location
    await assertSucceeds(set(ref(aliceDb, "tripLocations/trip1/alice"), validLoc));

    // Alice cannot overwrite Bob's location
    await assertFails(set(ref(aliceDb, "tripLocations/trip1/bob"), validLoc));

    // Bob has sharingEnabled=false -> cannot write location yet
    await assertFails(set(ref(bobDb, "tripLocations/trip1/bob"), validLoc));

    // Bob explicitly opts in -> now allowed to write his own location
    await assertSucceeds(
      update(ref(bobDb, "tripMembers/trip1/bob"), {
        sharingEnabled: true,
        updatedAt: Date.now(),
      })
    );
    await assertSucceeds(set(ref(bobDb, "tripLocations/trip1/bob"), validLoc));

    // Bob cannot escalate his own role
    await assertFails(
      update(ref(bobDb, "tripMembers/trip1/bob"), {
        role: "organiser",
        updatedAt: Date.now(),
      })
    );

    // Bob stops sharing -> can delete his own location
    await assertSucceeds(
      update(ref(bobDb, "tripMembers/trip1/bob"), {
        sharingEnabled: false,
        updatedAt: Date.now(),
      })
    );
    await assertSucceeds(remove(ref(bobDb, "tripLocations/trip1/bob")));
  });

  it("rejects invalid coordinates, forged serverReceivedAt, and writes to ended trips", async () => {
    const aliceDb = testEnv.authenticatedContext("alice").database();

    await assertFails(
      set(ref(aliceDb, "tripLocations/trip1/alice"), {
        latitude: 145, // out of range
        longitude: 77.6,
        accuracyMeters: 10,
        speedMps: 10,
        headingDegrees: 0,
        recordedAt: Date.now(),
        serverReceivedAt: serverTimestamp(),
        status: "current",
      })
    );

    await assertFails(
      set(ref(aliceDb, "tripLocations/trip1/alice"), {
        latitude: 13.1,
        longitude: 77.6,
        accuracyMeters: 10,
        speedMps: 10,
        headingDegrees: 0,
        recordedAt: Date.now(),
        serverReceivedAt: Date.now() - 10_000, // forged timestamp (not serverTimestamp())
        status: "current",
      })
    );

    await assertFails(
      set(ref(aliceDb, "tripLocations/endedTrip/alice"), {
        latitude: 13.1,
        longitude: 77.6,
        accuracyMeters: 10,
        speedMps: 10,
        headingDegrees: 0,
        recordedAt: Date.now(),
        serverReceivedAt: serverTimestamp(),
        status: "current",
      })
    );
  });
});
