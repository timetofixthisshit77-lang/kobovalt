import type { Plan, Vault, Transaction } from "@shared/vault";
import { DEFAULT_PLANS } from "@shared/vault";

export type AccountData = {
  wallet: {
    fundingBalance: number;
    payoutBalance: number;
    totalLocked: number;
    totalUnlocked: number;
  };
  vaults: Vault[];
  transactions: Transaction[];
  mode: "sandbox" | "live";
  serverTime: number;
};
const DAY = 86_400_000;
const STORAGE_KEY = "kobovalt-demo-v2";
export function initialDemo(): AccountData {
  const now = Date.now();
  return {
    wallet: {
      fundingBalance: 250000,
      payoutBalance: 325000,
      totalLocked: 175000,
      totalUnlocked: 325000,
    },
    vaults: [
      {
        id: "demo-1",
        name: "Momentum",
        days: 90,
        amount: 100000,
        payout: 116000,
        startTime: now - 57 * DAY,
        unlockTime: now + 33 * DAY,
        status: "active",
      },
      {
        id: "demo-2",
        name: "Foundation",
        days: 60,
        amount: 75000,
        payout: 84750,
        startTime: now - 18 * DAY,
        unlockTime: now + 42 * DAY,
        status: "active",
      },
      {
        id: "demo-3",
        name: "Horizon",
        days: 180,
        amount: 250000,
        payout: 325000,
        startTime: now - 190 * DAY,
        unlockTime: now - 10 * DAY,
        status: "completed",
      },
    ],
    transactions: [
      {
        id: "dt1",
        type: "maturity",
        amount: 325000,
        status: "completed",
        createdAt: now - 10 * DAY,
      },
      {
        id: "dt2",
        type: "topup",
        amount: 250000,
        status: "completed",
        createdAt: now - 5 * DAY,
      },
    ],
    mode: "sandbox",
    serverTime: now,
  };
}
export function loadDemo(): AccountData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const data = JSON.parse(raw);
      if (data.wallet && Array.isArray(data.vaults)) return data;
    }
  } catch {}
  return initialDemo();
}
export function saveDemo(data: AccountData) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}
export function settleDemo(data: AccountData, now: number): AccountData {
  const mature = data.vaults.filter(
    v => v.status === "active" && v.unlockTime <= now
  );
  if (!mature.length) return data;
  const payout = mature.reduce((s, v) => s + v.payout, 0);
  const releasedPrincipal = mature.reduce((s, v) => s + v.amount, 0);
  return {
    ...data,
    wallet: {
      ...data.wallet,
      payoutBalance: data.wallet.payoutBalance + payout,
      totalLocked: data.wallet.totalLocked - releasedPrincipal,
      totalUnlocked: data.wallet.totalUnlocked + payout,
    },
    vaults: data.vaults.map(v =>
      mature.some(m => m.id === v.id) ? { ...v, status: "completed" } : v
    ),
    transactions: [
      ...mature.map(v => ({
        id: `maturity-${v.id}`,
        type: "maturity" as const,
        amount: v.payout,
        status: "completed",
        createdAt: now,
      })),
      ...data.transactions,
    ],
  };
}
export const demoPlans: Plan[] = DEFAULT_PLANS;
export const money = (n: number, decimals = 0) =>
  new Intl.NumberFormat("en-UG", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(n);
export const ugx = (n: number, decimals = 0) => `UGX ${money(n, decimals)}`;
