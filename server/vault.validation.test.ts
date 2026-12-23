import { describe, expect, it } from "vitest";
import { lockInput, MAX_MONEY } from "./vault.validation";

const displayed = { days: 28, expectedAmount: 25000, expectedPayout: 27000, requestId: "isolated-confirm-1" };

describe("required displayed lock terms", () => {
  it("accepts integer displayed terms without treating them as plan authority", () => {
    expect(lockInput.parse(displayed)).toEqual(displayed);
    // Matching configured terms is a service concern, not a client-owned plan.
    expect(lockInput.safeParse({ ...displayed, expectedAmount: 26000 }).success).toBe(true);
  });

  it("rejects the legacy days-only contract", () => {
    expect(lockInput.safeParse({ days: displayed.days, requestId: displayed.requestId }).success).toBe(false);
  });

  for (const field of ["expectedAmount", "expectedPayout"] as const) {
    it(`requires ${field}`, () => {
      const { [field]: omitted, ...input } = displayed;
      expect(omitted).toBeGreaterThan(0);
      expect(lockInput.safeParse(input).success).toBe(false);
    });

    it.each([0, -1, 25000.5, MAX_MONEY + 1, Number.NaN, Number.POSITIVE_INFINITY, "25000", null, undefined])(`rejects invalid ${field}: %s`, value => {
      expect(lockInput.safeParse({ ...displayed, [field]: value }).success).toBe(false);
    });
  }

  it("rejects extra authority fields rather than ignoring them", () => {
    expect(lockInput.safeParse({ ...displayed, amount: 1 }).success).toBe(false);
    expect(lockInput.safeParse({ ...displayed, role: "admin" }).success).toBe(false);
  });
});
