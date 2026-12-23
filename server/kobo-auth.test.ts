import { describe, expect, it } from "vitest";
import {
  isPermanentAdminEmail,
  normalizeIdentifier,
  normalizePhone,
} from "./kobo-auth";

describe("custom auth identifier normalization", () => {
  it("normalizes Uganda phone formats to E.164", () => {
    expect(normalizePhone("0772 123 456")).toBe("+256772123456");
    expect(normalizePhone("256772123456")).toBe("+256772123456");
    expect(normalizePhone("+256772123456")).toBe("+256772123456");
    expect(normalizePhone("+12025550123")).toBeNull();
  });
  it("case-folds email and blocks the reserved synthetic phone domain", () => {
    expect(normalizeIdentifier(" Test@Example.com ")).toEqual({ email: "test@example.com" });
    expect(normalizeIdentifier("123456789@phone.kobovalt.invalid")).toBeNull();
    expect(normalizeIdentifier("bad-email")).toBeNull();
  });
});

describe("permanent admin identity", () => {
  it("matches only the configured email after trimming and case folding", () => {
    expect(isPermanentAdminEmail("brightreachstudio7@gmail.com")).toBe(true);
    expect(isPermanentAdminEmail(" BrightReachStudio7@Gmail.com ")).toBe(true);
    expect(isPermanentAdminEmail("brightreachstudio7+other@gmail.com")).toBe(false);
    expect(isPermanentAdminEmail("another@example.com")).toBe(false);
    expect(isPermanentAdminEmail(null)).toBe(false);
  });
});
