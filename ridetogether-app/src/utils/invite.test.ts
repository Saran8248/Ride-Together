import { describe, expect, it } from "vitest";
import {
  buildInviteDeepLink,
  extractInviteCodeFromInput,
  formatInviteCodeDisplay,
  isValidInviteCodeInput,
  normalizeInviteCode,
} from "./invite";

describe("invite utilities", () => {
  it("normalizes and formats codes cleanly", () => {
    expect(normalizeInviteCode("ab34k-9mqtz")).toBe("AB34K9MQTZ");
    expect(formatInviteCodeDisplay("ab34k9mqtz")).toBe("AB34K-9MQTZ");
    expect(isValidInviteCodeInput("AB34K-9MQTZ")).toBe(true);
    expect(isValidInviteCodeInput("123")).toBe(false);
  });

  it("builds and parses ridetogether deep links", () => {
    const link = buildInviteDeepLink("AB34K-9MQTZ");
    expect(link).toBe("ridetogether://trip/join?code=AB34K-9MQTZ");
    expect(extractInviteCodeFromInput(link)).toBe("AB34K-9MQTZ");
    expect(extractInviteCodeFromInput("  ab34k9mqtz ")).toBe("AB34K-9MQTZ");
  });
});
