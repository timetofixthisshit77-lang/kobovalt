import { describe, expect, it } from "vitest";
import { appRouter } from "./routers";

describe("password-only authentication surface", () => {
  it("only exposes identity reading through tRPC; logout belongs to the Account wrapper", () => {
    expect("auth.me" in appRouter._def.procedures).toBe(true);
    expect("auth.logout" in appRouter._def.procedures).toBe(false);
    expect("auth.login" in appRouter._def.procedures).toBe(false);
  });
});
