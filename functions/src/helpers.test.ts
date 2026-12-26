import { describe, expect, it } from "vitest";
import {
  JOIN_CODE_LENGTH,
  buildMemberDeactivation,
  generateJoinCode,
  hashJoinCode,
  isValidJoinCodeFormat,
  normalizeJoinCode,
  pickAvatarColor,
  sanitizeBikeLabel,
  sanitizeDisplayName,
} from "./helpers";

describe("Cloud Functions helpers", () => {
  it("generates unambiguous 6-character join codes", () => {
    const codes = new Set<string>();
    for (let i = 0; i < 50; i++) {
      const code = generateJoinCode();
      expect(code).toHaveLength(JOIN_CODE_LENGTH);
      expect(code).not.toMatch(/[01OIL]/);
      expect(isValidJoinCodeFormat(code)).toBe(true);
      codes.add(code);
    }
    expect(codes.size).toBe(50);
  });

  it("normalizes and hashes join codes deterministically", () => {
    expect(normalizeJoinCode(" ab-9k 2x ")).toBe("AB9K2X");
    expect(hashJoinCode("ab9k2x")).toBe(hashJoinCode("AB-9K-2X"));
    expect(hashJoinCode("AB9K2X")).not.toBe(hashJoinCode("AB9K2Y"));
  });

  it("validates join code format strictly", () => {
    expect(isValidJoinCodeFormat("ABC234")).toBe(true);
    expect(isValidJoinCodeFormat("abc-234")).toBe(true);
    expect(isValidJoinCodeFormat("AB12")).toBe(false);
    expect(isValidJoinCodeFormat("ABCDEFGH")).toBe(false);
  });

  it("sanitizes profile display name and bike label", () => {
    expect(sanitizeDisplayName("  Arjun   Rao  ")).toBe("Arjun Rao");
    expect(sanitizeDisplayName("a".repeat(80)).length).toBe(50);
    expect(sanitizeBikeLabel("  ")).toBeNull();
    expect(sanitizeBikeLabel("  RE Himalayan 450 ")).toBe("RE Himalayan 450");
  });

  it("picks stable avatar colors per seed", () => {
    const c1 = pickAvatarColor("uid-123");
    const c2 = pickAvatarColor("uid-123");
    expect(c1).toBe(c2);
    expect(c1).toMatch(/^#[0-9A-F]{6}$/i);
  });

  it("uses the pre-read member while the first RTDB transaction snapshot is empty", () => {
    const existing = {
      role: "rider",
      displayName: "Meera Nair",
      membershipStatus: "active",
      sharingEnabled: true,
    };

    expect(buildMemberDeactivation(null, existing, 123)).toMatchObject({
      membershipStatus: "left",
      sharingEnabled: false,
      leftAt: 123,
      displayName: "Meera Nair",
    });
    expect(buildMemberDeactivation({ ...existing, membershipStatus: "left" }, existing, 123)).toBeUndefined();
  });

  it("anonymizes a deleted member when deactivating their trip record", () => {
    expect(
      buildMemberDeactivation(
        { displayName: "Meera Nair", membershipStatus: "active", bikeLabel: "KTM 390" },
        null,
        456,
        true
      )
    ).toMatchObject({
      displayName: "Deleted rider",
      bikeLabel: null,
      membershipStatus: "left",
      sharingEnabled: false,
      leftAt: 456,
    });
  });
});
