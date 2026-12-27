import { createHash } from "crypto";
import { describe, expect, it } from "vitest";
import { generateJoinCode, hashJoinCode, sha256Hex } from "./sha256";

describe("sha256 & join code helpers", () => {
  it("matches Node crypto SHA-256 exactly", () => {
    for (const sample of ["", "abc", "RT4829", "hello world — rider"]) {
      const expected = createHash("sha256").update(sample, "utf8").digest("hex");
      expect(sha256Hex(sample)).toBe(expected);
    }
  });

  it("normalizes codes before hashing", () => {
    expect(hashJoinCode("rt4-829")).toBe(hashJoinCode("RT4829"));
    expect(generateJoinCode(6)).toMatch(/^[A-Z2-9]{6}$/);
  });
});
