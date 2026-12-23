export const DAYS = [28, 45, 60, 90, 120, 180, 270, 365] as const;
export type PaymentMode = "sandbox" | "live";
export type Plan = { days: number; name: string; amount: number; payout: number; enabled: boolean };
export type Vault = {
  id: string; days: number; amount: number; payout: number; startTime: number;
  unlockTime: number; status: "active" | "completed"; name: string;
};
export type Transaction = {
  id: string; type: "topup" | "lock" | "maturity" | "withdrawal";
  amount: number; createdAt: number; status: string;
};
export type Wallet = { fundingBalance: number; payoutBalance: number; totalLocked: number; totalUnlocked: number };
export type CatalogResponse = { plans: Plan[]; mode: PaymentMode };
export type AccountResponse = { wallet: Wallet; vaults: Vault[]; transactions: Transaction[]; mode: PaymentMode; serverTime: number };
export type PaymentDetailsResponse = { accountName: string; phone: string; mode: PaymentMode };
export type AdminSettingsResponse = PaymentDetailsResponse & { plans: Plan[] };
export type AdminOverviewResponse = { users: number; activeVaults: number; totalLocked: number; completedVaults: number };
export type TopUpResponse = { status: "credited" | "pending"; reference: string };

// Illustrative DEMO amounts only: not investment promises or live payment instructions.
export const DEFAULT_PLANS: Plan[] = DAYS.map((days, index) => ({
  days,
  name: ["Sprout", "Steady", "Foundation", "Momentum", "Elevate", "Horizon", "Legacy", "Evergreen"][index]!,
  amount: [25000, 50000, 75000, 100000, 150000, 250000, 350000, 500000][index]!,
  payout: [27000, 55000, 84750, 116000, 180000, 325000, 490000, 750000][index]!,
  enabled: true,
}));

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
