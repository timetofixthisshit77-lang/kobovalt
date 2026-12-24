import { describe, expect, it } from "vitest";
import { DEFAULT_PLANS, MAX_PACKAGE_AMOUNT } from "../shared/vault";
import { daysInput, lockInput, MAX_MONEY, planInput, settingsInput } from "./vault.validation";

const displayed = { packageId: "kobo-28", days: 28, expectedAmount: 25000, expectedPayout: 26250, requestId: "isolated-confirm-1" };

describe("required displayed lock terms", () => {
  it("accepts integer displayed terms without treating them as plan authority", () => {
    expect(lockInput.parse(displayed)).toEqual(displayed);
    expect(lockInput.safeParse({ ...displayed, expectedAmount: 26000 }).success).toBe(true);
  });
  it("rejects both legacy days-only and ID-less reviewed contracts", () => {
    expect(lockInput.safeParse({ days: displayed.days, requestId: displayed.requestId }).success).toBe(false);
    const { packageId, ...withoutId } = displayed;
    expect(packageId).toBe("kobo-28");
    expect(lockInput.safeParse(withoutId).success).toBe(false);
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
  it.each(["", "white space", "x".repeat(65), "../unsafe", null, undefined])("rejects invalid package ID %s", packageId => {
    expect(lockInput.safeParse({ ...displayed, packageId }).success).toBe(false);
  });
});

describe("editable package validation", () => {
  const sample = DEFAULT_PLANS[1]!;
  const settings = { plans: DEFAULT_PLANS, accountName: "Recipient", phone: "+256700000000" };
  it.each([1, 14, 27, 28, 45, 366, 3650])("accepts any integer duration from 1 through 3650: %s", days => {
    expect(daysInput.parse(days)).toBe(days);
    expect(planInput.parse({ ...sample, days }).days).toBe(days);
  });
  it.each([0, -1, 3651, 28.5, NaN, Infinity, "28"])("rejects invalid duration %s", days => {
    expect(daysInput.safeParse(days).success).toBe(false);
  });
  it("allows duplicate durations, deletion of every package and up to 100 unique IDs", () => {
    expect(settingsInput.parse({ ...settings, plans: [] }).plans).toEqual([]);
    const plans = Array.from({ length: 100 }, (_, index) => ({ ...sample, id: `custom-${index}` }));
    expect(settingsInput.parse({ ...settings, plans }).plans).toHaveLength(100);
    expect(settingsInput.safeParse({ ...settings, plans: [...plans, { ...sample, id: "extra" }] }).success).toBe(false);
    expect(settingsInput.safeParse({ ...settings, plans: [sample, sample] }).success).toBe(false);
  });
  it("ignores client payout and computes canonical rounded full-term UGX", () => {
    for (const payout of [undefined, 1, 999999999, -1, 12.34, NaN, "untrusted", null]) {
      expect(planInput.parse({ ...sample, amount: 10001, interestRate: 5.25, payout }).payout).toBe(10526);
    }
  });
  it.each([0, 0.01, 0.29, 5.25, 999.99, 1000, 1000.01, 5000, 100000000.29])("accepts two-decimal full-term rate %s", interestRate => {
    expect(planInput.safeParse({ ...sample, interestRate }).success).toBe(true);
  });
  it.each([-1, 0.001, 5.255, NaN, Infinity, "5"])("rejects invalid full-term rate %s", interestRate => {
    expect(planInput.safeParse({ ...sample, interestRate }).success).toBe(false);
  });
  it.each([0, -1, 10.5, MAX_PACKAGE_AMOUNT + 1, NaN, Infinity])("rejects invalid principal %s", amount => {
    expect(planInput.safeParse({ ...sample, amount }).success).toBe(false);
  });
  it("requires all editable fields, bounds text and rejects unknown fields", () => {
    for (const field of ["id", "name", "tagline", "tier", "days", "amount", "interestRate", "enabled"] as const) {
      const { [field]: omitted, ...input } = sample;
      expect(omitted).not.toBeUndefined();
      expect(planInput.safeParse(input).success).toBe(false);
    }
    expect(planInput.safeParse({ ...sample, name: " ", tagline: " " }).success).toBe(false);
    expect(planInput.safeParse({ ...sample, name: "x".repeat(121) }).success).toBe(false);
    expect(planInput.safeParse({ ...sample, tagline: "x".repeat(161) }).success).toBe(false);
    expect(planInput.safeParse({ ...sample, tier: "premium" }).success).toBe(false);
    expect(planInput.safeParse({ ...sample, enabled: "true" }).success).toBe(false);
    expect(planInput.safeParse({ ...sample, role: "admin" }).success).toBe(false);
    expect(planInput.parse({ ...sample, name: "  Edited  ", tagline: "  Flexible terms  " })).toMatchObject({ name: "Edited", tagline: "Flexible terms" });
  });
});
