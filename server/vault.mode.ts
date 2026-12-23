import { TRPCError } from "@trpc/server";
import type { PaymentMode } from "../shared/vault";

export function paymentMode(): PaymentMode {
  // Credentials alone NEVER imply a working gateway or convert demo funds.
  return process.env.KOBO_PAYMENT_MODE === "live" ? "live" : "sandbox";
}

export function requireSandboxPayments(mode: PaymentMode) {
  if (mode !== "sandbox") throw new TRPCError({
    code: "PRECONDITION_FAILED",
    message: "Live payments are unavailable: no genuine payment gateway implementation is configured. Sandbox funds are demo-only.",
  });
}
