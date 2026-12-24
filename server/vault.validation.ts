import { z } from "zod";
import { calculateInterestRate, MAX_INTEREST_RATE, MAX_PACKAGE_AMOUNT } from "../shared/vault";

export const MAX_MONEY = 1_000_000_000_000;
export const MAX_BALANCE = 9_000_000_000_000;
export const moneyInput = z.number().int().min(1).max(MAX_MONEY);
export const daysInput = z.number().int().min(1).max(3650);
export const packageIdInput = z.string().min(1).max(64).regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/, "Use letters, numbers, underscores or hyphens for the package ID");
export const interestRateInput = z.number().min(0).max(MAX_INTEREST_RATE).refine(value => Math.abs(value * 100 - Math.round(value * 100)) < 1e-8, "Interest rate supports at most two decimal places");
export const requestIdInput = z.string().min(8).max(100).regex(/^[a-zA-Z0-9_-]+$/);
export const phoneInput = z.string().trim().min(7).max(32).regex(/^\+?[0-9 ()-]+$/, "Enter a valid phone number");
export const planInput = z.object({
  id: packageIdInput,
  name: z.string().trim().min(1).max(120),
  tagline: z.string().trim().min(1).max(160),
  tier: z.enum(["short", "medium", "long"]),
  days: daysInput,
  amount: moneyInput.max(MAX_PACKAGE_AMOUNT),
  payout: moneyInput.max(MAX_BALANCE),
  interestRate: interestRateInput.optional(),
  enabled: z.boolean(),
}).strict().transform(plan => {
  const interestRate = calculateInterestRate(plan.amount, plan.payout);
  if (!Number.isFinite(interestRate) || interestRate < 0 || interestRate > MAX_INTEREST_RATE)
    throw new Error("Maturity payout must be at least equal to the lock amount and within supported limits");
  return { ...plan, interestRate, payout: plan.payout };
});
export const settingsInput = z.object({
  plans: z.array(planInput).max(100).refine(plans => new Set(plans.map(plan => plan.id)).size === plans.length, "Package IDs must be unique"),
  accountName: z.string().trim().min(1).max(120),
  phone: phoneInput,
}).strict();
export const lockInput = z.object({ packageId: packageIdInput, days: daysInput, expectedAmount: moneyInput.max(MAX_PACKAGE_AMOUNT), expectedPayout: moneyInput, requestId: requestIdInput }).strict();
export const topUpInput = z.object({ amount: moneyInput, phone: phoneInput, requestId: requestIdInput }).strict();
export const withdrawInput = topUpInput.extend({ amount: moneyInput.min(5000) }).strict();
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
export const requestWithdrawalInput = z.object({ network: networkInput, amount: moneyInput.min(5000), phone: phoneInput, registeredName: z.string().trim().min(1).max(120), requestId: requestIdInput }).strict();
export const requestIdOnly = z.object({ id: z.string().uuid() }).strict();
export const markPaidInput = z.object({ id: z.string().uuid(), payoutTransactionId: z.string().trim().min(4).max(100).regex(/^[A-Za-z0-9_-]+$/) }).strict();
