import { afterEach, describe, expect, it, vi } from "vitest";
import { calculateTracking, DAYS, DEFAULT_PLANS, type Vault } from "../shared/vault";
import { paymentWebhook } from "./vault.webhook";
import { startMaturityWorker } from "./vault.worker";

const MATURITY_INTERVAL_MS = 15_000; // the old polling period; nothing may repeat on it

const vault: Vault = { id: "sample", days: 28, name: "Sample", amount: 25000, payout: 27000, startTime: 1000, unlockTime: 1000 + 28 * 86_400_000, status: "active" };
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });
describe("shared vault tracking", () => {
  it("has precisely the ten initial durations and full-term amounts/rates", () => {
    expect(DAYS).toEqual([14, 28, 45, 60, 90, 120, 150, 180, 270, 365]);
    expect(DEFAULT_PLANS.map(plan => plan.id)).toEqual(DAYS.map(days => `kobo-${days}`));
    expect(DEFAULT_PLANS.map(plan => plan.amount)).toEqual([10000, 25000, 40000, 50000, 75000, 100000, 150000, 250000, 350000, 500000]);
    expect(DEFAULT_PLANS.map(plan => plan.interestRate)).toEqual([3, 5, 7, 9, 12, 16, 20, 26, 35, 50]);
    expect(DEFAULT_PLANS.map(plan => plan.payout)).toEqual([10300, 26250, 42800, 54500, 84000, 116000, 180000, 315000, 472500, 750000]);
    expect(DEFAULT_PLANS.map(plan => plan.name)).toEqual(["Spark", "Sprout", "Steady", "Foundation", "Momentum", "Elevate", "Stride", "Horizon", "Legacy", "Evergreen"]);
  });
  it("uses total payout/day, clamps elapsed accrual, and leaves the snapshot untouched", () => {
    const before = { ...vault };
    expect(calculateTracking(vault, 0)).toMatchObject({ dailyRate: 27000 / 28, accrued: 0, progress: 0 });
    expect(calculateTracking(vault, (vault.startTime + vault.unlockTime) / 2)).toEqual({ dailyRate: 27000 / 28, accrued: 13500, remainingMs: (vault.unlockTime - vault.startTime) / 2, progress: 0.5 });
    expect(calculateTracking(vault, vault.unlockTime)).toEqual({ dailyRate: 27000 / 28, accrued: 27000, remainingMs: 0, progress: 1 });
    expect(calculateTracking(vault, vault.unlockTime + 100000)).toMatchObject({ accrued: 27000, remainingMs: 0, progress: 1 });
    expect(vault).toEqual(before);
  });
  it.each(DAYS)("tracks day %s at 50%% without making accrual spendable", days => {
    const sample = { ...vault, days, unlockTime: vault.startTime + days * 86_400_000 };
    expect(calculateTracking(sample, sample.startTime + days * 86_400_000 / 2)).toMatchObject({ dailyRate: sample.payout / days, accrued: sample.payout / 2, progress: 0.5 });
  });
});
describe("unsupported provider webhook", () => {
  it("returns Gone and never interprets client-provided payment claims", async () => {
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() } as never;
    await paymentWebhook({} as never, res);
    expect((res as any).status).toHaveBeenCalledWith(410);
    expect((res as any).json).toHaveBeenCalledWith(expect.objectContaining({ error: expect.stringContaining("not supported") }));
  });
});
describe("app-owned maturity reconciliation", () => {
  it("reconciles once at startup and stops cleanly without recurring timer ticks", async () => {
    vi.useFakeTimers();
    const reconcile = vi.fn().mockResolvedValue(0);
    const stop = startMaturityWorker(reconcile);
    await vi.advanceTimersByTimeAsync(0);
    expect(reconcile).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(MATURITY_INTERVAL_MS * 10);
    expect(reconcile).toHaveBeenCalledTimes(1);
    stop();
    await vi.advanceTimersByTimeAsync(MATURITY_INTERVAL_MS * 3);
    expect(reconcile).toHaveBeenCalledTimes(1);
    const restart = startMaturityWorker(reconcile);
    await vi.advanceTimersByTimeAsync(0);
    expect(reconcile).toHaveBeenCalledTimes(2);
    restart();
  });
  it("logs startup reconciliation errors without scheduling background retries", async () => {
    vi.useFakeTimers();
    const reconcile = vi.fn().mockRejectedValue(new Error("isolated failure"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const stop = startMaturityWorker(reconcile);
    await vi.advanceTimersByTimeAsync(0);
    expect(reconcile).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(MATURITY_INTERVAL_MS * 5);
    expect(reconcile).toHaveBeenCalledTimes(1);
    stop();
  });
});
