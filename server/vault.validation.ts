import { z } from "zod";
import { DAYS } from "../shared/vault";

export const MAX_MONEY = 1_000_000_000_000;
export const MAX_BALANCE = 9_000_000_000_000;
export const moneyInput = z.number().int().min(1).max(MAX_MONEY);
export const daysInput = z.number().int().refine(value => (DAYS as readonly number[]).includes(value), "Choose one of the eight supported durations");
export const requestIdInput = z.string().min(8).max(100).regex(/^[a-zA-Z0-9_-]+$/);
export const phoneInput = z.string().trim().min(7).max(32).regex(/^\+?[0-9 ()-]+$/, "Enter a valid phone number");
export const planInput = z.object({
  days: daysInput,
  name: z.string().trim().min(1).max(120),
  amount: moneyInput,
  payout: moneyInput,
  enabled: z.boolean(),
}).strict().refine(plan => plan.payout >= plan.amount, "Payout cannot be below the locked amount");
export const settingsInput = z.object({
  plans: z.array(planInput).length(DAYS.length).refine(plans => new Set(plans.map(plan => plan.days)).size === DAYS.length, "Each duration must appear exactly once"),
  accountName: z.string().trim().min(1).max(120),
  phone: phoneInput,
}).strict();
export const lockInput = z.object({ days: daysInput, expectedAmount: moneyInput, expectedPayout: moneyInput, requestId: requestIdInput }).strict();
export const topUpInput = z.object({ amount: moneyInput, phone: phoneInput, requestId: requestIdInput }).strict();
export const withdrawInput = topUpInput.extend({ amount: moneyInput.min(5000) }).strict();
