export const DAYS = [14, 28, 45, 60, 90, 120, 150, 180, 270, 365] as const;
export const MIN_WITHDRAWAL = 5000;
export type PackageTier = "short" | "medium" | "long";
export type Plan = {
  id: string; name: string; tagline: string; tier: PackageTier; days: number;
  amount: number; interestRate: number; payout: number; enabled: boolean;
};
export type Vault = {
  id: string; packageId?: string | null; days: number; amount: number; payout: number; startTime: number;
  unlockTime: number; status: "active" | "completed"; name: string;
};
export type Transaction = {
  id: string; type: "topup" | "lock" | "maturity" | "withdrawal";
  amount: number; createdAt: number; status: string;
};
export type Wallet = { fundingBalance: number; payoutBalance: number; totalLocked: number; totalUnlocked: number };
export type CatalogResponse = { plans: Plan[] };
export type AccountResponse = { wallet: Wallet; vaults: Vault[]; transactions: Transaction[]; serverTime: number };
export type PaymentDetailsResponse = { accountName: string; phone: string };
export type AdminSettingsResponse = PaymentDetailsResponse & { plans: Plan[] };
export type AdminOverviewResponse = { users: number; activeVaults: number; totalLocked: number; completedVaults: number };
export type TopUpResponse = { status: "credited" | "pending"; reference: string };

export const MAX_PACKAGE_AMOUNT = Number.MAX_SAFE_INTEGER;
export function tierForDays(days: number): PackageTier {
  return days <= 45 ? "short" : days <= 150 ? "medium" : "long";
}

// Full-term return, NOT APR. UI drafts are clamped safely; the
// server rejects invalid values before calling this helper. Convert the rate to
// integer basis points and round the final UGX payout once (not daily accrual).
export function calculateInterestRate(amount: number, payout: number): number {
  if (!Number.isSafeInteger(amount) || amount <= 0 || !Number.isSafeInteger(payout) || payout < amount) return Number.NaN;
  return Math.round(((payout / amount) - 1) * 10_000) / 100;
}

export function calculatePayout(amount: number, interestRate: number): number {
  // Draft previews must stay finite, safe, and within the supported package
  // payout ceiling even when an admin form contains hostile/invalid values.
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  const principal = Math.min(Math.floor(amount), MAX_PACKAGE_AMOUNT);
  const rate = Number.isFinite(interestRate) ? Math.min(1000, Math.max(0, interestRate)) : 0;
  const basisPoints = Math.round(rate * 100);
  const payout = Math.round(principal * (10_000 + basisPoints) / 10_000);
  return Math.min(1_100_000_000, Number.isSafeInteger(payout) ? payout : 1_100_000_000);
}

// Default package copy; configured database package details remain untouched.
export const DEFAULT_PLANS: Plan[] = DAYS.map((days, index) => {
  const amount = [10000, 25000, 40000, 50000, 75000, 100000, 150000, 250000, 350000, 500000][index]!;
  const interestRate = [3, 5, 7, 9, 12, 16, 20, 26, 35, 50][index]!;
  return {
    id: `kobo-${days}`,
    days,
    name: ["Spark", "Sprout", "Steady", "Foundation", "Momentum", "Elevate", "Stride", "Horizon", "Legacy", "Evergreen"][index]!,
    tagline: days <= 45
      ? "Short-term discipline vault"
      : days <= 150
        ? "Build steady savings over time"
        : "Long-term goal-focused savings",
    tier: tierForDays(days),
    amount,
    interestRate,
    payout: calculatePayout(amount, interestRate),
    enabled: true,
  };
});

// Informational tracking only. No fractional UGX is ever credited or spendable.
// progress is a fraction from 0 to 1; dailyRate and accrued describe TOTAL payout.
export function calculateTracking(vault: Vault, now: number) {
  const duration = vault.unlockTime - vault.startTime;
  const progress = duration > 0 ? Math.max(0, Math.min(1, (now - vault.startTime) / duration)) : now >= vault.unlockTime ? 1 : 0;
  return {
    dailyRate: vault.payout / vault.days,
    accrued: progress * vault.payout,
    remainingMs: Math.max(0, vault.unlockTime - now),
    progress,
  };
}
