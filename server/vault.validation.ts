import { z } from "zod";
import { calculatePayout, MIN_WITHDRAWAL } from "../shared/vault";

export const MAX_MONEY = Number.MAX_SAFE_INTEGER;
export const MAX_BALANCE = Number.MAX_SAFE_INTEGER;
export const moneyInput = z.number().int().min(1).max(MAX_MONEY);
export const daysInput = z.number().int().min(1).max(3650);
export const packageIdInput = z.string().min(1).max(64).regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/, "Use letters, numbers, underscores or hyphens for the package ID");
export const interestRateInput = z.number().min(0).max(1000).refine(value => Math.round(value * 100) / 100 === value, "Interest rate supports at most two decimal places and cannot exceed 1000%");
export const requestIdInput = z.string().min(8).max(100).regex(/^[a-zA-Z0-9_-]+$/);
export const phoneInput = z.string().trim().min(7).max(32).regex(/^\+?[0-9 ()-]+$/, "Enter a valid phone number");
export const planInput = z.preprocess(input => {
  // Payout is derived from the server-validated principal and rate. Strip any
  // client-supplied quote (including malformed values) before strict parsing.
  if (input && typeof input === "object" && !Array.isArray(input)) {
    const { payout: _untrustedPayout, ...trustedFields } = input as Record<string, unknown>;
    return trustedFields;
  }
  return input;
}, z.object({
  id: packageIdInput,
  name: z.string().trim().min(1).max(120),
  tagline: z.string().trim().min(1).max(160),
  tier: z.enum(["short", "medium", "long"]),
  days: daysInput,
  amount: moneyInput.max(MAX_MONEY),
  interestRate: interestRateInput,
  enabled: z.boolean(),
}).strict().transform(plan => ({
  ...plan,
  payout: calculatePayout(plan.amount, plan.interestRate),
})));
export const settingsInput = z.object({
  plans: z.array(planInput).max(100).refine(plans => new Set(plans.map(plan => plan.id)).size === plans.length, "Package IDs must be unique"),
  accountName: z.string().trim().min(1).max(120),
  // Blank until set; customers see the numbers from payment details instead.
  phone: z.union([z.literal(""), phoneInput]),
}).strict();
export const lockInput = z.object({ packageId: packageIdInput, days: daysInput, expectedAmount: moneyInput, expectedPayout: moneyInput, requestId: requestIdInput }).strict();
export type LockInput = z.infer<typeof lockInput>;
export type SettingsInput = z.input<typeof settingsInput>;

export const networkInput = z.enum(["mtn", "airtel"]);
const receivingPhoneInput = z.string().trim().max(32).refine(value => value === "" || /^\+?[0-9 ()-]{7,32}$/.test(value), "Enter a valid phone number or leave blank");
const receivingNameInput = z.string().trim().max(120);
export const paymentDetailsInput = z.object({
  mtnNumber: receivingPhoneInput, mtnName: receivingNameInput,
  airtelNumber: receivingPhoneInput, airtelName: receivingNameInput,
  instructions: z.string().trim().min(1).max(2000),
}).strict();
export const submitDepositInput = z.object({ network: networkInput, amount: moneyInput, phone: phoneInput, transactionId: z.string().trim().min(4).max(100).regex(/^[A-Za-z0-9_-]+$/) }).strict();
export const requestWithdrawalInput = z.object({ network: networkInput, amount: moneyInput.min(MIN_WITHDRAWAL, "Minimum withdrawal is UGX 5,000."), phone: phoneInput, registeredName: z.string().trim().min(1).max(120), requestId: requestIdInput }).strict();
export const requestIdOnly = z.object({ id: z.string().uuid() }).strict();
export const markPaidInput = z.object({ id: z.string().uuid(), payoutTransactionId: z.string().trim().min(4).max(100).regex(/^[A-Za-z0-9_-]+$/) }).strict();
